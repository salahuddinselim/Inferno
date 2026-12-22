// Package network snapshots, applies and restores the machine's DNS
// configuration. Privileged changes are delegated to a System implementation
// so the orchestration logic is testable without touching the host.
package network

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

// Adapter is one address family of an interface's DNS configuration.
type Adapter struct {
	Name    string   `json:"name"`
	Family  string   `json:"family"` // "IPv4" or "IPv6"
	Servers []string `json:"servers"`
	DHCP    bool     `json:"dhcp"`
}

// Snapshot is the DNS state captured before protection is applied.
type Snapshot struct {
	CapturedAt time.Time `json:"capturedAt"`
	Adapters   []Adapter `json:"adapters"`
}

// System performs the privileged operations. WindowsSystem is the real
// implementation; tests substitute a fake.
type System interface {
	Adapters(ctx context.Context) ([]Adapter, error)
	SetDNS(ctx context.Context, adapter Adapter, servers []string) error
	ResetDNS(ctx context.Context, adapter Adapter) error
	FlushCache(ctx context.Context) error
	AllowDNSInbound(ctx context.Context) error
	RemoveDNSInbound(ctx context.Context) error
}

// Manager orchestrates snapshot, apply, verify and restore.
type Manager struct {
	system System
}

// NewManager wires a manager to a System.
func NewManager(system System) *Manager {
	return &Manager{system: system}
}

// Snapshot captures the current DNS configuration.
func (m *Manager) Snapshot(ctx context.Context) (Snapshot, error) {
	adapters, err := m.system.Adapters(ctx)
	if err != nil {
		return Snapshot{}, err
	}
	return Snapshot{CapturedAt: time.Now().UTC(), Adapters: adapters}, nil
}

// Apply points every captured adapter at servers. If any adapter fails the
// snapshot is restored before the error is returned.
func (m *Manager) Apply(ctx context.Context, snapshot Snapshot, servers []string) error {
	for _, adapter := range snapshot.Adapters {
		if !adapter.DHCP && len(adapter.Servers) == 0 {
			// Nothing is configured on this family, so there is nothing to
			// redirect (and nothing to restore afterwards).
			continue
		}
		if err := m.system.SetDNS(ctx, adapter, servers); err != nil {
			_ = m.Restore(ctx, snapshot)
			return fmt.Errorf("network: apply DNS to %s (%s): %w", adapter.Name, adapter.Family, err)
		}
	}
	return m.system.FlushCache(ctx)
}

// Restore puts the captured configuration back, using DHCP reset when the
// adapter was DHCP-configured.
func (m *Manager) Restore(ctx context.Context, snapshot Snapshot) error {
	var errs []error
	for _, adapter := range snapshot.Adapters {
		var err error
		switch {
		case adapter.DHCP:
			err = m.system.ResetDNS(ctx, adapter)
		case len(adapter.Servers) > 0:
			err = m.system.SetDNS(ctx, adapter, adapter.Servers)
		default:
			// Nothing was configured for this family; leave it untouched
			// rather than switching it to DHCP.
			continue
		}
		if err != nil {
			errs = append(errs, fmt.Errorf("%s (%s): %w", adapter.Name, adapter.Family, err))
		}
	}
	if err := m.system.FlushCache(ctx); err != nil {
		errs = append(errs, err)
	}
	return errors.Join(errs...)
}

// Verify reports whether every adapter in an applied address family currently
// resolves through one of the wanted servers.
func (m *Manager) Verify(ctx context.Context, servers []string) (bool, error) {
	current, err := m.system.Adapters(ctx)
	if err != nil {
		return false, err
	}
	wanted := make(map[string]bool, len(servers))
	families := make(map[string]bool, 2)
	for _, server := range servers {
		wanted[server] = true
		families[familyOf(server)] = true
	}
	checked := false
	for _, adapter := range current {
		if !families[adapter.Family] {
			continue
		}
		checked = true
		matched := false
		for _, server := range adapter.Servers {
			if wanted[server] {
				matched = true
				break
			}
		}
		if !matched {
			return false, nil
		}
	}
	return checked, nil
}

// AllowDNSInbound opens the LAN DNS firewall rules.
func (m *Manager) AllowDNSInbound(ctx context.Context) error { return m.system.AllowDNSInbound(ctx) }

// RemoveDNSInbound removes the LAN DNS firewall rules.
func (m *Manager) RemoveDNSInbound(ctx context.Context) error { return m.system.RemoveDNSInbound(ctx) }

// familyOf classifies a DNS server address.
func familyOf(server string) string {
	if strings.Contains(server, ":") {
		return "IPv6"
	}
	return "IPv4"
}
