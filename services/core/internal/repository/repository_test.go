package repository

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/sabrware/inferno/services/core/internal/apperror"
	"github.com/sabrware/inferno/services/core/internal/database"
)

func TestRepositoryRoundTrip(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "repo.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		t.Fatal(err)
	}
	repos := New(db)

	if err := repos.Settings.Set(ctx, "app.settings", `{"theme":"dark"}`); err != nil {
		t.Fatal(err)
	}
	setting, ok, err := repos.Settings.Get(ctx, "app.settings")
	if err != nil || !ok || setting.Value != `{"theme":"dark"}` {
		t.Fatalf("setting round trip failed: %+v ok=%v err=%v", setting, ok, err)
	}
	if _, ok, err := repos.Settings.Get(ctx, "missing"); err != nil || ok {
		t.Fatalf("missing setting should not be found: ok=%v err=%v", ok, err)
	}

	device := Device{ID: "dev-1", Name: "Laptop", IPAddress: "192.168.1.10", Connection: "Wi-Fi", Status: "online", FirstSeen: "now", LastSeen: "now"}
	if err := repos.Devices.Save(ctx, device); err != nil {
		t.Fatal(err)
	}
	got, ok, err := repos.Devices.Get(ctx, "dev-1")
	if err != nil || !ok || got.Name != "Laptop" {
		t.Fatalf("device round trip failed: %+v ok=%v err=%v", got, ok, err)
	}
	list, err := repos.Devices.List(ctx)
	if err != nil || len(list) != 1 {
		t.Fatalf("device list failed: n=%d err=%v", len(list), err)
	}

	rule := DomainRule{ID: "rule-1", Domain: "example.com", Action: "block", Category: "Custom", Source: "user", CreatedAt: "now", UpdatedAt: "now", Enabled: true, Scope: "global"}
	if err := repos.Rules.Save(ctx, rule); err != nil {
		t.Fatal(err)
	}
	rules, err := repos.Rules.List(ctx)
	if err != nil || len(rules) != 1 || !rules[0].Enabled {
		t.Fatalf("rule list failed: %+v err=%v", rules, err)
	}
	if err := repos.Rules.Delete(ctx, "rule-1"); err != nil {
		t.Fatal(err)
	}
	if err := repos.Rules.Delete(ctx, "rule-1"); apperror.Code(err) != apperror.InvalidRequest {
		t.Fatalf("expected invalid_request on missing delete, got %v", err)
	}

	if err := repos.Events.Append(ctx, ServiceEvent{Timestamp: "now", Level: "info", Component: "test", Message: "marker"}); err != nil {
		t.Fatal(err)
	}
	events, err := repos.Events.List(ctx, 10)
	if err != nil || len(events) != 1 || events[0].Message != "marker" {
		t.Fatalf("event list failed: %+v err=%v", events, err)
	}
	if _, err := repos.Events.List(ctx, 0); apperror.Code(err) != apperror.InvalidRequest {
		t.Fatalf("expected invalid limit error, got %v", err)
	}
}
