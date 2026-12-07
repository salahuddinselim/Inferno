//go:build !windows

package devices

import (
	"context"
	"errors"
)

type Info struct {
	ID         string
	IPAddress  string
	MACAddress string
	Connection string
	Status     string
	LastSeen   string
}

func Discover(context.Context) ([]Info, error) {
	return nil, errors.New("ARP discovery is only available on Windows")
}
