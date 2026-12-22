//go:build windows

package ipc

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"sync"
	"time"
	"unsafe"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/apperror"
	"github.com/sabrware/inferno/services/core/internal/service"
	"golang.org/x/sys/windows"
)

const PipePath = `\\.\pipe\inferno-core-v1`

func PipeName() string {
	if name := os.Getenv("INFERNO_PIPE_NAME"); name != "" {
		return name
	}
	return PipePath
}


type Server struct {
	key      []byte
	sddl     string
	sids     map[string]bool
	registry *service.Registry
	log      *slog.Logger

	mu      sync.Mutex
	closing bool
	current windows.Handle
}

func NewServer(dataDir string, registry *service.Registry, log *slog.Logger) (*Server, error) {
	sids, err := allowedClientSIDs(dataDir)
	if err != nil {
		return nil, err
	}
	key, err := LoadOrCreateClientKey(dataDir, sids)
	if err != nil {
		return nil, err
	}
	allowed := map[string]bool{"S-1-5-18": true}
	for _, sid := range sids {
		if len(sid) > 2 && sid[0] == 'S' && sid[1] == '-' {
			allowed[sid] = true
		}
	}
	return &Server{
		key:      key,
		sddl:     pipeSDDL(sids),
		sids:     allowed,
		registry: registry,
		log:      log,
	}, nil
}

func (s *Server) Serve(ctx context.Context) error {
	s.log.Info("named pipe server starting", "pipe", PipePath)
	for {
		if ctx.Err() != nil || s.isClosing() {
			return nil
		}
		handle, err := s.createPipe()
		if err != nil {
			return fmt.Errorf("create named pipe: %w", err)
		}
		if err := s.accept(ctx, handle); err != nil {
			_ = windows.CloseHandle(handle)
			if ctx.Err() != nil || s.isClosing() {
				return nil
			}
			return fmt.Errorf("accept named pipe client: %w", err)
		}
		s.setCurrent(0)
		go s.handleClient(ctx, handle)
	}
}

func (s *Server) Stop() error {
	s.mu.Lock()
	s.closing = true
	s.mu.Unlock()
	return nil
}

func (s *Server) isClosing() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closing
}

func (s *Server) setCurrent(handle windows.Handle) {
	s.mu.Lock()
	s.current = handle
	s.mu.Unlock()
}

func (s *Server) createPipe() (windows.Handle, error) {
	sd, err := windows.SecurityDescriptorFromString(s.sddl)
	if err != nil {
		return 0, err
	}
	attributes := &windows.SecurityAttributes{
		Length:             uint32(unsafe.Sizeof(windows.SecurityAttributes{})),
		SecurityDescriptor: sd,
	}
	path, err := windows.UTF16PtrFromString(PipeName())
	if err != nil {
		return 0, err
	}
	return windows.CreateNamedPipe(
		path,
		windows.PIPE_ACCESS_DUPLEX,
		windows.PIPE_TYPE_BYTE|windows.PIPE_READMODE_BYTE|windows.PIPE_WAIT,
		windows.PIPE_UNLIMITED_INSTANCES,
		4096,
		MaxFrameSize,
		0,
		attributes,
	)
}

func (s *Server) accept(ctx context.Context, handle windows.Handle) error {
	s.setCurrent(handle)
	done := make(chan error, 1)
	go func() { done <- windows.ConnectNamedPipe(handle, nil) }()
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case err := <-done:
			if err != nil {
				if ctx.Err() != nil || s.isClosing() {
					return context.Canceled
				}
				return err
			}
			return nil
		case <-ticker.C:
			if ctx.Err() != nil || s.isClosing() {
				return context.Canceled
			}
		}
	}
}

func (s *Server) handleClient(ctx context.Context, handle windows.Handle) {
	file := os.NewFile(uintptr(handle), "inferno-ipc")
	defer file.Close()

	if !s.authorizeClient(handle) {
		s.log.Warn("ipc client rejected", "reason", "unauthorized_identity")
		return
	}

	nonceBytes := make([]byte, 32)
	if _, err := rand.Read(nonceBytes); err != nil {
		s.log.Error("ipc nonce generation failed", "error", err)
		return
	}
	nonce := hex.EncodeToString(nonceBytes)
	challenge, err := json.Marshal(api.AuthChallenge{APIVersion: api.APIVersion, Nonce: nonce})
	if err != nil || WriteFrame(file, challenge) != nil {
		s.log.Error("ipc challenge send failed")
		return
	}

	authFrame, err := readFrameTimeout(file)
	if err != nil {
		s.log.Warn("ipc authentication timeout", "reason", apperror.Timeout)
		return
	}
	var auth api.AuthResponse
	if err := json.Unmarshal(authFrame, &auth); err != nil || auth.APIVersion != api.APIVersion {
		s.log.Warn("ipc authentication rejected", "reason", apperror.InvalidRequest)
		return
	}
	if err := api.VerifyMAC(s.key, nonce, auth.MAC); err != nil {
		s.log.Warn("ipc authentication rejected", "reason", apperror.Unauthorized)
		s.writeResponse(file, api.Failure(auth.RequestID, apperror.Unauthorized, "authentication failed"))
		return
	}

	for {
		if ctx.Err() != nil || s.isClosing() {
			return
		}
		payload, err := readFrameTimeout(file)
		if err != nil {
			return
		}
		var request api.Request
		if err := json.Unmarshal(payload, &request); err != nil {
			s.writeResponse(file, api.Failure("", apperror.InvalidRequest, "malformed request"))
			continue
		}
		s.log.Debug("ipc request received", "id", request.RequestID, "command", request.Command)
		response, err := s.registry.Dispatch(ctx, request)
		if err != nil {
			s.writeResponse(file, api.FailureFromError(request.RequestID, err))
			continue
		}
		s.log.Debug("ipc response sent", "id", response.RequestID, "success", response.Success)
		s.writeResponse(file, response)
	}
}

func (s *Server) authorizeClient(handle windows.Handle) bool {
	var pid uint32
	if err := windows.GetNamedPipeClientProcessId(handle, &pid); err != nil {
		return false
	}
	process, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(process)
	var token windows.Token
	if err := windows.OpenProcessToken(process, windows.TOKEN_QUERY, &token); err != nil {
		return false
	}
	defer token.Close()
	user, err := token.GetTokenUser()
	if err != nil {
		return false
	}
	return s.sids[user.User.Sid.String()]
}

func (s *Server) writeResponse(file *os.File, response api.Response) {
	body, err := json.Marshal(response)
	if err != nil || WriteFrame(file, body) != nil {
		s.log.Warn("ipc response write failed")
	}
}

func readFrameTimeout(file *os.File) ([]byte, error) {
	type result struct {
		payload []byte
		err     error
	}
	channel := make(chan result, 1)
	go func() {
		payload, err := ReadFrame(file)
		channel <- result{payload: payload, err: err}
	}()
	select {
	case value := <-channel:
		return value.payload, value.err
	case <-time.After(ReadTimeout):
		_ = windows.CancelIoEx(windows.Handle(file.Fd()), nil)
		return nil, apperror.New(apperror.Timeout, "ipc read timed out")
	}
}
