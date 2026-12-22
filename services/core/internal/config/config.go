package config

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const (
	EnvDataDir         = "INFERNO_DATA_DIR"
	EnvLogLevel        = "INFERNO_LOG_LEVEL"
	EnvShutdownTimeout = "INFERNO_SHUTDOWN_TIMEOUT"
	EnvHealthInterval  = "INFERNO_HEALTH_INTERVAL"
	EnvEnvironment     = "INFERNO_ENV"
	EnvDNSAddr         = "INFERNO_DNS_ADDR"
	EnvDNSUpstreams    = "INFERNO_DNS_UPSTREAMS"

	defaultShutdownTimeout = 15 * time.Second
	defaultHealthInterval  = 10 * time.Second
	defaultDNSAddr         = "127.0.0.1:53"
)

// Config contains all Core Service settings. It is intentionally free of network
// and protection policy values; those live in the database and are managed by
// later milestones.
type Config struct {
	DataDir         string
	DatabasePath    string
	LogPath         string
	LogLevel        string
	Environment     string
	ShutdownTimeout time.Duration
	HealthInterval  time.Duration
	DNSListenAddr   string
	DNSUpstreams    []string
}

// Default returns the on-disk layout used by the installed Windows service.
func Default() Config {
	dataDir := os.Getenv(EnvDataDir)
	if dataDir == "" {
		if runtime.GOOS == "windows" {
			programData := os.Getenv("PROGRAMDATA")
			if programData == "" {
				programData = `C:\ProgramData`
			}
			dataDir = filepath.Join(programData, "SabrWare", "INFERNO")
		} else if base, err := os.UserConfigDir(); err == nil {
			dataDir = filepath.Join(base, "INFERNO")
		} else {
			dataDir = filepath.Join(os.TempDir(), "INFERNO")
		}
	}
	return Config{
		DataDir:         dataDir,
		DatabasePath:    filepath.Join(dataDir, "inferno.db"),
		LogPath:         filepath.Join(dataDir, "logs", "inferno-service.log"),
		LogLevel:        "info",
		Environment:     "production",
		ShutdownTimeout: defaultShutdownTimeout,
		HealthInterval:  defaultHealthInterval,
		DNSListenAddr:   defaultDNSAddr,
	}
}

// Load applies environment overrides and validates the resulting configuration.
func Load() (Config, error) {
	cfg := Default()

	if v := os.Getenv(EnvLogLevel); v != "" {
		cfg.LogLevel = v
	}
	if v := os.Getenv(EnvEnvironment); v != "" {
		cfg.Environment = v
	}
	if v := os.Getenv(EnvShutdownTimeout); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return Config{}, fmt.Errorf("invalid %s: %w", EnvShutdownTimeout, err)
		}
		cfg.ShutdownTimeout = d
	}
	if v := os.Getenv(EnvHealthInterval); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil {
			return Config{}, fmt.Errorf("invalid %s: %w", EnvHealthInterval, err)
		}
		cfg.HealthInterval = d
	}
	if v := os.Getenv(EnvDNSAddr); v != "" {
		cfg.DNSListenAddr = v
	}
	if v := os.Getenv(EnvDNSUpstreams); v != "" {
		cfg.DNSUpstreams = cfg.DNSUpstreams[:0]
		for _, part := range strings.Split(v, ",") {
			if trimmed := strings.TrimSpace(part); trimmed != "" {
				cfg.DNSUpstreams = append(cfg.DNSUpstreams, trimmed)
			}
		}
	}

	if err := cfg.Validate(); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

// Validate rejects unusable configuration before any service component starts.
func (c Config) Validate() error {
	if c.DataDir == "" {
		return fmt.Errorf("data directory is empty")
	}
	if !filepath.IsAbs(c.DataDir) {
		return fmt.Errorf("data directory must be absolute: %q", c.DataDir)
	}
	if c.DatabasePath == "" || c.LogPath == "" {
		return fmt.Errorf("database and log paths are required")
	}
	if c.ShutdownTimeout <= 0 {
		return fmt.Errorf("shutdown timeout must be positive")
	}
	if c.HealthInterval <= 0 {
		return fmt.Errorf("health interval must be positive")
	}
	var level slog.Level
	if err := level.UnmarshalText([]byte(c.LogLevel)); err != nil {
		return fmt.Errorf("invalid log level %q: %w", c.LogLevel, err)
	}
	return nil
}

// EnsureDirectories creates the data and log directories with owner-only permissions
// on non-Windows platforms. Windows ACLs are applied by the installer (Milestone 22).
func (c Config) EnsureDirectories() error {
	if err := os.MkdirAll(c.DataDir, 0o700); err != nil {
		return fmt.Errorf("create data directory: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(c.LogPath), 0o700); err != nil {
		return fmt.Errorf("create log directory: %w", err)
	}
	return nil
}

// Summary returns non-sensitive values suitable for diagnostics output.
func (c Config) Summary() map[string]string {
	return map[string]string{
		"environment":      c.Environment,
		"data_dir":         c.DataDir,
		"shutdown_timeout": strconv.FormatInt(int64(c.ShutdownTimeout.Seconds()), 10) + "s",
		"health_interval":  strconv.FormatInt(int64(c.HealthInterval.Seconds()), 10) + "s",
	}
}
