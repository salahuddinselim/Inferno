//go:build windows

package protection

import (
	"context"
	"io"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"sync/atomic"
	"testing"
	"time"

	mdns "github.com/miekg/dns"

	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/network"
	"github.com/sabrware/inferno/services/core/internal/repository"
)

// TestEnableDisableRealNetwork exercises the real Windows DNS apply/restore
// path. It needs an elevated shell and INFERNO_E2E_NETWORK=1 because it
// temporarily points this machine's resolvers at the local engine.
func TestEnableDisableRealNetwork(t *testing.T) {
	if os.Getenv("INFERNO_E2E_NETWORK") != "1" {
		t.Skip("set INFERNO_E2E_NETWORK=1 and run elevated to exercise real DNS changes")
	}
	ctx := context.Background()
	system := network.NewSystem()
	before, err := system.Adapters(ctx)
	if err != nil {
		t.Fatalf("read adapters: %v", err)
	}
	t.Logf("BEFORE: %+v", before)

	var upstreams []string
	seen := map[string]bool{}
	for _, adapter := range before {
		for _, server := range adapter.Servers {
			if net.ParseIP(server) == nil || seen[server] {
				continue
			}
			seen[server] = true
			upstreams = append(upstreams, net.JoinHostPort(server, "53"))
		}
	}
	if len(upstreams) == 0 {
		t.Fatal("no existing DNS servers to use as upstream")
	}

	db, err := database.Open(filepath.Join(t.TempDir(), "e2e.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer func() { _ = db.Close() }()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		t.Fatalf("seed: %v", err)
	}
	repos := repository.New(db)

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	service := New(Config{ListenAddr: "127.0.0.1:53", Upstreams: upstreams}, db, repos, logger)
	if err := service.Start(ctx); err != nil {
		t.Fatalf("start: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = service.Stop(shutdownCtx)
	}()

	var restored atomic.Bool
	watchdog := time.AfterFunc(60*time.Second, func() {
		if !restored.Load() {
			t.Log("watchdog: restoring DNS after timeout")
			_ = service.Disable(context.Background())
		}
	})
	defer watchdog.Stop()

	if err := service.Enable(ctx); err != nil {
		t.Fatalf("Enable: %v", err)
	}
	defer func() {
		if !restored.Load() {
			t.Log("cleanup: restoring DNS")
			_ = service.Disable(context.Background())
		}
	}()

	if ok, err := service.net.Verify(ctx, []string{"127.0.0.1"}); err != nil || !ok {
		t.Fatalf("Verify after Enable = %v, %v", ok, err)
	}

	client := &mdns.Client{Net: "udp", Timeout: 3 * time.Second}
	probe := new(mdns.Msg)
	probe.SetQuestion("example.com.", mdns.TypeA)
	resp, _, err := client.Exchange(probe, "127.0.0.1:53")
	if err != nil {
		t.Fatalf("resolve through enabled engine: %v", err)
	}
	if resp.Rcode != mdns.RcodeSuccess {
		t.Fatalf("resolve through enabled engine: rcode %s", mdns.RcodeToString[resp.Rcode])
	}

	now := time.Now().UTC().Format(time.RFC3339)
	if err := repos.Rules.Save(ctx, repository.DomainRule{
		ID: "e2e-rule", Domain: "e2e-blocked.test", Action: "block", Category: "Custom",
		Enabled: true, Scope: "global", Source: "user", CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("save rule: %v", err)
	}
	if err := service.ReloadPolicy(ctx); err != nil {
		t.Fatalf("reload policy: %v", err)
	}
	blocked := new(mdns.Msg)
	blocked.SetQuestion("e2e-blocked.test.", mdns.TypeA)
	blockedResp, _, err := client.Exchange(blocked, "127.0.0.1:53")
	if err != nil {
		t.Fatalf("blocked query: %v", err)
	}
	if blockedResp.Rcode != mdns.RcodeNameError {
		t.Fatalf("blocked query: rcode %s, want NXDOMAIN", mdns.RcodeToString[blockedResp.Rcode])
	}

	if err := service.Disable(ctx); err != nil {
		t.Fatalf("Disable: %v", err)
	}
	restored.Store(true)

	after, err := system.Adapters(ctx)
	if err != nil {
		t.Fatalf("read adapters after restore: %v", err)
	}
	t.Logf("AFTER: %+v", after)
	if !reflect.DeepEqual(serverMap(before), serverMap(after)) {
		t.Fatalf("DNS configuration not restored:\nbefore: %v\nafter:  %v", serverMap(before), serverMap(after))
	}

	deadline := time.Now().Add(10 * time.Second)
	for {
		if _, err := net.LookupHost("example.com"); err == nil {
			break
		} else if time.Now().After(deadline) {
			t.Fatalf("system resolution still broken after restore: %v", err)
		}
		time.Sleep(250 * time.Millisecond)
	}
}

func serverMap(adapters []network.Adapter) map[string][]string {
	out := map[string][]string{}
	for _, adapter := range adapters {
		servers := append([]string(nil), adapter.Servers...)
		sort.Strings(servers)
		out[adapter.Name+"|"+adapter.Family] = servers
	}
	return out
}
