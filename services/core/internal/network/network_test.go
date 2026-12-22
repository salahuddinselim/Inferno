package network

import (
	"context"
	"errors"
	"testing"
)

type setCall struct {
	adapter Adapter
	servers []string
}

type fakeSystem struct {
	adapters   []Adapter
	setCalls   []setCall
	resetCalls []Adapter
	flushes    int
	failOn     string
}

func (f *fakeSystem) Adapters(context.Context) ([]Adapter, error) {
	return append([]Adapter(nil), f.adapters...), nil
}

func (f *fakeSystem) SetDNS(_ context.Context, adapter Adapter, servers []string) error {
	if adapter.Name == f.failOn {
		return errors.New("boom")
	}
	f.setCalls = append(f.setCalls, setCall{adapter: adapter, servers: servers})
	return nil
}

func (f *fakeSystem) ResetDNS(_ context.Context, adapter Adapter) error {
	f.resetCalls = append(f.resetCalls, adapter)
	return nil
}

func (f *fakeSystem) FlushCache(context.Context) error {
	f.flushes++
	return nil
}

func (f *fakeSystem) AllowDNSInbound(context.Context) error  { return nil }
func (f *fakeSystem) RemoveDNSInbound(context.Context) error { return nil }

func testSnapshot() Snapshot {
	return Snapshot{Adapters: []Adapter{
		{Name: "Ethernet", Family: "IPv4", Servers: []string{"192.168.1.1"}, DHCP: true},
		{Name: "Wi-Fi", Family: "IPv4", Servers: []string{"8.8.8.8", "1.1.1.1"}, DHCP: false},
	}}
}

func TestApplyAndRestore(t *testing.T) {
	fake := &fakeSystem{}
	manager := NewManager(fake)
	snapshot := testSnapshot()

	if err := manager.Apply(context.Background(), snapshot, []string{"127.0.0.1", "::1"}); err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if len(fake.setCalls) != 2 {
		t.Fatalf("set calls = %d, want 2", len(fake.setCalls))
	}
	if fake.flushes != 1 {
		t.Fatalf("flushes = %d, want 1", fake.flushes)
	}

	if err := manager.Restore(context.Background(), snapshot); err != nil {
		t.Fatalf("Restore: %v", err)
	}
	if len(fake.resetCalls) != 1 || fake.resetCalls[0].Name != "Ethernet" {
		t.Fatalf("reset calls = %+v, want one for Ethernet", fake.resetCalls)
	}
	last := fake.setCalls[len(fake.setCalls)-1]
	if last.adapter.Name != "Wi-Fi" || len(last.servers) != 2 || last.servers[0] != "8.8.8.8" {
		t.Fatalf("Wi-Fi was not restored to its original servers: %+v", last)
	}
}

func TestApplyRollsBackOnFailure(t *testing.T) {
	fake := &fakeSystem{failOn: "Wi-Fi"}
	manager := NewManager(fake)

	err := manager.Apply(context.Background(), testSnapshot(), []string{"127.0.0.1"})
	if err == nil {
		t.Fatal("expected Apply to fail")
	}
	// Ethernet was applied first, then restored: one reset (it was DHCP).
	if len(fake.resetCalls) != 1 || fake.resetCalls[0].Name != "Ethernet" {
		t.Fatalf("rollback did not restore Ethernet: %+v", fake.resetCalls)
	}
}

func TestVerify(t *testing.T) {
	fake := &fakeSystem{adapters: []Adapter{
		{Name: "Ethernet", Family: "IPv4", Servers: []string{"127.0.0.1"}},
		{Name: "Wi-Fi", Family: "IPv6", Servers: []string{"::1"}},
	}}
	manager := NewManager(fake)
	// IPv6 adapters are ignored when only IPv4 servers were applied.
	if ok, err := manager.Verify(context.Background(), []string{"127.0.0.1"}); err != nil || !ok {
		t.Fatalf("Verify = %v, %v; want true", ok, err)
	}
	if ok, err := manager.Verify(context.Background(), []string{"127.0.0.1", "::1"}); err != nil || !ok {
		t.Fatalf("Verify both families = %v, %v; want true", ok, err)
	}

	fake.adapters[1].Family = "IPv4"
	fake.adapters[1].Servers = []string{"8.8.8.8"}
	if ok, _ := manager.Verify(context.Background(), []string{"127.0.0.1"}); ok {
		t.Fatal("Verify should fail when an IPv4 adapter points elsewhere")
	}

	fake.adapters = nil
	if ok, _ := manager.Verify(context.Background(), []string{"127.0.0.1"}); ok {
		t.Fatal("Verify should fail with no adapters")
	}
}
