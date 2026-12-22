package dns

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	mdns "github.com/miekg/dns"
)

type testPolicy struct {
	blocked map[string]bool
}

func (p testPolicy) Decide(_ context.Context, q QueryInfo) Decision {
	if p.blocked[q.Name] {
		return Decision{Action: ActionBlock, Category: "test", Source: "test-list"}
	}
	return Decision{Action: ActionAllow, Source: "default"}
}

type recordingSink struct {
	mu     sync.Mutex
	events []Event
}

func (s *recordingSink) Record(e Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.events = append(s.events, e)
}

func (s *recordingSink) snapshot() []Event {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Event(nil), s.events...)
}

// startUpstream runs a fake upstream resolver answering A queries with
// 192.0.2.10 and returns its address. IPv6 is skipped when unavailable.
func startUpstream(t *testing.T, addr string, queries *atomic.Int64) string {
	t.Helper()
	packetConn, err := net.ListenPacket("udp", addr)
	if err != nil {
		t.Skipf("cannot listen on %s: %v", addr, err)
	}
	handler := mdns.HandlerFunc(func(w mdns.ResponseWriter, r *mdns.Msg) {
		if queries != nil {
			queries.Add(1)
		}
		resp := new(mdns.Msg)
		resp.SetReply(r)
		if len(r.Question) == 1 {
			resp.Answer = append(resp.Answer, &mdns.A{
				Hdr: mdns.RR_Header{Name: r.Question[0].Name, Rrtype: mdns.TypeA, Class: mdns.ClassINET, Ttl: 120},
				A:   net.ParseIP("192.0.2.10").To4(),
			})
		}
		_ = w.WriteMsg(resp)
	})
	server := &mdns.Server{PacketConn: packetConn, Handler: handler}
	go func() { _ = server.ActivateAndServe() }()
	t.Cleanup(func() { _ = server.Shutdown() })
	return packetConn.LocalAddr().String()
}

func startResolver(t *testing.T, cfg Config, policy Policy, sink Sink) *Server {
	t.Helper()
	if cfg.ListenAddr == "" {
		cfg.ListenAddr = "127.0.0.1:0"
	}
	if cfg.Timeout == 0 {
		cfg.Timeout = time.Second
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	server := New(cfg, policy, sink, logger)
	if err := server.Start(); err != nil {
		t.Fatalf("start resolver: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = server.Shutdown(ctx)
	})
	return server
}

func exchange(t *testing.T, addr, name string, qtype uint16, network string) *mdns.Msg {
	t.Helper()
	client := &mdns.Client{Net: network, Timeout: 2 * time.Second}
	msg := new(mdns.Msg)
	msg.SetQuestion(mdns.Fqdn(name), qtype)
	resp, _, err := client.Exchange(msg, addr)
	if err != nil {
		t.Fatalf("exchange %s over %s: %v", name, network, err)
	}
	return resp
}

func TestResolverAllowsAndForwards(t *testing.T) {
	upstream := startUpstream(t, "127.0.0.1:0", nil)
	server := startResolver(t, Config{Upstreams: []string{upstream}}, testPolicy{}, nil)

	resp := exchange(t, server.UDPAddr().String(), "allowed.test.", mdns.TypeA, "udp")
	if resp.Rcode != mdns.RcodeSuccess {
		t.Fatalf("rcode = %s, want NOERROR", mdns.RcodeToString[resp.Rcode])
	}
	if len(resp.Answer) != 1 {
		t.Fatalf("answers = %d, want 1", len(resp.Answer))
	}
	if a, ok := resp.Answer[0].(*mdns.A); !ok || a.A.String() != "192.0.2.10" {
		t.Fatalf("unexpected answer: %v", resp.Answer[0])
	}
}

func TestResolverBlocksAndLogs(t *testing.T) {
	var upstreamQueries atomic.Int64
	upstream := startUpstream(t, "127.0.0.1:0", &upstreamQueries)
	sink := &recordingSink{}
	policy := testPolicy{blocked: map[string]bool{"blocked.test.": true}}
	server := startResolver(t, Config{Upstreams: []string{upstream}}, policy, sink)

	resp := exchange(t, server.UDPAddr().String(), "blocked.test.", mdns.TypeA, "udp")
	if resp.Rcode != mdns.RcodeNameError {
		t.Fatalf("rcode = %s, want NXDOMAIN", mdns.RcodeToString[resp.Rcode])
	}
	if len(resp.Answer) != 0 {
		t.Fatalf("blocked response carried %d answers", len(resp.Answer))
	}
	if got := upstreamQueries.Load(); got != 0 {
		t.Fatalf("blocked query reached upstream %d times", got)
	}
	events := sink.snapshot()
	if len(events) != 1 {
		t.Fatalf("events = %d, want 1", len(events))
	}
	if events[0].Decision != "blocked" || events[0].Category != "test" || events[0].Domain != "blocked.test." {
		t.Fatalf("unexpected event: %+v", events[0])
	}
}

func TestResolverCachesResponses(t *testing.T) {
	var upstreamQueries atomic.Int64
	upstream := startUpstream(t, "127.0.0.1:0", &upstreamQueries)
	server := startResolver(t, Config{Upstreams: []string{upstream}}, testPolicy{}, nil)
	addr := server.UDPAddr().String()

	for i := 0; i < 3; i++ {
		if resp := exchange(t, addr, "cached.test.", mdns.TypeA, "udp"); resp.Rcode != mdns.RcodeSuccess {
			t.Fatalf("query %d: rcode = %s", i, mdns.RcodeToString[resp.Rcode])
		}
	}
	if got := upstreamQueries.Load(); got != 1 {
		t.Fatalf("upstream queries = %d, want 1 (cache should serve the rest)", got)
	}
	metrics := server.Metrics()
	if metrics.CacheHits != 2 || metrics.CacheMisses != 1 {
		t.Fatalf("cache hits/misses = %d/%d, want 2/1", metrics.CacheHits, metrics.CacheMisses)
	}
}

func TestResolverUpstreamFailure(t *testing.T) {
	probe, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("probe listen: %v", err)
	}
	deadAddr := probe.LocalAddr().String()
	_ = probe.Close()

	server := startResolver(t, Config{Upstreams: []string{deadAddr}, Timeout: 200 * time.Millisecond}, testPolicy{}, nil)
	resp := exchange(t, server.UDPAddr().String(), "unreachable.test.", mdns.TypeA, "udp")
	if resp.Rcode != mdns.RcodeServerFailure {
		t.Fatalf("rcode = %s, want SERVFAIL", mdns.RcodeToString[resp.Rcode])
	}
	if server.Metrics().UpstreamErrors != 1 {
		t.Fatalf("upstream errors = %d, want 1", server.Metrics().UpstreamErrors)
	}
}

func TestResolverFailClosed(t *testing.T) {
	probe, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("probe listen: %v", err)
	}
	deadAddr := probe.LocalAddr().String()
	_ = probe.Close()

	server := startResolver(t, Config{Upstreams: []string{deadAddr}, Timeout: 200 * time.Millisecond, FailClosed: true}, testPolicy{}, nil)
	resp := exchange(t, server.UDPAddr().String(), "unreachable.test.", mdns.TypeA, "udp")
	if resp.Rcode != mdns.RcodeNameError {
		t.Fatalf("rcode = %s, want NXDOMAIN under fail-closed", mdns.RcodeToString[resp.Rcode])
	}
}

func TestResolverTCP(t *testing.T) {
	upstream := startUpstream(t, "127.0.0.1:0", nil)
	server := startResolver(t, Config{Upstreams: []string{upstream}}, testPolicy{}, nil)

	resp := exchange(t, server.TCPAddr().String(), "tcp.test.", mdns.TypeA, "tcp")
	if resp.Rcode != mdns.RcodeSuccess || len(resp.Answer) != 1 {
		t.Fatalf("tcp query failed: rcode=%s answers=%d", mdns.RcodeToString[resp.Rcode], len(resp.Answer))
	}
}

func TestResolverIPv6Upstream(t *testing.T) {
	upstream := startUpstream(t, "[::1]:0", nil)
	server := startResolver(t, Config{Upstreams: []string{upstream}}, testPolicy{}, nil)

	resp := exchange(t, server.UDPAddr().String(), "ipv6.test.", mdns.TypeA, "udp")
	if resp.Rcode != mdns.RcodeSuccess || len(resp.Answer) != 1 {
		t.Fatalf("ipv6 upstream query failed: rcode=%s answers=%d", mdns.RcodeToString[resp.Rcode], len(resp.Answer))
	}
}

func TestResolverHandlesMalformedPacket(t *testing.T) {
	upstream := startUpstream(t, "127.0.0.1:0", nil)
	server := startResolver(t, Config{Upstreams: []string{upstream}}, testPolicy{}, nil)

	conn, err := net.Dial("udp", server.UDPAddr().String())
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	if _, err := conn.Write([]byte{0xde, 0xad, 0xbe, 0xef, 0x01, 0x00, 0x00}); err != nil {
		t.Fatalf("write garbage: %v", err)
	}
	_ = conn.Close()

	// The listener must survive garbage input and keep answering.
	resp := exchange(t, server.UDPAddr().String(), "still-alive.test.", mdns.TypeA, "udp")
	if resp.Rcode != mdns.RcodeSuccess {
		t.Fatalf("resolver unhealthy after malformed packet: rcode=%s", mdns.RcodeToString[resp.Rcode])
	}
}

func TestResolverConcurrentQueries(t *testing.T) {
	var upstreamQueries atomic.Int64
	upstream := startUpstream(t, "127.0.0.1:0", &upstreamQueries)
	server := startResolver(t, Config{Upstreams: []string{upstream}}, testPolicy{}, nil)
	addr := server.UDPAddr().String()

	var wg sync.WaitGroup
	errs := make(chan error, 200)
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			client := &mdns.Client{Net: "udp", Timeout: 2 * time.Second}
			for j := 0; j < 10; j++ {
				name := fmt.Sprintf("host%d.test.", worker%5)
				msg := new(mdns.Msg)
				msg.SetQuestion(name, mdns.TypeA)
				resp, _, err := client.Exchange(msg, addr)
				if err != nil {
					errs <- fmt.Errorf("%s: %w", name, err)
					return
				}
				if resp.Rcode != mdns.RcodeSuccess {
					errs <- fmt.Errorf("%s: rcode %s", name, mdns.RcodeToString[resp.Rcode])
					return
				}
			}
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Error(err)
	}
	if metrics := server.Metrics(); metrics.Queries != 200 {
		t.Fatalf("queries = %d, want 200", metrics.Queries)
	}
}
