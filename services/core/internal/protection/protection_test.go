package protection

import (
	"context"
	"database/sql"
	"io"
	"log/slog"
	"net"
	"path/filepath"
	"testing"
	"time"

	mdns "github.com/miekg/dns"

	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/dns"
	"github.com/sabrware/inferno/services/core/internal/filtering"
	"github.com/sabrware/inferno/services/core/internal/repository"
)

func startTestUpstream(t *testing.T) string {
	t.Helper()
	packetConn, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen upstream: %v", err)
	}
	server := &mdns.Server{
		PacketConn: packetConn,
		Handler: mdns.HandlerFunc(func(w mdns.ResponseWriter, r *mdns.Msg) {
			resp := new(mdns.Msg)
			resp.SetReply(r)
			if len(r.Question) == 1 {
				resp.Answer = append(resp.Answer, &mdns.A{
					Hdr: mdns.RR_Header{Name: r.Question[0].Name, Rrtype: mdns.TypeA, Class: mdns.ClassINET, Ttl: 60},
					A:   net.ParseIP("192.0.2.10").To4(),
				})
			}
			_ = w.WriteMsg(resp)
		}),
	}
	go func() { _ = server.ActivateAndServe() }()
	t.Cleanup(func() { _ = server.Shutdown() })
	return packetConn.LocalAddr().String()
}

func startTestService(t *testing.T, options ...func(*Config)) (*Service, *database.DB, *repository.Bundle) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "inferno.db"))
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		t.Fatalf("seed defaults: %v", err)
	}
	repos := repository.New(db)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := Config{ListenAddr: "127.0.0.1:0", Upstreams: []string{startTestUpstream(t)}}
	for _, option := range options {
		option(&cfg)
	}
	service := New(cfg, db, repos, logger)

	runCtx, cancel := context.WithCancel(ctx)
	t.Cleanup(func() {
		cancel()
		shutdownCtx, cleanup := context.WithTimeout(context.Background(), 3*time.Second)
		defer cleanup()
		_ = service.Stop(shutdownCtx)
	})
	if err := service.Start(runCtx); err != nil {
		t.Fatalf("start protection: %v", err)
	}
	return service, db, repos
}

func query(t *testing.T, service *Service, name string) *mdns.Msg {
	t.Helper()
	client := &mdns.Client{Net: "udp", Timeout: 2 * time.Second}
	msg := new(mdns.Msg)
	msg.SetQuestion(mdns.Fqdn(name), mdns.TypeA)
	resp, _, err := client.Exchange(msg, service.Status().ListenAddr)
	if err != nil {
		t.Fatalf("query %s: %v", name, err)
	}
	return resp
}

func TestBlocksRulesAndForwardsAllowed(t *testing.T) {
	service, _, repos := startTestService(t)

	resp := query(t, service, "allowed.test.")
	if resp.Rcode != mdns.RcodeSuccess || len(resp.Answer) != 1 {
		t.Fatalf("allowed query: rcode=%s answers=%d", mdns.RcodeToString[resp.Rcode], len(resp.Answer))
	}

	now := time.Now().UTC().Format(time.RFC3339)
	if err := repos.Rules.Save(context.Background(), repository.DomainRule{
		ID: "rule-test", Domain: "blocked.test", Action: "block", Category: "Custom",
		Enabled: true, Scope: "global", Source: "user", CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("save rule: %v", err)
	}
	if err := service.ReloadPolicy(context.Background()); err != nil {
		t.Fatalf("reload policy: %v", err)
	}
	resp = query(t, service, "sub.blocked.test.")
	if resp.Rcode != mdns.RcodeNameError {
		t.Fatalf("blocked query: rcode=%s, want NXDOMAIN", mdns.RcodeToString[resp.Rcode])
	}
}

func TestBlocksEnabledCategory(t *testing.T) {
	service, _, _ := startTestService(t)
	service.matcher.Swap(filtering.NewIndex(map[string]string{"tracker.test": "ads"}))
	if err := service.ReloadPolicy(context.Background()); err != nil {
		t.Fatalf("reload policy: %v", err)
	}
	// "ads" is enabled by SeedDefaults.
	if resp := query(t, service, "ads.tracker.test."); resp.Rcode != mdns.RcodeNameError {
		t.Fatalf("category query: rcode=%s, want NXDOMAIN", mdns.RcodeToString[resp.Rcode])
	}
}

func TestScheduleBlocksCategory(t *testing.T) {
	service, _, repos := startTestService(t)
	service.matcher.Swap(filtering.NewIndex(map[string]string{"scheduled.test": "ads"}))
	// Disable the category so only the schedule can block this domain.
	if err := repos.Categories.SetEnabled(context.Background(), "ads", false); err != nil {
		t.Fatalf("disable category: %v", err)
	}
	now := time.Now()
	allDays := []int{0, 1, 2, 3, 4, 5, 6}
	if err := repos.Schedules.Save(context.Background(), repository.Schedule{
		ID: "sched-test", Name: "integration", Days: allDays,
		StartTime: now.Add(-time.Hour).Format("15:04"), EndTime: now.Add(time.Hour).Format("15:04"),
		Categories: []string{"ads"}, Enabled: true,
		CreatedAt: now.UTC().Format(time.RFC3339), UpdatedAt: now.UTC().Format(time.RFC3339),
	}); err != nil {
		t.Fatalf("save schedule: %v", err)
	}
	if err := service.ReloadPolicy(context.Background()); err != nil {
		t.Fatalf("reload policy: %v", err)
	}
	if resp := query(t, service, "scheduled.test."); resp.Rcode != mdns.RcodeNameError {
		t.Fatalf("during schedule: rcode=%s, want NXDOMAIN", mdns.RcodeToString[resp.Rcode])
	}

	if err := repos.Schedules.SetEnabled(context.Background(), "sched-test", false); err != nil {
		t.Fatalf("disable schedule: %v", err)
	}
	if err := service.ReloadPolicy(context.Background()); err != nil {
		t.Fatalf("reload policy: %v", err)
	}
	if resp := query(t, service, "scheduled.test."); resp.Rcode != mdns.RcodeSuccess {
		t.Fatalf("outside schedule: rcode=%s, want NOERROR", mdns.RcodeToString[resp.Rcode])
	}
}

func TestLANEngineAndClientGuard(t *testing.T) {
	service, _, _ := startTestService(t, func(cfg *Config) { cfg.LANAddr = "127.0.0.1:0" })
	ctx := context.Background()
	if err := service.EnableLAN(ctx); err != nil {
		t.Fatalf("EnableLAN: %v", err)
	}
	defer func() { _ = service.DisableLAN(ctx) }()
	if len(service.lan) == 0 {
		t.Fatal("LAN listener not started")
	}

	client := &mdns.Client{Net: "udp", Timeout: 2 * time.Second}
	msg := new(mdns.Msg)
	msg.SetQuestion("allowed.test.", mdns.TypeA)
	resp, _, err := client.Exchange(msg, service.lan[0].UDPAddr().String())
	if err != nil || resp.Rcode != mdns.RcodeSuccess {
		t.Fatalf("LAN query failed: rcode=%v err=%v", resp, err)
	}

	guard := lanGuard{inner: dns.AllowAll{}}
	for _, tc := range []struct {
		ip   string
		want dns.Action
	}{
		{"127.0.0.1", dns.ActionAllow},
		{"192.168.1.20", dns.ActionAllow},
		{"10.0.0.7", dns.ActionAllow},
		{"8.8.8.8", dns.ActionRefuse},
		{"203.0.113.5", dns.ActionRefuse},
	} {
		got := guard.Decide(ctx, dns.QueryInfo{Name: "x.test.", ClientIP: net.ParseIP(tc.ip)})
		if got.Action != tc.want {
			t.Errorf("client %s: action = %s, want %s", tc.ip, got.Action, tc.want)
		}
	}
}

func TestIPv6EngineListens(t *testing.T) {
	service, _, _ := startTestService(t)
	if service.ipv6 == nil {
		t.Skip("IPv6 loopback unavailable")
	}
	client := &mdns.Client{Net: "udp", Timeout: 2 * time.Second}
	msg := new(mdns.Msg)
	msg.SetQuestion("allowed.test.", mdns.TypeA)
	resp, _, err := client.Exchange(msg, service.ipv6.UDPAddr().String())
	if err != nil {
		t.Fatalf("query IPv6 engine: %v", err)
	}
	if resp.Rcode != mdns.RcodeSuccess || len(resp.Answer) != 1 {
		t.Fatalf("IPv6 engine answer: rcode=%s answers=%d", mdns.RcodeToString[resp.Rcode], len(resp.Answer))
	}
}

func TestPersistsBlockedEvents(t *testing.T) {
	service, db, _ := startTestService(t)
	_ = query(t, service, "blocked-event.test.") // allowed, logged too
	now := time.Now().UTC().Format(time.RFC3339)
	if err := service.repos.Rules.Save(context.Background(), repository.DomainRule{
		ID: "rule-event", Domain: "blocked-event.test", Action: "block", Category: "Custom",
		Enabled: true, Scope: "global", Source: "user", CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("save rule: %v", err)
	}
	if err := service.ReloadPolicy(context.Background()); err != nil {
		t.Fatalf("reload policy: %v", err)
	}
	_ = query(t, service, "blocked-event.test.")

	deadline := time.Now().Add(5 * time.Second)
	for {
		var blocked int
		err := db.Raw().QueryRow(`SELECT COUNT(*) FROM dns_events WHERE domain='blocked-event.test.' AND decision='blocked'`).Scan(&blocked)
		if err != nil && err != sql.ErrNoRows {
			t.Fatalf("count events: %v", err)
		}
		if blocked > 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("blocked event was not persisted")
		}
		time.Sleep(100 * time.Millisecond)
	}
}
