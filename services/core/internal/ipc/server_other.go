//go:build !windows

package ipc

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/service"
)

// SocketName is the transport file used instead of a named pipe on
// non-Windows platforms. It mirrors the Windows protocol exactly: the same
// framing, the same HMAC challenge-response over the shared auth.key, and the
// same request/response envelope.
const SocketName = "inferno-core.sock"

// SocketPath returns the Unix domain socket path inside the data directory.
func SocketPath(dataDir string) string {
	return filepath.Join(dataDir, SocketName)
}

// Server serves the IPC contract over a Unix domain socket on macOS and Linux.
type Server struct {
	key      []byte
	path     string
	registry *service.Registry
	log      *slog.Logger

	mu       sync.Mutex
	closing  bool
	listener net.Listener
}

func NewServer(dataDir string, registry *service.Registry, log *slog.Logger) (*Server, error) {
	key, err := LoadOrCreateClientKey(dataDir)
	if err != nil {
		return nil, err
	}
	return &Server{
		key:      key,
		path:     SocketPath(dataDir),
		registry: registry,
		log:      log,
	}, nil
}

func (s *Server) Serve(ctx context.Context) error {
	// Remove a stale socket left behind by a crashed instance, but never
	// clobber an unrelated file at the same path.
	if info, err := os.Stat(s.path); err == nil {
		if info.Mode()&os.ModeSocket == 0 {
			return fmt.Errorf("refusing to bind: %s exists and is not a socket", s.path)
		}
		_ = os.Remove(s.path)
	}
	listener, err := net.Listen("unix", s.path)
	if err != nil {
		return fmt.Errorf("listen on unix socket: %w", err)
	}
	s.mu.Lock()
	s.listener = listener
	s.mu.Unlock()
	s.log.Info("unix socket server listening", "path", s.path)

	defer func() {
		_ = listener.Close()
		_ = os.Remove(s.path)
	}()

	for {
		if ctx.Err() != nil || s.isClosing() {
			return nil
		}
		conn, err := listener.Accept()
		if err != nil {
			if ctx.Err() != nil || s.isClosing() {
				return nil
			}
			return fmt.Errorf("accept unix client: %w", err)
		}
		go s.handleClient(ctx, conn)
	}
}

// Stop marks the server as closing and closes the listener so Accept unblocks.
func (s *Server) Stop() error {
	s.mu.Lock()
	s.closing = true
	listener := s.listener
	s.mu.Unlock()
	if listener != nil {
		_ = listener.Close()
	}
	return nil
}

func (s *Server) isClosing() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closing
}

func (s *Server) handleClient(ctx context.Context, conn net.Conn) {
	defer func() { _ = conn.Close() }()

	nonceBytes := make([]byte, 32)
	if _, err := rand.Read(nonceBytes); err != nil {
		s.log.Error("ipc nonce generation failed", "error", err)
		return
	}
	nonce := hex.EncodeToString(nonceBytes)
	challenge, err := json.Marshal(api.AuthChallenge{APIVersion: api.APIVersion, Nonce: nonce})
	if err != nil || WriteFrame(conn, challenge) != nil {
		s.log.Error("ipc challenge send failed")
		return
	}

	authFrame, err := s.readFrameTimeout(conn)
	if err != nil {
		s.log.Warn("ipc authentication timeout")
		return
	}
	var auth api.AuthResponse
	if err := json.Unmarshal(authFrame, &auth); err != nil || auth.APIVersion != api.APIVersion {
		s.log.Warn("ipc authentication rejected")
		return
	}
	if err := api.VerifyMAC(s.key, nonce, auth.MAC); err != nil {
		s.log.Warn("ipc authentication rejected")
		s.writeResponse(conn, api.Failure(auth.RequestID, "unauthorized", "authentication failed"))
		return
	}

	for {
		if ctx.Err() != nil || s.isClosing() {
			return
		}
		payload, err := s.readFrameTimeout(conn)
		if err != nil {
			return
		}
		var request api.Request
		if err := json.Unmarshal(payload, &request); err != nil {
			s.writeResponse(conn, api.Failure("", "invalid_request", "malformed request"))
			continue
		}
		s.log.Debug("ipc request received", "id", request.RequestID, "command", request.Command)
		response, err := s.registry.Dispatch(ctx, request)
		if err != nil {
			s.writeResponse(conn, api.FailureFromError(request.RequestID, err))
			continue
		}
		s.log.Debug("ipc response sent", "id", response.RequestID, "success", response.Success)
		s.writeResponse(conn, response)
	}
}

func (s *Server) readFrameTimeout(conn net.Conn) ([]byte, error) {
	if err := conn.SetReadDeadline(time.Now().Add(ReadTimeout)); err != nil {
		return nil, err
	}
	payload, err := ReadFrame(conn)
	_ = conn.SetReadDeadline(time.Time{})
	if err != nil {
		return nil, err
	}
	return payload, nil
}

func (s *Server) writeResponse(conn net.Conn, response api.Response) {
	body, err := json.Marshal(response)
	if err != nil || WriteFrame(conn, body) != nil {
		s.log.Warn("ipc response write failed")
	}
}
