package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"github.com/sabrware/inferno/services/core/internal/app"
	"github.com/sabrware/inferno/services/core/internal/config"
	"github.com/sabrware/inferno/services/core/internal/logging"
	"github.com/sabrware/inferno/services/core/internal/version"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintf(os.Stderr, "%s: %v\n", version.Product, err)
		os.Exit(1)
	}
}

func run() error {
	releaseSingleton, err := acquireSingleton()
	if err != nil {
		return err
	}
	defer releaseSingleton()

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load configuration: %w", err)
	}
	if err := cfg.EnsureDirectories(); err != nil {
		return fmt.Errorf("prepare directories: %w", err)
	}

	logger, logFile, err := logging.New(cfg)
	if err != nil {
		return fmt.Errorf("initialize logging: %w", err)
	}
	defer func() { _ = logFile.Close() }()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	logger.Info("starting core service",
		"product", version.Product,
		"company", version.Company,
		"version", version.Version,
		"environment", cfg.Environment)

	application := app.New(cfg, logger)
	if err := application.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		logger.Error("core service failed", "error", err)
		return err
	}
	logger.Info("core service exited cleanly")
	return nil
}
