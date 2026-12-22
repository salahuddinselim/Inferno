//go:build windows

package service

import (
	"strings"

	"golang.org/x/sys/windows/registry"
)

// detectDoHPolicy inspects browser policy for DNS-over-HTTPS. It returns
// "detected" (policy forces DoH), "not-detected" (policy explicitly disables
// it) or "unknown" (no policy: browsers may still enable DoH themselves).
func detectDoHPolicy() string {
	detected, disabled := false, false
	for _, entry := range []struct{ path, value string }{
		{`SOFTWARE\Policies\Microsoft\Edge`, "DnsOverHttpsMode"},
		{`SOFTWARE\Policies\Google\Chrome`, "DnsOverHttpsMode"},
	} {
		mode, err := readPolicyString(entry.path, entry.value)
		if err != nil {
			continue
		}
		switch strings.ToLower(mode) {
		case "off":
			disabled = true
		case "automatic", "secure":
			detected = true
		}
	}
	switch {
	case detected:
		return "detected"
	case disabled:
		return "not-detected"
	default:
		return "unknown"
	}
}

func readPolicyString(path, name string) (string, error) {
	key, err := registry.OpenKey(registry.LOCAL_MACHINE, path, registry.QUERY_VALUE)
	if err != nil {
		return "", err
	}
	defer func() { _ = key.Close() }()
	value, _, err := key.GetStringValue(name)
	return value, err
}
