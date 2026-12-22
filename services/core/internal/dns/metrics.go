package dns

import "sync/atomic"

// Metrics is a point-in-time snapshot of resolver counters.
type Metrics struct {
	Queries        uint64
	Allowed        uint64
	Blocked        uint64
	CacheHits      uint64
	CacheMisses    uint64
	UpstreamErrors uint64
	Malformed      uint64
}

// counters holds the live atomic counters behind Metrics.
type counters struct {
	queries        atomic.Uint64
	allowed        atomic.Uint64
	blocked        atomic.Uint64
	cacheHits      atomic.Uint64
	cacheMisses    atomic.Uint64
	upstreamErrors atomic.Uint64
	malformed      atomic.Uint64
}

func (c *counters) snapshot() Metrics {
	return Metrics{
		Queries:        c.queries.Load(),
		Allowed:        c.allowed.Load(),
		Blocked:        c.blocked.Load(),
		CacheHits:      c.cacheHits.Load(),
		CacheMisses:    c.cacheMisses.Load(),
		UpstreamErrors: c.upstreamErrors.Load(),
		Malformed:      c.malformed.Load(),
	}
}
