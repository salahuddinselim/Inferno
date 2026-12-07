package ipc

import (
	"context"
	"encoding/json"
	"time"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/apperror"
)

const (
	ReadTimeout = 5 * time.Second
	MaxFrameSize = api.MaxFrameSize
)

// Event is a server-push notification for the future event subscription pipe.
type Event struct {
	Name      string          `json:"name"`
	Timestamp string          `json:"timestamp"`
	Payload   json.RawMessage `json:"payload,omitempty"`
}

// Adapter is the transport-independent boundary used by the Core Service.
type Adapter interface {
	Call(ctx context.Context, request api.Request) (api.Response, error)
	Subscribe(ctx context.Context) (<-chan Event, error)
}

// DevAdapter is deliberately non-production. It validates requests but never
// claims that a named-pipe connection or filtering service is active.
// The real transport arrives in Milestone 2.
type DevAdapter struct{}

func NewDevAdapter() *DevAdapter { return &DevAdapter{} }

func (a *DevAdapter) Call(_ context.Context, request api.Request) (api.Response, error) {
	if err := api.ValidateEnvelope(request); err != nil {
		return api.FailureFromError(request.RequestID, err), nil
	}
	return api.Failure(request.RequestID, apperror.NotImplemented,
		"named-pipe transport is not implemented in Milestone 1"), nil
}

func (a *DevAdapter) Subscribe(_ context.Context) (<-chan Event, error) {
	return nil, apperror.New(apperror.NotImplemented,
		"event subscription requires the Milestone 2 named-pipe transport")
}
