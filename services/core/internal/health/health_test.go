package health

import (
	"context"
	"testing"
	"time"
)

func TestRegistrySeverityAndSnapshot(t *testing.T) {
	r := New()
	if got := r.Overall(); got != Unknown {
		t.Fatalf("empty overall = %s", got)
	}
	r.Set("database", "ok", Healthy)
	r.Set("dns", "not started", Unknown)
	r.Set("ipc", "degraded", Warning)
	if got := r.Overall(); got != Warning {
		t.Fatalf("overall = %s, want warning", got)
	}
	r.Set("dns", "down", Critical)
	if got := r.Overall(); got != Critical {
		t.Fatalf("overall = %s, want critical", got)
	}
	snapshot := r.Snapshot()
	if len(snapshot) != 3 || snapshot[0].Name != "database" || snapshot[2].Name != "ipc" {
		t.Fatalf("unexpected snapshot order: %+v", snapshot)
	}
	if r.Uptime() < 0 {
		t.Fatal("negative uptime")
	}
}

func TestMonitorStopsWithContext(t *testing.T) {
	r := New()
	ctx, cancel := context.WithCancel(context.Background())
	calls := make(chan struct{}, 8)
	go r.Monitor(ctx, 10*time.Millisecond, func(context.Context) {
		select {
		case calls <- struct{}{}:
		default:
		}
	})
	select {
	case <-calls:
	case <-time.After(time.Second):
		t.Fatal("monitor did not run initial probe")
	}
	cancel()
	time.Sleep(20 * time.Millisecond)
}
