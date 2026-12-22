// Package protection wires the DNS engine, the policy pipeline, the
// blocklist manager and the activity sink into one supervised service.
package protection

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"sync"
	"sync/atomic"
	"time"

	"github.com/sabrware/inferno/services/core/internal/blocklists"
	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/dns"
	"github.com/sabrware/inferno/services/core/internal/filtering"
	"github.com/sabrware/inferno/services/core/internal/network"
	"github.com/sabrware/inferno/services/core/internal/policy"
	"github.com/sabrware/inferno/services/core/internal/repository"
)

const (
	networkSnapshotKey = "network.snapshot"
	networkEnabledKey  = "network.enabled"
	lanEnabledKey      = "protection.lanEnabled"
	// SecuritySettingsKey stores the Security screen configuration.
	SecuritySettingsKey = "security.config"
)

// Config tunes the protection engine.
type Config struct {
	ListenAddr string
	Upstreams  []string
	// LANAddr overrides the LAN listener address (default: first private
	// IPv4 address on port 53). Tests use "127.0.0.1:0".
	LANAddr string
}

// Status is the honest runtime state reported to the UI.
type Status struct {
	Running          bool        `json:"running"`
	Applied          bool        `json:"applied"`
	IPv6             bool        `json:"ipv6"`
	LANEnabled       bool        `json:"lanEnabled"`
	LANAddr          string      `json:"lanAddr"`     // Primary address (backward compatibility)
	LANAddrs         []string    `json:"lanAddrs"`    // All LAN listener addresses
	ListenAddr       string      `json:"listenAddr"`
	LastError        string      `json:"lastError"`
	BlocklistDomains int         `json:"blocklistDomains"`
	LastUpdate       string      `json:"lastUpdate"`
	Updating         bool        `json:"updating"`
	Metrics          dns.Metrics `json:"metrics"`
}

// Service owns the DNS engine and its data dependencies.
type Service struct {
	cfg     Config
	db      *database.DB
	repos   *repository.Bundle
	log     *slog.Logger
	matcher *filtering.Matcher
	engine  *policy.Engine
	manager *blocklists.Manager
	server  *dns.Server
	ipv6    *dns.Server
	lan     []*dns.Server
	lanAddrs []string
	sink    *EventSink
	net     *network.Manager
	baseCtx context.Context

	updating     atomic.Bool
	applied      atomic.Bool
	tamperAlerts atomic.Bool

	mu         sync.Mutex
	lastError  string
	lastUpdate string
}

// New builds the service. Start begins listening.
func New(cfg Config, db *database.DB, repos *repository.Bundle, logger *slog.Logger) *Service {
	matcher := filtering.NewMatcher()
	return &Service{
		cfg:     cfg,
		db:      db,
		repos:   repos,
		log:     logger,
		matcher: matcher,
		engine:  policy.New(matcher),
		manager: blocklists.NewManager(blocklists.HTTPFetcher{}, blocklists.DefaultLimits(), matcher),
		net:     network.NewManager(network.NewSystem()),
	}
}

// Start loads the policy, opens the DNS listeners and kicks off an initial
// blocklist update in the background.
func (s *Service) Start(ctx context.Context) error {
	s.baseCtx = ctx
	if setting, ok, err := s.repos.Settings.Get(ctx, networkEnabledKey); err == nil && ok {
		s.applied.Store(setting.Value == "true")
	}
	if err := s.ReloadPolicy(ctx); err != nil {
		return fmt.Errorf("load policy: %w", err)
	}
	s.sink = NewEventSink(s.db, s.log)
	s.sink.Start(ctx)
	server := dns.New(dns.Config{
		ListenAddr: s.cfg.ListenAddr,
		Upstreams:  s.cfg.Upstreams,
	}, s.engine, s.sink, s.log)
	if err := server.Start(); err != nil {
		s.sink.Stop()
		return fmt.Errorf("start DNS engine: %w", err)
	}
	s.server = server
	s.log.Info("DNS protection engine listening", "address", server.UDPAddr().String())
	// A second listener on ::1 lets protection cover IPv6 resolvers too.
	if host, port, splitErr := net.SplitHostPort(server.UDPAddr().String()); splitErr == nil && host == "127.0.0.1" {
		ipv6 := dns.New(dns.Config{ListenAddr: net.JoinHostPort("::1", port), Upstreams: s.cfg.Upstreams}, s.engine, s.sink, s.log)
		if err := ipv6.Start(); err != nil {
			s.log.Warn("IPv6 DNS listener unavailable; IPv6 resolvers are not covered", "error", err)
		} else {
			s.ipv6 = ipv6
			s.log.Info("IPv6 DNS protection engine listening", "address", ipv6.UDPAddr().String())
		}
	}
	if setting, ok, err := s.repos.Settings.Get(ctx, lanEnabledKey); err == nil && ok && setting.Value == "true" {
		if err := s.startLAN(ctx); err != nil {
			s.log.Warn("LAN protection unavailable", "error", err)
		}
	}
	s.tamperAlerts.Store(true)
	if setting, ok, err := s.repos.Settings.Get(ctx, SecuritySettingsKey); err == nil && ok {
		security := struct {
			TamperAlerts bool `json:"tamperAlerts"`
			StrictMode   bool `json:"strictMode"`
		}{TamperAlerts: true}
		if json.Unmarshal([]byte(setting.Value), &security) == nil {
			s.tamperAlerts.Store(security.TamperAlerts)
			server.SetFailClosed(security.StrictMode)
		}
	}
	go s.watchTampering(ctx)
	s.StartBlocklistUpdate()
	return nil
}

// Stop shuts the listeners down and flushes pending events.
func (s *Service) Stop(ctx context.Context) error {
	var errs []error
	if s.server != nil {
		if err := s.server.Shutdown(ctx); err != nil {
			errs = append(errs, err)
		}
		s.server = nil
	}
	if s.ipv6 != nil {
		if err := s.ipv6.Shutdown(ctx); err != nil {
			errs = append(errs, err)
		}
		s.ipv6 = nil
	}
	for _, server := range s.lan {
		if err := server.Shutdown(ctx); err != nil {
			errs = append(errs, err)
		}
	}
	s.lan = nil
	s.lanAddrs = nil
	if s.sink != nil {
		s.sink.Stop()
		s.sink = nil
	}
	return errors.Join(errs...)
}

// ReloadPolicy re-reads categories and domain rules from the database and
// swaps the policy snapshot atomically.
func (s *Service) ReloadPolicy(ctx context.Context) error {
	categories, err := s.repos.Categories.List(ctx)
	if err != nil {
		return err
	}
	rules, err := s.repos.Rules.List(ctx)
	if err != nil {
		return err
	}
	schedules, err := s.repos.Schedules.List(ctx)
	if err != nil {
		return err
	}
	devices, err := s.repos.Devices.List(ctx)
	if err != nil {
		return err
	}
	deviceByIP := make(map[string]string, len(devices))
	for _, device := range devices {
		if device.IPAddress != "" {
			deviceByIP[device.IPAddress] = device.ID
		}
	}
	snapshot := policy.Snapshot{
		Categories: make([]policy.Category, 0, len(categories)),
		Rules:      make([]policy.Rule, 0, len(rules)),
		DeviceForIP: func(ip net.IP) string {
			if ip == nil {
				return ""
			}
			return deviceByIP[ip.String()]
		},
	}
	for _, category := range categories {
		snapshot.Categories = append(snapshot.Categories, policy.Category{ID: category.ID, Name: category.Name, Enabled: category.Enabled})
	}
	for _, rule := range rules {
		snapshot.Rules = append(snapshot.Rules, policy.Rule{
			Domain: rule.Domain, Action: policy.RuleAction(rule.Action), Category: rule.Category,
			Source: rule.Source, Scope: rule.Scope, DeviceID: rule.DeviceID, Enabled: rule.Enabled,
		})
	}
	for _, schedule := range schedules {
		days := make([]time.Weekday, 0, len(schedule.Days))
		for _, day := range schedule.Days {
			if day >= 0 && day <= 6 {
				days = append(days, time.Weekday(day))
			}
		}
		snapshot.Schedules = append(snapshot.Schedules, policy.Schedule{
			ID: schedule.ID, Name: schedule.Name, Days: days,
			Start: schedule.StartTime, End: schedule.EndTime,
			Categories: schedule.Categories, Devices: schedule.Devices, Enabled: schedule.Enabled,
		})
	}
	return s.engine.Load(snapshot)
}

// Status reports the current engine state and counters.
func (s *Service) Status() Status {
	status := Status{ListenAddr: s.cfg.ListenAddr, Updating: s.updating.Load(), Applied: s.applied.Load()}
	s.mu.Lock()
	status.LastError = s.lastError
	status.LastUpdate = s.lastUpdate
	lanEnabled := len(s.lan) > 0
	lanAddrs := make([]string, len(s.lanAddrs))
	copy(lanAddrs, s.lanAddrs)
	s.mu.Unlock()
	if s.server != nil {
		status.Running = true
		status.IPv6 = s.ipv6 != nil
		status.ListenAddr = s.server.UDPAddr().String()
		status.Metrics = s.server.Metrics()
	}
	if lanEnabled {
		status.LANEnabled = true
		if len(lanAddrs) > 0 {
			status.LANAddr = lanAddrs[0] // Primary address for backward compatibility
		}
		status.LANAddrs = lanAddrs
	}
	status.BlocklistDomains = s.matcher.Size()
	return status
}

// StartBlocklistUpdate runs an update in the background. It returns false
// when one is already running.
func (s *Service) StartBlocklistUpdate() bool {
	if !s.updating.CompareAndSwap(false, true) {
		return false
	}
	base := s.baseCtx
	if base == nil {
		base = context.Background()
	}
	go func() {
		defer s.updating.Store(false)
		ctx, cancel := context.WithTimeout(base, 5*time.Minute)
		defer cancel()
		if _, err := s.updateBlocklists(ctx); err != nil {
			s.log.Warn("blocklist update failed", "error", err)
		}
	}()
	return true
}

// UpdateBlocklists fetches and installs every enabled source synchronously.
func (s *Service) UpdateBlocklists(ctx context.Context) (blocklists.Result, error) {
	if !s.updating.CompareAndSwap(false, true) {
		return blocklists.Result{}, errors.New("protection: update already running")
	}
	defer s.updating.Store(false)
	return s.updateBlocklists(ctx)
}

func (s *Service) updateBlocklists(ctx context.Context) (blocklists.Result, error) {
	sources, err := s.repos.Sources.List(ctx)
	if err != nil {
		return blocklists.Result{}, err
	}
	active := make([]blocklists.Source, 0, len(sources))
	for _, source := range sources {
		if source.Enabled {
			active = append(active, blocklists.Source{ID: source.ID, Name: source.Name, URL: source.URL, Category: source.Category})
		}
	}
	if len(active) == 0 {
		return blocklists.Result{}, nil
	}

	result, updateErr := s.manager.Update(ctx, active)
	now := time.Now().UTC().Format(time.RFC3339)
	byName := make(map[string]blocklists.SourceResult, len(result.Sources))
	for _, item := range result.Sources {
		byName[item.Name] = item
	}
	for _, source := range sources {
		if !source.Enabled {
			continue
		}
		if item, ok := byName[source.Name]; ok {
			source.DomainCount = item.Domains
			source.Checksum = item.Checksum
			source.Status = "updated"
			source.LastUpdate = now
			source.LastError = ""
		} else if updateErr != nil {
			source.Status = "error"
			source.LastError = updateErr.Error()
		}
		if err := s.repos.Sources.UpdateStatus(ctx, source); err != nil {
			s.log.Warn("could not persist blocklist status", "source", source.Name, "error", err)
		}
	}

	s.mu.Lock()
	if updateErr != nil {
		s.lastError = updateErr.Error()
	} else {
		s.lastError = ""
		s.lastUpdate = now
	}
	s.mu.Unlock()

	historyStatus, historyDetail := "success", fmt.Sprintf("%d domains from %d sources", result.Domains, len(result.Sources))
	if updateErr != nil {
		historyStatus, historyDetail = "failed", updateErr.Error()
	}
	if _, err := s.db.Raw().ExecContext(ctx, `INSERT INTO update_history(id, component, version, timestamp, status, detail) VALUES(?,?,?,?,?,?)`,
		fmt.Sprintf("blocklist-%d", time.Now().UnixNano()), "Blocklist", now, now, historyStatus, historyDetail); err != nil {
		s.log.Warn("could not record update history", "error", err)
	}
	if updateErr != nil {
		return blocklists.Result{}, updateErr
	}
	s.log.Info("blocklists updated", "domains", result.Domains, "sources", len(result.Sources))
	return result, nil
}

// Enable snapshots the current DNS configuration, then points every active
// adapter at the local engine. The snapshot is persisted so protection
// survives a restart and can always be restored.
func (s *Service) Enable(ctx context.Context) error {
	snapshot, err := s.net.Snapshot(ctx)
	if err != nil {
		return fmt.Errorf("protection: read network settings: %w", err)
	}
	if len(snapshot.Adapters) == 0 {
		return errors.New("protection: no active network adapters found")
	}
	payload, err := json.Marshal(snapshot)
	if err != nil {
		return fmt.Errorf("protection: encode snapshot: %w", err)
	}
	if err := s.repos.Settings.Set(ctx, networkSnapshotKey, string(payload)); err != nil {
		return err
	}
	if err := s.net.Apply(ctx, snapshot, s.dnsServers()); err != nil {
		return err
	}
	if err := s.repos.Settings.Set(ctx, networkEnabledKey, "true"); err != nil {
		return err
	}
	s.applied.Store(true)
	return nil
}

// Disable restores the DNS configuration captured by Enable.
func (s *Service) Disable(ctx context.Context) error {
	setting, ok, err := s.repos.Settings.Get(ctx, networkSnapshotKey)
	if err != nil {
		return err
	}
	if !ok {
		return errors.New("protection: no saved network snapshot")
	}
	var snapshot network.Snapshot
	if err := json.Unmarshal([]byte(setting.Value), &snapshot); err != nil {
		return fmt.Errorf("protection: invalid saved snapshot: %w", err)
	}
	if err := s.net.Restore(ctx, snapshot); err != nil {
		return err
	}
	if err := s.repos.Settings.Set(ctx, networkEnabledKey, "false"); err != nil {
		return err
	}
	s.applied.Store(false)
	return nil
}

// Applied reports whether system DNS is currently pointed at the engine.
func (s *Service) Applied() bool { return s.applied.Load() }

// SetFailClosed switches upstream-failure behavior (strict mode).
func (s *Service) SetFailClosed(enabled bool) {
	for _, server := range []*dns.Server{s.server, s.ipv6} {
		if server != nil {
			server.SetFailClosed(enabled)
		}
	}
	for _, server := range s.lan {
		if server != nil {
			server.SetFailClosed(enabled)
		}
	}
}

// dnsServers lists the loopback resolvers protection redirects to.
func (s *Service) dnsServers() []string {
	servers := []string{"127.0.0.1"}
	if s.ipv6 != nil {
		servers = append(servers, "::1")
	}
	return servers
}

// lanGuard refuses queries from clients outside this machine or a private
// LAN range, so the LAN listener can never become an open resolver.
type lanGuard struct{ inner dns.Policy }

func (g lanGuard) Decide(ctx context.Context, q dns.QueryInfo) dns.Decision {
	ip := q.ClientIP
	if ip == nil || (!ip.IsLoopback() && !ip.IsPrivate() && !ip.IsLinkLocalUnicast()) {
		return dns.Decision{Action: dns.ActionRefuse, Source: "client-guard"}
	}
	return g.inner.Decide(ctx, q)
}

// lanIPv4s returns all private, non-loopback IPv4 addresses.
func lanIPv4s() []net.IP {
	var ips []net.IP
	interfaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			ipNet, ok := addr.(*net.IPNet)
			if !ok {
				continue
			}
			if ip := ipNet.IP.To4(); ip != nil && ip.IsPrivate() {
				ips = append(ips, ip)
			}
		}
	}
	return ips
}

// lanIPv6s returns all private, non-loopback IPv6 addresses (ULA).
func lanIPv6s() []net.IP {
	var ips []net.IP
	interfaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			ipNet, ok := addr.(*net.IPNet)
			if !ok {
				continue
			}
			if ip := ipNet.IP.To16(); ip != nil && ip.To4() == nil && isULA(ip) {
				ips = append(ips, ip)
			}
		}
	}
	return ips
}

// isULA checks if an IPv6 address is a Unique Local Address (fc00::/7).
func isULA(ip net.IP) bool {
	if len(ip) != 16 {
		return false
	}
	return ip[0]&0xfe == 0xfc // fc00::/7
}

// startLAN starts LAN listeners on all private interfaces if not running yet.
func (s *Service) startLAN(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.lan) > 0 {
		return nil
	}
	var addrs []string
	if s.cfg.LANAddr != "" {
		addrs = []string{s.cfg.LANAddr}
	} else {
		ipv4s := lanIPv4s()
		ipv6s := lanIPv6s()
		for _, ip := range ipv4s {
			addrs = append(addrs, net.JoinHostPort(ip.String(), "53"))
		}
		for _, ip := range ipv6s {
			addrs = append(addrs, net.JoinHostPort(ip.String(), "53"))
		}
	}
	if len(addrs) == 0 {
		return errors.New("protection: no private LAN addresses found")
	}
	for _, addr := range addrs {
		server := dns.New(dns.Config{ListenAddr: addr, Upstreams: s.cfg.Upstreams}, lanGuard{inner: s.engine}, s.sink, s.log)
		if err := server.Start(); err != nil {
			// Stop any already started servers
			for _, started := range s.lan {
				_ = started.Shutdown(ctx)
			}
			s.lan = nil
			s.lanAddrs = nil
			return fmt.Errorf("start LAN DNS engine on %s: %w", addr, err)
		}
		s.lan = append(s.lan, server)
		s.lanAddrs = append(s.lanAddrs, server.UDPAddr().String())
		s.log.Info("LAN DNS protection engine listening", "address", server.UDPAddr().String())
	}
	if err := s.net.AllowDNSInbound(ctx); err != nil {
		s.log.Warn("could not add the DNS firewall rule; other devices may be blocked", "error", err)
	}
	return nil
}

// EnableLAN starts LAN protection and persists the choice.
func (s *Service) EnableLAN(ctx context.Context) error {
	if err := s.startLAN(ctx); err != nil {
		return err
	}
	return s.repos.Settings.Set(ctx, lanEnabledKey, "true")
}

// DisableLAN stops LAN protection.
func (s *Service) DisableLAN(ctx context.Context) error {
	s.mu.Lock()
	servers := s.lan
	s.lan = nil
	s.lanAddrs = nil
	s.mu.Unlock()
	for _, server := range servers {
		if err := server.Shutdown(ctx); err != nil {
			s.log.Warn("failed to shutdown LAN listener", "error", err)
		}
	}
	if err := s.net.RemoveDNSInbound(ctx); err != nil {
		s.log.Warn("could not remove the DNS firewall rule", "error", err)
	}
	return s.repos.Settings.Set(ctx, lanEnabledKey, "false")
}

// SetTamperAlerts enables or disables DNS drift monitoring.
func (s *Service) SetTamperAlerts(enabled bool) { s.tamperAlerts.Store(enabled) }

// watchTampering periodically verifies that system DNS still points at the
// engine and records one event per drift while protection is applied.
func (s *Service) watchTampering(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	reported := false
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if !s.applied.Load() || !s.tamperAlerts.Load() {
				reported = false
				continue
			}
			ok, err := s.net.Verify(ctx, []string{"127.0.0.1"})
			if err != nil || ok {
				reported = false
				continue
			}
			if reported {
				continue
			}
			reported = true
			s.log.Warn("system DNS changed while protection is enabled")
			if _, err := s.db.Raw().ExecContext(ctx, `INSERT INTO service_events(timestamp,level,component,message,detail) VALUES(?,?,?,?,?)`,
				time.Now().UTC().Format(time.RFC3339), "warning", "protection",
				"DNS configuration changed while protection is enabled",
				"Re-enable protection or check for another DNS client"); err != nil {
				s.log.Warn("could not record tamper event", "error", err)
			}
		}
	}
}
