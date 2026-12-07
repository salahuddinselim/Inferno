package app

import (
	"context"
	"io"
	"log/slog"
	"path/filepath"
	"testing"
	"time"

	"github.com/sabrware/inferno/services/core/internal/config"
)

func testConfig(t *testing.T) config.Config {
	t.Helper()
	dir := t.TempDir()
	return config.Config{
		DataDir:         dir,
		DatabasePath:    filepath.Join(dir, "inferno.db"),
		LogPath:         filepath.Join(dir, "logs", "service.log"),
		LogLevel:        "error",
		Environment:     "test",
		ShutdownTimeout: time.Second,
		HealthInterval:  time.Second,
	}
}

func TestRunStartsAndStopsCleanly(t *testing.T) {
	cfg := testConfig(t)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	application := New(cfg, log)

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- application.Run(ctx) }()

	deadline := time.After(3 * time.Second)
	for {
		if len(application.Health()) >= 2 {
			break
		}
		select {
		case <-deadline:
			cancel()
			t.Fatal("service did not initialize")
		case <-time.After(10 * time.Millisecond):
		}
	}

	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("Run returned error: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("service did not stop")
	}
}

func TestRunReportsInvalidDatabasePath(t *testing.T) {
	cfg := testConfig(t)
	cfg.DatabasePath = ""
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := New(cfg, log).Run(context.Background()); err == nil {
		t.Fatal("expected error for empty database path")
	}
}
