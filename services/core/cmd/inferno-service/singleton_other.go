//go:build !windows

package main

func acquireSingleton() (func(), error) {
	return func() {}, nil
}
