package health

import (
	"context"
	"sort"
	"sync"
	"time"
)

// Status is the shared status vocabulary used by diagnostics and the UI.
type Status string

const (
	Healthy   Status = "healthy"
	Warning   Status = "warning"
	Critical  Status = "critical"
	Unknown   Status = "unknown"
)

// Component records a single monitored subsystem.
type Component struct {
	Name      string    `json:"name"`
	Status    Status    `json:"status"`
	Detail    string    `json:"detail"`
	CheckedAt time.Time `json:"checkedAt"`
}

// Registry is a concurrency-safe health snapshot for all Core Service modules.
type Registry struct {
	mu         sync.RWMutex
	components map[string]Component
	startedAt  time.Time
}

func New() *Registry {
	return &Registry{
		components: make(map[string]Component),
		startedAt:  time.Now().UTC(),
	}
}

// Set updates one component. An empty status is normalized to Unknown.
func (r *Registry) Set(name, detail string, status Status) {
	if status == "" {
		status = Unknown
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.components[name] = Component{
		Name:      name,
		Status:    status,
		Detail:    detail,
		CheckedAt: time.Now().UTC(),
	}
}

// Snapshot returns components sorted by name.
func (r *Registry) Snapshot() []Component {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]Component, 0, len(r.components))
	for _, c := range r.components {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

// Overall returns the most severe status across components.
func (r *Registry) Overall() Status {
	snapshot := r.Snapshot()
	if len(snapshot) == 0 {
		return Unknown
	}
	result := Healthy
	for _, c := range snapshot {
		switch c.Status {
		case Critical:
			return Critical
		case Warning:
			result = Warning
		case Unknown:
			if result == Healthy {
				result = Unknown
			}
		}
	}
	return result
}

// Uptime reports how long the Core Service has been running.
func (r *Registry) Uptime() time.Duration {
	return time.Since(r.startedAt)
}

// Monitor periodically invokes probe for each registered component until ctx ends.
func (r *Registry) Monitor(ctx context.Context, interval time.Duration, probe func(context.Context)) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	probe(ctx)
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			probe(ctx)
		}
	}
}
