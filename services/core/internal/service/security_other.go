//go:build !windows

package service

// detectDoHPolicy cannot inspect browser policy on this platform.
func detectDoHPolicy() string { return "unknown" }
