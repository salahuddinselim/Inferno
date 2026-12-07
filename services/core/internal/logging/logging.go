package logging

import (
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"

	"github.com/sabrware/inferno/services/core/internal/config"
)

// New creates a structured JSON logger writing to both stdout and the service log.
// The returned closer must be called during shutdown.
func New(cfg config.Config) (*slog.Logger, io.Closer, error) {
	if err := os.MkdirAll(filepath.Dir(cfg.LogPath), 0o700); err != nil {
		return nil, nil, fmt.Errorf("create log directory: %w", err)
	}
	file, err := os.OpenFile(cfg.LogPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return nil, nil, fmt.Errorf("open log file: %w", err)
	}

	var level slog.Level
	if err := level.UnmarshalText([]byte(cfg.LogLevel)); err != nil {
		_ = file.Close()
		return nil, nil, fmt.Errorf("parse log level: %w", err)
	}

	handler := slog.NewJSONHandler(io.MultiWriter(file, bestEffortWriter{os.Stdout}), &slog.HandlerOptions{
		Level:     level,
		AddSource: false,
	})
	return slog.New(handler), file, nil
}

// bestEffortWriter mirrors writes to a secondary sink without failing the
// chain. When the service is spawned detached by the desktop app, os.Stdout
// is an invalid handle; io.MultiWriter would otherwise abort on the stdout
// write and the log file would silently stay empty.
type bestEffortWriter struct{ writer io.Writer }

func (w bestEffortWriter) Write(p []byte) (int, error) {
	_, _ = w.writer.Write(p)
	return len(p), nil
}
