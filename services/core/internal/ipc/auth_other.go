//go:build !windows

package ipc

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"

	"github.com/sabrware/inferno/services/core/internal/apperror"
)

// LoadOrCreateClientKey returns the per-install shared secret used for the
// challenge-response handshake. On non-Windows platforms the socket and key
// file live inside the user-owned data directory with 0600 permissions; there
// is no SDDL equivalent, so the HMAC handshake is the authentication boundary.
func LoadOrCreateClientKey(dataDir string) ([]byte, error) {
	path := filepath.Join(dataDir, "auth.key")
	if body, err := os.ReadFile(path); err == nil {
		key, err := hex.DecodeString(strings.TrimSpace(string(body)))
		if err != nil || len(key) != 32 {
			return nil, apperror.New(apperror.ConfigurationError, "stored IPC key is invalid")
		}
		return key, nil
	} else if !os.IsNotExist(err) {
		return nil, err
	}

	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, []byte(hex.EncodeToString(key)), 0o600); err != nil {
		return nil, err
	}
	return key, nil
}
