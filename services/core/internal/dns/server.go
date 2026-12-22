package dns

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"sync"
	"sync/atomic"
	"time"

	mdns "github.com/miekg/dns"
)

// Server is the INFERNO DNS filtering engine. It serves UDP and TCP on the
// same address, consults a Policy for every question, forwards allowed
// queries upstream and caches the answers.
type Server struct {
	cfg    Config
	policy Policy
	sink   Sink
	cache  *Cache
	fwd    *forwarder
	log    *slog.Logger

	metrics counters
	closed  atomic.Bool

	// failClosed is runtime-switchable (strict mode) so a settings change
	// takes effect without restarting the listener.
	failClosed atomic.Bool

	mu        sync.Mutex
	udpServer *mdns.Server
	tcpServer *mdns.Server
	udpAddr   net.Addr
	tcpAddr   net.Addr
}

// New builds a resolver. Nil policy, sink and logger fall back to AllowAll,
// NopSink and the default slog logger.
func New(cfg Config, policy Policy, sink Sink, logger *slog.Logger) *Server {
	cfg = cfg.withDefaults()
	if policy == nil {
		policy = AllowAll{}
	}
	if sink == nil {
		sink = NopSink{}
	}
	if logger == nil {
		logger = slog.Default()
	}
	server := &Server{
		cfg:    cfg,
		policy: policy,
		sink:   sink,
		cache:  NewCache(cfg.CacheSize),
		fwd:    &forwarder{upstreams: cfg.Upstreams, timeout: cfg.Timeout},
		log:    logger,
	}
	server.failClosed.Store(cfg.FailClosed)
	return server
}

// SetFailClosed switches between blocking (true) and SERVFAIL (false) when no
// upstream can answer. Safe to call while serving.
func (s *Server) SetFailClosed(enabled bool) { s.failClosed.Store(enabled) }

// FailClosed reports the current upstream-failure behavior.
func (s *Server) FailClosed() bool { return s.failClosed.Load() }

// Start binds the UDP and TCP listeners. Binding to port 0 selects a free
// port shared by both protocols, which the tests rely on.
func (s *Server) Start() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.udpServer != nil || s.tcpServer != nil {
		return errors.New("dns: server already started")
	}
	packetConn, err := net.ListenPacket("udp", s.cfg.ListenAddr)
	if err != nil {
		return fmt.Errorf("dns: listen udp %s: %w", s.cfg.ListenAddr, err)
	}
	addr := packetConn.LocalAddr().String()
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		_ = packetConn.Close()
		return fmt.Errorf("dns: listen tcp %s: %w", addr, err)
	}
	s.udpServer = &mdns.Server{PacketConn: packetConn, Handler: s}
	s.tcpServer = &mdns.Server{Listener: listener, Handler: s}
	s.udpAddr = packetConn.LocalAddr()
	s.tcpAddr = listener.Addr()
	s.closed.Store(false)
	go s.serve(s.udpServer, "udp")
	go s.serve(s.tcpServer, "tcp")
	return nil
}

func (s *Server) serve(server *mdns.Server, network string) {
	if err := server.ActivateAndServe(); err != nil && !s.closed.Load() {
		s.log.Error("dns listener stopped", "network", network, "error", err)
	}
}

// Serve starts the engine and blocks until ctx is cancelled.
func (s *Server) Serve(ctx context.Context) error {
	if err := s.Start(); err != nil {
		return err
	}
	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return s.Shutdown(shutdownCtx)
}

// Shutdown gracefully stops both listeners.
func (s *Server) Shutdown(ctx context.Context) error {
	s.mu.Lock()
	udpServer, tcpServer := s.udpServer, s.tcpServer
	s.udpServer, s.tcpServer = nil, nil
	s.closed.Store(true)
	s.mu.Unlock()

	var errs []error
	if udpServer != nil {
		if err := udpServer.ShutdownContext(ctx); err != nil {
			errs = append(errs, err)
		}
	}
	if tcpServer != nil {
		if err := tcpServer.ShutdownContext(ctx); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// UDPAddr reports the bound UDP address (nil before Start).
func (s *Server) UDPAddr() net.Addr {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.udpAddr
}

// TCPAddr reports the bound TCP address (nil before Start).
func (s *Server) TCPAddr() net.Addr {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.tcpAddr
}

// Metrics returns a snapshot of the resolver counters.
func (s *Server) Metrics() Metrics {
	return s.metrics.snapshot()
}

// ServeDNS implements mdns.Handler.
func (s *Server) ServeDNS(w mdns.ResponseWriter, req *mdns.Msg) {
	s.metrics.queries.Add(1)
	if req == nil {
		return
	}
	if len(req.Question) != 1 {
		s.metrics.malformed.Add(1)
		_ = w.WriteMsg(new(mdns.Msg).SetRcode(req, mdns.RcodeFormatError))
		return
	}

	question := req.Question[0]
	info := QueryInfo{
		Name:     NormalizeName(question.Name),
		Type:     question.Qtype,
		Class:    question.Qclass,
		ClientIP: remoteIP(w),
	}
	ctx, cancel := context.WithTimeout(context.Background(), s.cfg.Timeout)
	defer cancel()

	decision := s.policy.Decide(ctx, info)
	if decision.Action == ActionRefuse {
		resp := new(mdns.Msg)
		resp.SetRcode(req, mdns.RcodeRefused)
		_ = w.WriteMsg(resp)
		s.record(info, decision, mdns.RcodeToString[resp.Rcode])
		return
	}
	if decision.Action == ActionBlock {
		s.metrics.blocked.Add(1)
		resp := s.blockedResponse(req)
		_ = w.WriteMsg(resp)
		s.record(info, decision, mdns.RcodeToString[resp.Rcode])
		return
	}

	s.metrics.allowed.Add(1)
	s.resolve(ctx, w, req, info, decision)
}

func (s *Server) resolve(ctx context.Context, w mdns.ResponseWriter, req *mdns.Msg, info QueryInfo, decision Decision) {
	key := cacheKey(info)
	if cached, ok := s.cache.Get(key); ok {
		s.metrics.cacheHits.Add(1)
		cached.Id = req.Id
		_ = w.WriteMsg(cached)
		s.record(info, decision, mdns.RcodeToString[cached.Rcode])
		return
	}
	s.metrics.cacheMisses.Add(1)

	resp, err := s.fwd.Exchange(ctx, req)
	if err != nil {
		s.metrics.upstreamErrors.Add(1)
		s.log.Warn("upstream resolution failed", "domain", info.Name, "error", err)
		if s.failClosed.Load() {
			blocked := s.blockedResponse(req)
			_ = w.WriteMsg(blocked)
			s.record(info, Decision{Action: ActionBlock, Category: "upstream-failure", Source: "fail-closed"}, mdns.RcodeToString[blocked.Rcode])
			return
		}
		_ = w.WriteMsg(new(mdns.Msg).SetRcode(req, mdns.RcodeServerFailure))
		s.record(info, decision, mdns.RcodeToString[mdns.RcodeServerFailure])
		return
	}

	if ttl, ok := cacheTTL(resp, s.cfg.CacheMinTTL, s.cfg.CacheMaxTTL); ok {
		s.cache.Put(key, resp, ttl)
	}
	resp.Id = req.Id
	_ = w.WriteMsg(resp)
	s.record(info, decision, mdns.RcodeToString[resp.Rcode])
}

// blockedResponse synthesizes an NXDOMAIN answer with a SOA so clients apply
// negative caching instead of retrying immediately.
func (s *Server) blockedResponse(req *mdns.Msg) *mdns.Msg {
	resp := new(mdns.Msg)
	resp.SetRcode(req, mdns.RcodeNameError)
	resp.Ns = append(resp.Ns, &mdns.SOA{
		Hdr:     mdns.RR_Header{Name: "inferno.local.", Rrtype: mdns.TypeSOA, Class: mdns.ClassINET, Ttl: s.cfg.BlockTTL},
		Ns:      "blocked.inferno.local.",
		Mbox:    "hostmaster.inferno.local.",
		Serial:  1,
		Refresh: 3600,
		Retry:   600,
		Expire:  86400,
		Minttl:  s.cfg.BlockTTL,
	})
	return resp
}

func (s *Server) record(info QueryInfo, decision Decision, rcode string) {
	client := ""
	if info.ClientIP != nil {
		client = info.ClientIP.String()
	}
	s.sink.Record(Event{
		Timestamp:    time.Now().UTC(),
		Domain:       info.Name,
		ClientIP:     client,
		Decision:     string(decision.Action),
		Category:     decision.Category,
		Source:       decision.Source,
		ResponseCode: rcode,
		QueryType:    QueryTypeName(info.Type),
	})
}

func cacheKey(info QueryInfo) string {
	return info.Name + "|" + itoa(info.Class) + "|" + itoa(info.Type)
}

func remoteIP(w mdns.ResponseWriter) net.IP {
	addr := w.RemoteAddr()
	if addr == nil {
		return nil
	}
	host, _, err := net.SplitHostPort(addr.String())
	if err != nil {
		return nil
	}
	return net.ParseIP(host)
}
