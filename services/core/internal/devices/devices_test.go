//go:build windows

package devices

import (
	"context"
	"net"
	"testing"
)

func TestDiscoverReadsLocalARPTable(t *testing.T) {
	entries, err := Discover(context.Background())
	if err != nil {
		t.Fatalf("Discover: %v", err)
	}
	for _, entry := range entries {
		if net.ParseIP(entry.IPAddress) == nil {
			t.Fatalf("invalid IP from ARP cache: %q", entry.IPAddress)
		}
		if entry.MACAddress == "" || len(entry.MACAddress) < 17 {
			t.Fatalf("invalid MAC from ARP cache: %q", entry.MACAddress)
		}
		if entry.ID != entry.MACAddress {
			t.Fatalf("device id is not stable MAC: %+v", entry)
		}
	}
	for _, entry := range entries {
		t.Logf("device ip=%s mac=%s if=%s", entry.IPAddress, entry.MACAddress, entry.Connection)
	}
	t.Logf("discovered %d local device(s)", len(entries))
}
