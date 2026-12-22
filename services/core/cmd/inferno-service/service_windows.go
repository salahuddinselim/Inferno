//go:build windows

package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"

	"github.com/sabrware/inferno/services/core/internal/config"
	"github.com/sabrware/inferno/services/core/internal/ipc"
)

// serviceName is the SCM name used by the installer and recovery actions.
const serviceName = "INFERNO"

// runServiceCommand handles the installer-facing subcommands. It returns
// handled=false for normal application arguments.
func runServiceCommand(args []string) (bool, error) {
	if len(args) == 0 {
		return false, nil
	}
	switch args[0] {
	case "install":
		return true, installService()
	case "uninstall":
		return true, uninstallService()
	default:
		return false, nil
	}
}

// installService registers this executable as an auto-start LocalSystem
// service with crash recovery, allows the invoking user to use its IPC
// channel, and starts it. It is idempotent and must run elevated.
func installService() error {
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	executable, err = filepath.Abs(executable)
	if err != nil {
		return err
	}

	cfg := config.Default()
	if err := os.MkdirAll(cfg.DataDir, 0o700); err != nil {
		return fmt.Errorf("create data directory: %w", err)
	}
	sid, err := currentUserSID()
	if err != nil {
		return fmt.Errorf("resolve user SID: %w", err)
	}
	allowed := "# SIDs allowed to talk to the INFERNO Core Service\r\n" + sid + "\r\n"
	if err := os.WriteFile(filepath.Join(cfg.DataDir, ipc.AllowedClientsFile), []byte(allowed), 0o644); err != nil {
		return fmt.Errorf("write allowed clients: %w", err)
	}

	manager, err := mgr.Connect()
	if err != nil {
		return fmt.Errorf("connect to the service manager (run elevated): %w", err)
	}
	defer manager.Disconnect()

	service, err := manager.OpenService(serviceName)
	if err != nil {
		service, err = manager.CreateService(serviceName, executable, mgr.Config{
			DisplayName: "INFERNO Core Service",
			Description: "DNS filtering and network protection for INFERNO.",
			StartType:   mgr.StartAutomatic,
		})
		if err != nil {
			return fmt.Errorf("create service: %w", err)
		}
	}
	defer service.Close()

	if err := service.SetRecoveryActions([]mgr.RecoveryAction{
		{Type: mgr.ServiceRestart, Delay: 5 * time.Second},
		{Type: mgr.ServiceRestart, Delay: 10 * time.Second},
		{Type: mgr.ServiceRestart, Delay: 30 * time.Second},
	}, 86400); err != nil {
		return fmt.Errorf("set recovery actions: %w", err)
	}
	if err := service.Start(); err != nil && !errors.Is(err, windows.ERROR_SERVICE_ALREADY_RUNNING) {
		return fmt.Errorf("start service: %w", err)
	}
	return nil
}

// uninstallService stops the service gracefully (which restores DNS) and
// deletes it. It must run elevated and is a no-op when not installed.
func uninstallService() error {
	manager, err := mgr.Connect()
	if err != nil {
		return fmt.Errorf("connect to the service manager (run elevated): %w", err)
	}
	defer manager.Disconnect()

	service, err := manager.OpenService(serviceName)
	if err != nil {
		if errors.Is(err, windows.ERROR_SERVICE_DOES_NOT_EXIST) {
			return nil
		}
		return fmt.Errorf("open service: %w", err)
	}
	defer service.Close()

	status, err := service.Control(svc.Stop)
	if err != nil && !errors.Is(err, windows.ERROR_SERVICE_NOT_ACTIVE) {
		return fmt.Errorf("stop service: %w", err)
	}
	deadline := time.Now().Add(30 * time.Second)
	for status.State != svc.Stopped && time.Now().Before(deadline) {
		time.Sleep(500 * time.Millisecond)
		status, err = service.Query()
		if err != nil {
			return fmt.Errorf("query service: %w", err)
		}
	}
	if status.State != svc.Stopped {
		return fmt.Errorf("service did not stop (state %d)", status.State)
	}
	if err := service.Delete(); err != nil {
		return fmt.Errorf("delete service: %w", err)
	}
	return nil
}

func currentUserSID() (string, error) {
	token := windows.GetCurrentProcessToken()
	user, err := token.GetTokenUser()
	if err != nil {
		return "", err
	}
	return user.User.Sid.String(), nil
}

// serviceRun adapts the application to the Windows Service Control Manager.
type serviceRun struct {
	run func(ctx context.Context) error
}

// Execute implements svc.Handler. It runs the application until SCM requests
// a stop or the application exits on its own.
func (s *serviceRun) Execute(_ []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- s.run(ctx) }()

	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	for {
		select {
		case request := <-requests:
			switch request.Cmd {
			case svc.Interrogate:
				status <- request.CurrentStatus
			case svc.Stop, svc.Shutdown:
				status <- svc.Status{State: svc.StopPending}
				cancel()
				select {
				case <-done:
				case <-time.After(25 * time.Second):
				}
				return false, 0
			}
		case err := <-done:
			if err != nil && !errors.Is(err, context.Canceled) {
				return true, 1
			}
			return false, 0
		}
	}
}

// runAsWindowsService runs the app under the SCM when this process was
// started as a service. It reports whether service mode handled execution.
func runAsWindowsService(run func(ctx context.Context) error) (bool, error) {
	isService, err := svc.IsWindowsService()
	if err != nil || !isService {
		return false, err
	}
	return true, svc.Run(serviceName, &serviceRun{run: run})
}
