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
)

const AllowedSIDsEnv = "INFERNO_ALLOWED_CLIENT_SIDS"

func currentUserSID() (string, error) {
	token := windows.GetCurrentProcessToken()
	user, err := token.GetTokenUser()
	if err != nil {
		return "", err
	}
	return user.User.Sid.String(), nil
}

func allowedClientSIDs() ([]string, error) {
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
