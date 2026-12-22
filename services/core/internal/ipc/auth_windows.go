//go:build windows

package ipc

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/sabrware/inferno/services/core/internal/apperror"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const AllowedSIDsEnv = "INFERNO_ALLOWED_CLIENT_SIDS"

// AllowedClientSIDValue is the HKLM registry value the MSI writes with the
// installing user's SID when the service is installed as LocalSystem.
const AllowedClientSIDValue = "AllowedClientSID"

const registryKey = `Software\SabrWare\INFERNO`

func currentUserSID() (string, error) {
	token := windows.GetCurrentProcessToken()
	user, err := token.GetTokenUser()
	if err != nil {
		return "", err
	}
	return user.User.Sid.String(), nil
}

// registryAllowedSIDs reads the SID left by the installer, if any.
func registryAllowedSIDs() []string {
	key, err := registry.OpenKey(registry.LOCAL_MACHINE, registryKey, registry.QUERY_VALUE)
	if err != nil {
		return nil
	}
	defer func() { _ = key.Close() }()
	value, _, err := key.GetStringValue(AllowedClientSIDValue)
	if err != nil || value == "" {
		return nil
	}
	return []string{value}
}

// AllowedClientsFile lists extra SIDs (one per line) that may talk to the
// service. The installer writes the interactive user's SID here when the
// service runs as LocalSystem.
const AllowedClientsFile = "allowed_clients.txt"

func allowedClientSIDs(dataDir string) ([]string, error) {
	seen := map[string]bool{}
	var out []string
	add := func(sid string) {
		if sid != "" && !seen[sid] {
			seen[sid] = true
			out = append(out, sid)
		}
	}
	add("SY")
	add("BA")
	serviceSID, err := currentUserSID()
	if err != nil {
		return nil, fmt.Errorf("resolve service SID: %w", err)
	}
	add(serviceSID)
	for _, sid := range strings.Split(os.Getenv(AllowedSIDsEnv), ",") {
		add(strings.TrimSpace(sid))
	}
	for _, sid := range registryAllowedSIDs() {
		add(sid)
	}
	if dataDir != "" {
		body, err := os.ReadFile(filepath.Join(dataDir, AllowedClientsFile))
		switch {
		case err == nil:
			for _, line := range strings.Split(string(body), "\n") {
				line = strings.TrimSpace(line)
				if line == "" || strings.HasPrefix(line, "#") {
					continue
				}
				add(line)
			}
		case !errors.Is(err, os.ErrNotExist):
			return nil, fmt.Errorf("read allowed clients: %w", err)
		}
	}
	return out, nil
}

func pipeSDDL(sids []string) string {
	var builder strings.Builder
	builder.WriteString("D:P")
	for _, sid := range sids {
		builder.WriteString("(A;;GA;;;")
		builder.WriteString(sid)
		builder.WriteString(")")
	}
	return builder.String()
}

func keySDDL(sids []string) string {
	var builder strings.Builder
	builder.WriteString("D:P(A;;GA;;;SY)(A;;GA;;;BA)")
	for _, sid := range sids {
		builder.WriteString("(A;;GR;;;")
		builder.WriteString(sid)
		builder.WriteString(")")
	}
	return builder.String()
}

func applyFileACL(path, sddl string) error {
	sd, err := windows.SecurityDescriptorFromString(sddl)
	if err != nil {
		return fmt.Errorf("parse key ACL: %w", err)
	}
	dacl, _, err := sd.DACL()
	if err != nil {
		return fmt.Errorf("read key DACL: %w", err)
	}
	if err := windows.SetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION, nil, nil, dacl, nil); err != nil {
		return fmt.Errorf("apply key ACL: %w", err)
	}
	return nil
}

// LoadOrCreateClientKey returns the per-install shared secret used for the
// challenge-response handshake. The file is readable only by allowed SIDs.
func LoadOrCreateClientKey(dataDir string, sids []string) ([]byte, error) {
	if len(sids) == 0 {
		return nil, apperror.New(apperror.ConfigurationError, "no allowed client SIDs")
	}
	path := filepath.Join(dataDir, "auth.key")
	if body, err := os.ReadFile(path); err == nil {
		key, err := hex.DecodeString(strings.TrimSpace(string(body)))
		if err != nil || len(key) != 32 {
			return nil, apperror.New(apperror.ConfigurationError, "stored IPC key is invalid")
		}
		// When running elevated (the SYSTEM service), re-assert the ACL so a
		// key created earlier by a user-session process is shared correctly.
		// A non-elevated process cannot change a SYSTEM-owned DACL and does
		// not need to: it can already read the key.
		if windows.GetCurrentProcessToken().IsElevated() {
			if err := applyFileACL(path, keySDDL(sids)); err != nil {
				return nil, err
			}
		}
		return key, nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}

	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, []byte(hex.EncodeToString(key)), 0o600); err != nil {
		return nil, fmt.Errorf("write IPC key: %w", err)
	}
	if err := applyFileACL(path, keySDDL(sids)); err != nil {
		_ = os.Remove(path)
		return nil, err
	}
	return key, nil
}
