package ipc

import "testing"

func TestEventQueuePriorityAndBackpressure(t *testing.T) {
	queue := NewEventQueue(2)
	if !queue.Publish(QueuedEvent{Name: EventBlockedDNS, Priority: 1}) {
		t.Fatal("low priority event rejected")
	}
	if !queue.Publish(QueuedEvent{Name: EventServiceStatus, Priority: 10}) {
		t.Fatal("high priority event rejected")
	}
	first, ok := queue.Next()
	if !ok || first.Name != EventServiceStatus {
		t.Fatalf("priority order wrong: %+v", first)
	}
	if !queue.Publish(QueuedEvent{Name: EventDeviceDiscovered, Priority: 0}) {
		t.Fatal("space should be available")
	}
	if queue.Dropped() != 0 {
		t.Fatalf("unexpected drops: %d", queue.Dropped())
	}
	if !queue.Publish(QueuedEvent{Name: EventSecurityWarning, Priority: 9}) {
		t.Fatal("high priority event should evict low priority")
	}
	if queue.Dropped() != 1 {
		t.Fatalf("expected one drop, got %d", queue.Dropped())
	}
	if queue.Len() != 2 {
		t.Fatalf("queue should stay bounded, len=%d", queue.Len())
	}
}
