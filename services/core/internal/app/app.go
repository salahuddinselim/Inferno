package app

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/sabrware/inferno/services/core/internal/config"
	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/health"
	"github.com/sabrware/inferno/services/core/internal/ipc"
	"github.com/sabrware/inferno/services/core/internal/protection"
	"github.com/sabrware/inferno/services/core/internal/repository"
	"github.com/sabrware/inferno/services/core/internal/service"
	"github.com/sabrware/inferno/services/core/internal/version"
)

// App owns the Core Service lifecycle. Network, DNS and IPC modules are attached
// in later milestones; their startup and shutdown will be added here.
type App struct {
	cfg        config.Config
	log        *slog.Logger
	db         *database.DB
	health     *health.Registry
	repos      *repository.Bundle
	ipc        *ipc.DevAdapter
	server     *ipc.Server
	events     *ipc.EventQueue
	protection *protection.Service
}

func New(cfg config.Config, log *slog.Logger) *App {
	return &App{
		cfg:    cfg,
		log:    log,
		health: health.New(),
	}
}

// Run initializes all modules, blocks until ctx is cancelled, then shuts down
// in an ordered, bounded sequence. It never calls os.Exit itself.
func (a *App) Run(ctx context.Context) error {
	if err := a.cfg.EnsureDirectories(); err != nil {
		return fmt.Errorf("prepare directories: %w", err)
	}

	db, err := database.Open(a.cfg.DatabasePath)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	a.db = db
	a.repos = repository.New(db)
	a.ipc = ipc.NewDevAdapter()
	a.events = ipc.NewEventQueue(128)
	defer func() {
		if err := db.Close(); err != nil {
			a.log.Error("database close failed", "error", err)
		}
	}()

	applied, err := db.Migrate(ctx)
	if err != nil {
		return fmt.Errorf("migrate database: %w", err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		return fmt.Errorf("seed defaults: %w", err)
	}
	if err := db.Integrity(ctx); err != nil {
		return fmt.Errorf("database integrity: %w", err)
	}
	a.health.Set("database", "SQLite open, migrated and verified", health.Healthy)
	a.health.Set("service", version.UserAgent(), health.Healthy)

	protectionService := protection.New(protection.Config{
		ListenAddr: a.cfg.DNSListenAddr,
		Upstreams:  a.cfg.DNSUpstreams,
	}, a.db, a.repos, a.log)
	if err := protectionService.Start(ctx); err != nil {
		a.log.Warn("DNS protection engine unavailable", "error", err)
		a.health.Set("dns", err.Error(), health.Critical)
	} else {
		a.protection = protectionService
		a.health.Set("dns", "DNS filtering engine listening", health.Healthy)
	}

	registry := service.NewRegistry(service.Context{
		Repos: a.repos,
		DB:    a.db,
		Health: func() []health.Component {
			return a.health.Snapshot()
		},
		Uptime:     func() time.Duration { return a.health.Uptime() },
		Protection: a.protection,
	})
	server, err := ipc.NewServer(a.cfg.DataDir, registry, a.log)
	if err != nil {
		a.log.Warn("named pipe server unavailable", "error", err)
		a.health.Set("ipc", "named pipe transport unavailable", health.Critical)
	} else {
		a.server = server
		a.health.Set("ipc", "named pipe listening", health.Healthy)
		go func() {
			if err := server.Serve(ctx); err != nil {
				a.log.Error("named pipe server failed", "error", err)
				a.health.Set("ipc", err.Error(), health.Critical)
			}
		}()
	}
	if err := db.RecordEvent(ctx, "info", "app", "Core Service started",
		fmt.Sprintf("version=%s applied_migrations=%d", version.Version, len(applied))); err != nil {
		a.log.Warn("could not record startup event", "error", err)
	}
	a.log.Info("core service initialized",
		"product", version.Product,
		"company", version.Company,
		"version", version.Version,
		"migrations_applied", len(applied),
		"database", a.cfg.DatabasePath)

	monitorCtx, stopMonitor := context.WithCancel(ctx)
	defer stopMonitor()
	go a.health.Monitor(monitorCtx, a.cfg.HealthInterval, func(probeCtx context.Context) {
		if probeCtx.Err() != nil {
			return
		}
		if err := a.db.Probe(probeCtx); err != nil {
			a.health.Set("database", err.Error(), health.Critical)
			a.log.Error("database health check failed", "error", err)
			return
		}
		a.health.Set("database", "SQLite connection verified", health.Healthy)
	})

	<-ctx.Done()
	a.log.Info("shutdown requested", "timeout", a.cfg.ShutdownTimeout.String())
	return a.shutdown()
}

func (a *App) shutdown() error {
	a.health.Set("service", "shutting down", health.Warning)
	if a.server != nil {
		if err := a.server.Stop(); err != nil {
			a.log.Warn("named pipe stop failed", "error", err)
		}
	}
	if a.protection != nil {
		if a.protection.Applied() {
			// Never leave the machine pointed at a resolver that is about to
			// stop. This also runs on service stop/uninstall.
			protectionCtx, cancel := context.WithTimeout(context.Background(), a.cfg.ShutdownTimeout)
			if err := a.protection.Disable(protectionCtx); err != nil {
				a.log.Warn("could not restore DNS settings during shutdown", "error", err)
			}
			cancel()
		}
		protectionCtx, cancel := context.WithTimeout(context.Background(), a.cfg.ShutdownTimeout)
		if err := a.protection.Stop(protectionCtx); err != nil {
			a.log.Warn("protection stop failed", "error", err)
		}
		cancel()
	}
	ctx, cancel := context.WithTimeout(context.Background(), a.cfg.ShutdownTimeout)
	defer cancel()
	if err := a.db.RecordEvent(ctx, "info", "app", "Core Service stopping", "graceful shutdown"); err != nil {
		a.log.Warn("could not record shutdown event", "error", err)
	}
	a.log.Info("core service stopped", "uptime", a.health.Uptime().Round(time.Second).String())
	return nil
}

// Health returns the current health snapshot for diagnostics and IPC.
func (a *App) Health() []health.Component {
	if a.health == nil {
		return nil
	}
	return a.health.Snapshot()
}

// DB exposes the database to modules attached in later milestones.
func (a *App) DB() *database.DB { return a.db }

// Repositories exposes the data access layer to API handlers in later milestones.
func (a *App) Repositories() *repository.Bundle { return a.repos }

// IPC returns the isolated development adapter; production transport is Milestone 2.
func (a *App) IPC() *ipc.DevAdapter { return a.ipc }
