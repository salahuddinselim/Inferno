//go:build windows

package ipc

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
	"unsafe"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/health"
	"github.com/sabrware/inferno/services/core/internal/repository"
	"github.com/sabrware/inferno/services/core/internal/service"
	"golang.org/x/sys/windows"
)

func testServer(t *testing.T, dataDir string) (*Server, context.CancelFunc) {
	t.Helper()
	t.Setenv("INFERNO_PIPE_NAME", fmt.Sprintf(`\\.\pipe\inferno-test-%d`, time.Now().UnixNano()))
	db, err := database.Open(filepath.Join(dataDir, "ipc.db"))
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		t.Fatal(err)
	}
	registryHealth := health.New()
	registryHealth.Set("database", "ok", health.Healthy)
	registry := service.NewRegistry(service.Context{
		Repos: repository.New(db), DB: db,
		Health: registryHealth.Snapshot,
		Uptime: func() time.Duration { return time.Second },
	})
	server, err := NewServer(dataDir, registry, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	runCtx, cancel := context.WithCancel(context.Background())
	go func() { _ = server.Serve(runCtx) }()
	time.Sleep(150 * time.Millisecond)
	t.Cleanup(func() { cancel(); _ = server.Stop(); _ = db.Close() })
	return server, cancel
}

func openPipe(t *testing.T) windows.Handle {
	t.Helper()
	path, err := windows.UTF16PtrFromString(PipeName())
	if err != nil {
		t.Fatal(err)
	}
	for attempt := 0; attempt < 40; attempt++ {
		handle, err := windows.CreateFile(path, windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil, windows.OPEN_EXISTING, 0, 0)
		if err == nil {
			return handle
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("named pipe did not become available")
	return 0
}

func waitPipeClosed(t *testing.T) {
	t.Helper()
	path, err := windows.UTF16PtrFromString(PipeName())
	if err != nil {
		t.Fatal(err)
	}
	waitNamedPipe := syscall.NewLazyDLL("kernel32.dll").NewProc("WaitNamedPipeW")
	for attempt := 0; attempt < 60; attempt++ {
		result, _, _ := waitNamedPipe.Call(uintptr(unsafe.Pointer(path)), 50)
		if result == 0 {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("named pipe did not close after stop")
}

func authenticatedClient(t *testing.T, dataDir string) *os.File {
	t.Helper()
	file := os.NewFile(uintptr(openPipe(t)), "client")
	challengeFrame, err := ReadFrame(file)
	if err != nil {
		t.Fatal(err)
	}
	var challenge api.AuthChallenge
	if err := json.Unmarshal(challengeFrame, &challenge); err != nil || challenge.APIVersion != api.APIVersion {
		t.Fatalf("invalid challenge: %s (%v)", challengeFrame, err)
	}
	body, err := os.ReadFile(filepath.Join(dataDir, "auth.key"))
	if err != nil {
		t.Fatal(err)
	}
	key, err := hex.DecodeString(strings.TrimSpace(string(body)))
	if err != nil {
		t.Fatal(err)
	}
	mac, err := api.ComputeMAC(key, challenge.Nonce)
	if err != nil {
		t.Fatal(err)
	}
	response, _ := json.Marshal(api.AuthResponse{APIVersion: api.APIVersion, RequestID: "auth-1", MAC: mac})
	if err := WriteFrame(file, response); err != nil {
		t.Fatal(err)
	}
	return file
}

func sendRequest(t *testing.T, file *os.File, command, payload string) api.Response {
	t.Helper()
	request, _ := json.Marshal(api.Request{
		APIVersion: api.APIVersion, RequestID: "req-1", Command: command, Payload: json.RawMessage(payload),
	})
	if err := WriteFrame(file, request); err != nil {
		t.Fatal(err)
	}
	frame, err := ReadFrame(file)
	if err != nil {
		t.Fatal(err)
	}
	var response api.Response
	if err := json.Unmarshal(frame, &response); err != nil {
		t.Fatal(err)
	}
	return response
}

func TestNamedPipeServerHandlesMultipleClientsAndRestart(t *testing.T) {
	dataDir := t.TempDir()
	server, cancel := testServer(t, dataDir)
	_ = server

	clientOne := authenticatedClient(t, dataDir)
	defer clientOne.Close()
	clientTwo := authenticatedClient(t, dataDir)
	defer clientTwo.Close()

	status := sendRequest(t, clientOne, api.GetSystemStatus, `{}`)
	if !status.Success {
		t.Fatalf("client one request failed: %+v", status.Error)
	}
	var system api.SystemStatusData
	if err := json.Unmarshal(status.Data, &system); err != nil || system.Company != "SabrWare" {
		t.Fatalf("unexpected status: %s (%v)", status.Data, err)
	}

	dashboard := sendRequest(t, clientTwo, api.GetDashboardStats, `{}`)
	if !dashboard.Success {
		t.Fatalf("client two request failed: %+v", dashboard.Error)
	}

	invalid := sendRequest(t, clientOne, api.UpdateSettings, `{"settings":{"system":{"x":1}}}`)
	if invalid.Success || invalid.Error == nil || invalid.Error.Code != "invalid_request" {
		t.Fatalf("invalid settings accepted over IPC: %+v", invalid)
	}

	cancel()
	_ = server.Stop()

	dataDir2 := t.TempDir()
	restarted, _ := testServer(t, dataDir2)
	_ = restarted
	clientThree := authenticatedClient(t, dataDir2)
	defer clientThree.Close()
	afterRestart := sendRequest(t, clientThree, api.GetSystemStatus, `{}`)
	if !afterRestart.Success {
		t.Fatalf("request after restart failed: %+v", afterRestart.Error)
	}
}

func TestNamedPipeRejectsBadAuthentication(t *testing.T) {
	dataDir := t.TempDir()
	_, _ = testServer(t, dataDir)
	file := os.NewFile(uintptr(openPipe(t)), "bad-client")
	defer file.Close()
	challengeFrame, err := ReadFrame(file)
	if err != nil {
		t.Fatal(err)
	}
	var challenge api.AuthChallenge
	if err := json.Unmarshal(challengeFrame, &challenge); err != nil {
		t.Fatal(err)
	}
	bad, _ := json.Marshal(api.AuthResponse{APIVersion: api.APIVersion, RequestID: "bad-1", MAC: strings.Repeat("0", 64)})
	if err := WriteFrame(file, bad); err != nil {
		t.Fatal(err)
	}
	frame, err := ReadFrame(file)
	if err != nil {
		t.Fatal(err)
	}
	var response api.Response
	if err := json.Unmarshal(frame, &response); err != nil {
		t.Fatal(err)
	}
	if response.Success || response.Error == nil || response.Error.Code != "unauthorized" {
		t.Fatalf("bad authentication was accepted: %+v", response)
	}
}
