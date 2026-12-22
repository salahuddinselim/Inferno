//go:build !windows

package network

import (
	"context"
	"errors"
)

// UnsupportedSystem is used on platforms where INFERNO does not yet manage
// system DNS. The DNS engine still runs; only the apply/restore step fails.
type UnsupportedSystem struct{}

// NewSystem returns the stub for non-Windows platforms.
func NewSystem() System {
	return UnsupportedSystem{}
}

var errUnsupported = errors.New("network: system DNS management is only implemented on Windows")

// Adapters implements System.
func (UnsupportedSystem) Adapters(context.Context) ([]Adapter, error) { return nil, errUnsupported }

// SetDNS implements System.
func (UnsupportedSystem) SetDNS(context.Context, Adapter, []string) error { return errUnsupported }

// ResetDNS implements System.
func (UnsupportedSystem) ResetDNS(context.Context, Adapter) error { return errUnsupported }

// FlushCache implements System.
func (UnsupportedSystem) FlushCache(context.Context) error { return errUnsupported }

// AllowDNSInbound is a no-op outside Windows (no host firewall integration).
func (UnsupportedSystem) AllowDNSInbound(context.Context) error { return nil }

// RemoveDNSInbound is a no-op outside Windows.
func (UnsupportedSystem) RemoveDNSInbound(context.Context) error { return nil }
