// Package dns implements INFERNO's local DNS filtering engine: UDP and TCP
// listeners, domain normalization, policy decisions, upstream forwarding,
// TTL-aware caching and metrics.
//
// The engine is intentionally transport-only with respect to filtering: the
// Policy interface decides allow/block, so the category engine in
// internal/filtering can be plugged in without touching resolver code.
package dns

import (
	"context"
	"net"
	"strings"
	"time"

	mdns "github.com/miekg/dns"
)

// Action is the policy verdict for a DNS question.
type Action string

const (
	ActionAllow  Action = "allowed"
	ActionBlock  Action = "blocked"
	ActionRefuse Action = "refused"
)

// Decision is a policy verdict plus the provenance that produced it.
type Decision struct {
	Action   Action
	Category string
	Source   string
}

// QueryInfo is the normalized question handed to the policy engine.
type QueryInfo struct {
	Name     string // fully qualified, lowercase, trailing dot
	Type     uint16
	Class    uint16
	ClientIP net.IP
}

// Policy decides whether a query is allowed or blocked.
type Policy interface {
	Decide(ctx context.Context, query QueryInfo) Decision
}

// AllowAll is the pass-through policy used until the filtering engine lands.
type AllowAll struct{}

// Decide always allows the query.
func (AllowAll) Decide(context.Context, QueryInfo) Decision {
	return Decision{Action: ActionAllow, Source: "default"}
}

// Event is one DNS decision, shaped for the activity log and metrics.
type Event struct {
	Timestamp    time.Time
	Domain       string
	ClientIP     string
	Decision     string
	Category     string
	Source       string
	ResponseCode string
	QueryType    string
}

// Sink receives DNS events. Implementations must not block the resolver;
// the database-backed sink buffers and batches writes.
type Sink interface {
	Record(Event)
}

// NopSink discards events.
type NopSink struct{}

// Record implements Sink.
func (NopSink) Record(Event) {}

// NormalizeName canonicalizes a DNS name: trimmed, lowercased and fully
// qualified. It never returns an empty string.
func NormalizeName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return "."
	}
	return strings.ToLower(mdns.Fqdn(name))
}

// QueryTypeName returns the mnemonic for a DNS type, falling back to "TYPE<n>".
func QueryTypeName(qtype uint16) string {
	if name, ok := mdns.TypeToString[qtype]; ok {
		return name
	}
	return "TYPE" + itoa(uint16(qtype))
}

func itoa(v uint16) string {
	if v == 0 {
		return "0"
	}
	var buf [5]byte
	i := len(buf)
	for v > 0 {
		i--
		buf[i] = byte('0' + v%10)
		v /= 10
	}
	return string(buf[i:])
}

// Config tunes the resolver. Zero values select the documented defaults.
type Config struct {
	// ListenAddr is the UDP/TCP bind address, e.g. "127.0.0.1:53".
	ListenAddr string
	// Upstreams are resolver addresses tried in order, e.g. "1.1.1.1:53".
	Upstreams []string
	// Timeout bounds a single upstream exchange.
	Timeout time.Duration
	// CacheSize is the maximum number of cached responses.
	CacheSize int
	// CacheMinTTL and CacheMaxTTL clamp how long a response is cached.
	CacheMinTTL uint32
	CacheMaxTTL uint32
	// BlockTTL is the negative-cache TTL advertised for blocked answers.
	BlockTTL uint32
	// FailClosed blocks queries when no upstream can answer; the default
	// (fail-open) returns SERVFAIL instead.
	FailClosed bool
}

const (
	defaultListenAddr               = "127.0.0.1:53"
	defaultTimeout                  = 3 * time.Second
	defaultCacheSize                = 4096
	defaultCacheMinTTL       uint32 = 5
	defaultCacheMaxTTL       uint32 = 3600
	defaultBlockTTL          uint32 = 60
	defaultUpstreamPrimary          = "1.1.1.1:53"
	defaultUpstreamSecondary        = "9.9.9.9:53"
)

func (c Config) withDefaults() Config {
	if c.ListenAddr == "" {
		c.ListenAddr = defaultListenAddr
	}
	if len(c.Upstreams) == 0 {
		c.Upstreams = []string{defaultUpstreamPrimary, defaultUpstreamSecondary}
	}
	if c.Timeout <= 0 {
		c.Timeout = defaultTimeout
	}
	if c.CacheSize <= 0 {
		c.CacheSize = defaultCacheSize
	}
	if c.CacheMinTTL == 0 {
		c.CacheMinTTL = defaultCacheMinTTL
	}
	if c.CacheMaxTTL == 0 {
		c.CacheMaxTTL = defaultCacheMaxTTL
	}
	if c.CacheMaxTTL < c.CacheMinTTL {
		c.CacheMaxTTL = c.CacheMinTTL
	}
	if c.BlockTTL == 0 {
		c.BlockTTL = defaultBlockTTL
	}
	return c
}
