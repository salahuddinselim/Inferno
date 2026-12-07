package database

import (
	"context"
	"path/filepath"
	"testing"
)

func openTestDB(t *testing.T) *DB {
	t.Helper()
	db, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func TestMigrateIsOrderedAndIdempotent(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	applied, err := db.Migrate(ctx)
	if err != nil {
		t.Fatalf("Migrate: %v", err)
	}
	if len(applied) != 1 || applied[0] != 1 {
		t.Fatalf("unexpected applied versions: %v", applied)
	}
	applied, err = db.Migrate(ctx)
	if err != nil {
		t.Fatalf("second Migrate: %v", err)
	}
	if len(applied) != 0 {
		t.Fatalf("migrations re-applied: %v", applied)
	}
	if err := db.Integrity(ctx); err != nil {
		t.Fatalf("Integrity: %v", err)
	}
}

func TestSeedDefaultsAndSettings(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		t.Fatalf("SeedDefaults: %v", err)
	}
	var count int
	if err := db.Raw().QueryRowContext(ctx, `SELECT COUNT(*) FROM categories`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 8 {
		t.Fatalf("categories = %d, want 8", count)
	}
	value, ok, err := db.GetSetting(ctx, "app.settings")
	if err != nil || !ok {
		t.Fatalf("app.settings missing: ok=%v err=%v", ok, err)
	}
	if err := db.SetSetting(ctx, "app.settings", `{"theme":"dark"}`); err != nil {
		t.Fatal(err)
	}
	value, _, _ = db.GetSetting(ctx, "app.settings")
	if value != `{"theme":"dark"}` {
		t.Fatalf("setting not updated: %s", value)
	}
}

func TestForeignKeysAndEventRecording(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	_, err := db.Raw().ExecContext(ctx, `INSERT INTO domain_rules(id,domain,action,scope,device_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`,
		"r1", "example.com", "block", "device", "missing-device", "now", "now")
	if err == nil {
		t.Fatal("expected foreign key violation")
	}
	if err := db.RecordEvent(ctx, "info", "test", "marker", "detail"); err != nil {
		t.Fatalf("RecordEvent: %v", err)
	}
	var message string
	if err := db.Raw().QueryRowContext(ctx, `SELECT message FROM service_events WHERE component='test'`).Scan(&message); err != nil {
		t.Fatal(err)
	}
	if message != "marker" {
		t.Fatalf("unexpected event message: %q", message)
	}
}

func TestProbeDetectsClosedConnection(t *testing.T) {
	db := openTestDB(t)
	if err := db.Probe(context.Background()); err != nil {
		t.Fatalf("probe on healthy database failed: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	if err := db.Probe(context.Background()); err == nil {
		t.Fatal("probe should fail after close")
	}
}

func TestDataPersistsAfterReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "persist.db")
	ctx := context.Background()
	first, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := first.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err := first.SetSetting(ctx, "durable", `{"value":42}`); err != nil {
		t.Fatal(err)
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}

	second, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	applied, err := second.Migrate(ctx)
	if err != nil || len(applied) != 0 {
		t.Fatalf("reopen migration failed: applied=%v err=%v", applied, err)
	}
	value, ok, err := second.GetSetting(ctx, "durable")
	if err != nil || !ok || value != `{"value":42}` {
		t.Fatalf("setting did not persist: value=%q ok=%v err=%v", value, ok, err)
	}
	if err := second.Integrity(ctx); err != nil {
		t.Fatalf("integrity after reopen: %v", err)
	}
}

func TestTamperedMigrationIsDetected(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Raw().ExecContext(ctx, `UPDATE schema_migrations SET checksum='tampered' WHERE version=1`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Migrate(ctx); err == nil {
		t.Fatal("expected checksum mismatch error")
	}
}
