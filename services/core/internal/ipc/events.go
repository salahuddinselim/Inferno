package ipc

import (
	"sync"
	"time"
)

const (
	EventServiceStatus    = "ServiceStatusChanged"
	EventProtectionStatus = "ProtectionStatusChanged"
	EventNetworkChanged   = "NetworkChanged"
	EventDeviceDiscovered = "DeviceDiscovered"
	EventBlockedDNS       = "BlockedDNSRequest"
	EventBlocklistUpdated = "BlocklistUpdateCompleted"
	EventSecurityWarning  = "SecurityWarning"
)

type QueuedEvent struct {
	Name      string    `json:"name"`
	Timestamp time.Time `json:"timestamp"`
	Priority  int       `json:"priority"`
	Payload   []byte    `json:"payload,omitempty"`
}

// EventQueue is a bounded, priority-ordered queue. Publish never blocks;
// low-priority events are dropped first when the queue is full.
type EventQueue struct {
	mu       sync.Mutex
	capacity int
	items    []QueuedEvent
	dropped  int
}

func NewEventQueue(capacity int) *EventQueue {
	if capacity < 1 {
		capacity = 64
	}
	return &EventQueue{capacity: capacity}
}

func (q *EventQueue) Publish(event QueuedEvent) bool {
	q.mu.Lock()
	defer q.mu.Unlock()
	if len(q.items) >= q.capacity {
		lowest := 0
		for i := range q.items {
			if q.items[i].Priority < q.items[lowest].Priority {
				lowest = i
			}
		}
		if event.Priority <= q.items[lowest].Priority {
			q.dropped++
			return false
		}
		copy(q.items[lowest:], q.items[lowest+1:])
		q.items = q.items[:len(q.items)-1]
		q.dropped++
	}
	if event.Timestamp.IsZero() {
		event.Timestamp = time.Now().UTC()
	}
	index := len(q.items)
	for i, item := range q.items {
		if item.Priority < event.Priority {
			index = i
			break
		}
	}
	q.items = append(q.items, QueuedEvent{})
	copy(q.items[index+1:], q.items[index:])
	q.items[index] = event
	return true
}

func (q *EventQueue) Next() (QueuedEvent, bool) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if len(q.items) == 0 {
		return QueuedEvent{}, false
	}
	event := q.items[0]
	q.items = q.items[1:]
	return event, true
}

func (q *EventQueue) Dropped() int {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.dropped
}

func (q *EventQueue) Len() int {
	q.mu.Lock()
	defer q.mu.Unlock()
	return len(q.items)
}
