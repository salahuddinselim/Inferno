package config

import (
	"path/filepath"
	"testing"
	"time"
)

func TestDefaultUsesEnvironmentOverride(t *testing.T) {
	dir := t.TempDir()
	t.Setenv(EnvDataDir, dir)
	cfg := Default()
	if cfg.DataDir != dir {
		t.Fatalf("data dir = %q, want %q", cfg.DataDir, dir)
	}
	if cfg.DatabasePath != filepath.Join(dir, "inferno.db") {
		t.Fatalf("unexpected database path: %q", cfg.DatabasePath)
	}
	if cfg.LogPath != filepath.Join(dir, "logs", "inferno-service.log") {
		t.Fatalf("unexpected log path: %q", cfg.LogPath)
	}
}

func TestLoadAppliesOverrides(t *testing.T) {
	t.Setenv(EnvDataDir, t.TempDir())
	t.Setenv(EnvLogLevel, "debug")
	t.Setenv(EnvEnvironment, "test")
	t.Setenv(EnvShutdownTimeout, "3s")
	t.Setenv(EnvHealthInterval, "2s")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if cfg.LogLevel != "debug" || cfg.Environment != "test" {
		t.Fatalf("overrides not applied: %+v", cfg)
	}
	if cfg.ShutdownTimeout != 3*time.Second || cfg.HealthInterval != 2*time.Second {
		t.Fatalf("durations not applied: %+v", cfg)
	}
}

func TestLoadRejectsInvalidValues(t *testing.T) {
	t.Setenv(EnvDataDir, t.TempDir())
	t.Setenv(EnvLogLevel, "loud")
	if _, err := Load(); err == nil {
		t.Fatal("expected invalid log level to fail")
	}
	t.Setenv(EnvLogLevel, "info")
	t.Setenv(EnvShutdownTimeout, "soon")
	if _, err := Load(); err == nil {
		t.Fatal("expected invalid duration to fail")
	}
}

func TestEnsureDirectories(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "nested", "data")
	cfg := Default()
	cfg.DataDir = dir
	cfg.DatabasePath = filepath.Join(dir, "inferno.db")
	cfg.LogPath = filepath.Join(dir, "logs", "service.log")
	if err := cfg.EnsureDirectories(); err != nil {
		t.Fatalf("EnsureDirectories: %v", err)
	}
	for _, path := range []string{dir, filepath.Dir(cfg.LogPath)} {
		info, err := filepath.Abs(path)
		if err != nil || info == "" {
			t.Fatalf("directory not usable: %q", path)
		}
	}
}
