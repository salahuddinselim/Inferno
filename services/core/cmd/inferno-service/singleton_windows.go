//go:build windows

package main

import (
	"errors"
	"fmt"

	"golang.org/x/sys/windows"
)

const (
	singletonGlobal = `Global\InfernoCoreServiceSingleInstance`
	singletonLocal  = `Local\InfernoCoreServiceSingleInstance`
)

func acquireSingleton() (func(), error) {
	handle, err := createNamedMutex(singletonGlobal)
	if errors.Is(err, windows.ERROR_ACCESS_DENIED) {
		handle, err = createNamedMutex(singletonLocal)
	}
	if err != nil {
		if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
			return nil, fmt.Errorf("another INFERNO Core Service instance is already running")
		}
		return nil, fmt.Errorf("create singleton mutex: %w", err)
	}
	return func() {
		_ = windows.ReleaseMutex(handle)
		_ = windows.CloseHandle(handle)
	}, nil
}

func createNamedMutex(name string) (windows.Handle, error) {
	wide, err := windows.UTF16PtrFromString(name)
	if err != nil {
		return 0, err
	}
	return windows.CreateMutex(nil, true, wide)
}
