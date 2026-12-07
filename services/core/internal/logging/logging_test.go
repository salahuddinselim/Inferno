package logging

import (
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/sabrware/inferno/services/core/internal/config"
)

func TestNewWritesStructuredLog(t *testing.T) {
	dir := t.TempDir()
	cfg := config.Default()
	cfg.DataDir = dir
	cfg.DatabasePath = filepath.Join(dir, "inferno.db")
	cfg.LogPath = filepath.Join(dir, "logs", "service.log")
	cfg.LogLevel = "info"

	logger, closer, err := New(cfg)
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	logger.Info("unit test marker", "product", "INFERNO", "company", "SabrWare")
	if err := closer.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}

	body, err := os.ReadFile(cfg.LogPath)
	if err != nil {
		t.Fatalf("read log: %v", err)
	}
	if !strings.Contains(string(body), "unit test marker") {
		t.Fatalf("log missing message: %s", body)
	}
	var entry map[string]any
	line := strings.Split(strings.TrimSpace(string(body)), "\n")[0]
	if err := json.Unmarshal([]byte(line), &entry); err != nil {
		t.Fatalf("log is not JSON: %v (%s)", err, line)
	}
	if entry["company"] != "SabrWare" {
		t.Fatalf("structured attribute missing: %v", entry)
	}
	_ = slog.Default()
}
