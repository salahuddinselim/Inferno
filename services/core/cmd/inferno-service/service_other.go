//go:build !windows

package main

import (
	"context"
	"fmt"
)

// runAsWindowsService is a no-op outside Windows.
func runAsWindowsService(func(ctx context.Context) error) (bool, error) {
	return false, nil
}

// runServiceCommand rejects the Windows-only installer subcommands.
func runServiceCommand(args []string) (bool, error) {
	if len(args) > 0 && (args[0] == "install" || args[0] == "uninstall") {
		return true, fmt.Errorf("%s is only supported on Windows", args[0])
	}
	return false, nil
}
