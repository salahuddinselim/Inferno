package ipc

import (
	"context"
	"testing"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/apperror"
)

func TestDevAdapterNeverClaimsConnection(t *testing.T) {
	adapter := NewDevAdapter()
	resp, err := adapter.Call(context.Background(), api.Request{
		APIVersion: api.APIVersion,
		RequestID:  "req-1",
		Command:    api.GetSystemStatus,
	})
	if err != nil {
		t.Fatal(err)
	}
	if resp.Success || resp.Error == nil || resp.Error.Code != apperror.NotImplemented {
		t.Fatalf("unexpected dev response: %+v", resp)
	}

	resp, err = adapter.Call(context.Background(), api.Request{
		APIVersion: api.APIVersion,
		RequestID:  "req-2",
		Command:    "NotACommand",
	})
	if err != nil {
		t.Fatal(err)
	}
	if resp.Error.Code != apperror.UnknownCommand {
		t.Fatalf("unknown command accepted: %+v", resp)
	}

	if _, err := adapter.Subscribe(context.Background()); apperror.Code(err) != apperror.NotImplemented {
		t.Fatalf("expected not_implemented subscription, got %v", err)
	}
}
