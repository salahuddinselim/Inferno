package protection

import (
	"context"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/dns"
)

const eventBatchSize = 128

// EventSink persists DNS decisions asynchronously so the resolver never
// waits on SQLite. The queue is bounded; overflow is counted, not blocked.
type EventSink struct {
	db      *database.DB
	log     *slog.Logger
	ch      chan dns.Event
	cancel  context.CancelFunc
	wg      sync.WaitGroup
	dropped atomic.Uint64
}

// NewEventSink builds a sink buffering up to 2048 events.
func NewEventSink(db *database.DB, logger *slog.Logger) *EventSink {
	return &EventSink{db: db, log: logger, ch: make(chan dns.Event, 2048)}
}

// Record implements dns.Sink.
func (s *EventSink) Record(event dns.Event) {
	select {
	case s.ch <- event:
	default:
		s.dropped.Add(1)
	}
}

// Dropped reports how many events were discarded because the queue was full.
func (s *EventSink) Dropped() uint64 { return s.dropped.Load() }

// Start launches the batching writer.
func (s *EventSink) Start(parent context.Context) {
	ctx, cancel := context.WithCancel(parent)
	s.cancel = cancel
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		batch := make([]dns.Event, 0, eventBatchSize)
		ticker := time.NewTicker(500 * time.Millisecond)
		defer ticker.Stop()
		flush := func() {
			if len(batch) == 0 {
				return
			}
			insertCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			err := s.insert(insertCtx, batch)
			cancel()
			if err != nil {
				s.log.Warn("could not persist DNS events", "error", err, "count", len(batch))
			}
			batch = batch[:0]
		}
		for {
			select {
			case <-ctx.Done():
				for {
					select {
					case event := <-s.ch:
						batch = append(batch, event)
						if len(batch) >= eventBatchSize {
							flush()
						}
					default:
						flush()
						return
					}
				}
			case event := <-s.ch:
				batch = append(batch, event)
				if len(batch) >= eventBatchSize {
					flush()
				}
			case <-ticker.C:
				flush()
			}
		}
	}()
}

// Stop cancels the writer and waits for the final flush.
func (s *EventSink) Stop() {
	if s.cancel != nil {
		s.cancel()
	}
	s.wg.Wait()
}

func (s *EventSink) insert(ctx context.Context, events []dns.Event) error {
	tx, err := s.db.Raw().BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	stmt, err := tx.PrepareContext(ctx, `INSERT INTO dns_events(timestamp, domain, client_ip, decision, category, source, response_code, query_type) VALUES(?,?,?,?,?,?,?,?)`)
	if err != nil {
		return err
	}
	defer func() { _ = stmt.Close() }()
	for _, event := range events {
		var client any
		if event.ClientIP != "" {
			client = event.ClientIP
		}
		if _, err := stmt.ExecContext(ctx,
			event.Timestamp.Format(time.RFC3339), event.Domain, client, event.Decision,
			event.Category, event.Source, event.ResponseCode, event.QueryType); err != nil {
			return err
		}
	}
	return tx.Commit()
}
