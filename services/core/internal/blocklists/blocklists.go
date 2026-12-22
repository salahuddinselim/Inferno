// Package blocklists fetches, validates and installs blocklist sources.
// Updates build a complete new index off to the side and swap it in
// atomically; the previous index is retained for one-step rollback.
package blocklists

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/sabrware/inferno/services/core/internal/filtering"
)

// Source describes one blocklist feed.
type Source struct {
	ID       string
	Name     string
	URL      string
	Category string
}

// Fetcher downloads a source body.
type Fetcher interface {
	Fetch(ctx context.Context, url string) ([]byte, error)
}

// HTTPFetcher downloads sources over HTTP(S) with a byte cap.
type HTTPFetcher struct {
	Client   *http.Client
	MaxBytes int64
}

// Fetch implements Fetcher.
func (f HTTPFetcher) Fetch(ctx context.Context, url string) ([]byte, error) {
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return nil, fmt.Errorf("blocklists: %s returned %s", url, resp.Status)
	}
	maxBytes := f.MaxBytes
	if maxBytes <= 0 {
		maxBytes = DefaultLimits().MaxBytes
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(body)) > maxBytes {
		return nil, fmt.Errorf("blocklists: %s exceeds %d bytes", url, maxBytes)
	}
	return body, nil
}

// Limits bounds what a source may contain so a malicious or broken feed
// cannot exhaust memory.
type Limits struct {
	MaxBytes   int64
	MaxLines   int
	MaxInvalid int
}

// DefaultLimits returns conservative production limits.
func DefaultLimits() Limits {
	return Limits{MaxBytes: 16 << 20, MaxLines: 500_000, MaxInvalid: 100}
}

// ParseDomains extracts domains from hosts-file or plain-domain formats.
// Every returned domain maps to category. Lines that are neither format are
// counted as invalid and rejected past limits.MaxInvalid.
func ParseDomains(data []byte, category string, limits Limits) (map[string]string, error) {
	if limits.MaxLines <= 0 {
		limits.MaxLines = DefaultLimits().MaxLines
	}
	if limits.MaxInvalid <= 0 {
		limits.MaxInvalid = DefaultLimits().MaxInvalid
	}
	domains := make(map[string]string)
	scanner := bufio.NewScanner(bytes.NewReader(data))
	scanner.Buffer(make([]byte, 0, 64*1024), 1<<20)

	lines, invalid := 0, 0
	for scanner.Scan() {
		lines++
		if lines > limits.MaxLines {
			return nil, fmt.Errorf("blocklists: source exceeds %d lines", limits.MaxLines)
		}
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, "!") || strings.HasPrefix(line, "//") {
			continue
		}
		if idx := strings.IndexAny(line, "#!"); idx >= 0 {
			line = strings.TrimSpace(line[:idx])
		}
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		candidate := fields[0]
		// Hosts format: "<ip> <domain> [<domain>...]".
		if net.ParseIP(candidate) != nil && len(fields) >= 2 {
			candidate = fields[1]
		}
		candidate = strings.TrimPrefix(candidate, "*.")

		domain, err := filtering.NormalizeDomain(candidate)
		if err != nil || net.ParseIP(domain) != nil || !strings.Contains(domain, ".") || isLocalhostName(domain) {
			invalid++
			if invalid > limits.MaxInvalid {
				return nil, fmt.Errorf("blocklists: source has more than %d invalid entries", limits.MaxInvalid)
			}
			continue
		}
		if _, exists := domains[domain]; !exists {
			domains[domain] = category
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("blocklists: read source: %w", err)
	}
	return domains, nil
}

func isLocalhostName(domain string) bool {
	switch domain {
	case "localhost", "localhost.localdomain", "broadcasthost", "local", "localdomain":
		return true
	}
	return strings.HasSuffix(domain, ".localhost") || strings.HasSuffix(domain, ".localdomain")
}

// SourceResult reports the outcome for one source in an update.
type SourceResult struct {
	Name     string
	Category string
	Checksum string
	Domains  int
}

// Result summarizes a completed update.
type Result struct {
	Domains int
	Sources []SourceResult
}

// Manager installs parsed blocklists into a filtering.Matcher and keeps the
// previous index for rollback.
type Manager struct {
	fetch   Fetcher
	limits  Limits
	matcher *filtering.Matcher

	mu       sync.Mutex
	previous *filtering.Index
}

// NewManager wires a manager. fetch and matcher must be non-nil.
func NewManager(fetch Fetcher, limits Limits, matcher *filtering.Matcher) *Manager {
	return &Manager{fetch: fetch, limits: limits, matcher: matcher}
}

// Update fetches and validates every source, builds one merged index and
// swaps it in. Any source failure aborts the whole update, leaving the active
// index untouched.
func (m *Manager) Update(ctx context.Context, sources []Source) (Result, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	merged := make(map[string]string)
	result := Result{}
	for _, source := range sources {
		body, err := m.fetch.Fetch(ctx, source.URL)
		if err != nil {
			return Result{}, fmt.Errorf("blocklists: fetch %s: %w", source.Name, err)
		}
		if m.limits.MaxBytes > 0 && int64(len(body)) > m.limits.MaxBytes {
			return Result{}, fmt.Errorf("blocklists: %s exceeds %d bytes", source.Name, m.limits.MaxBytes)
		}
		parsed, err := ParseDomains(body, source.Category, m.limits)
		if err != nil {
			return Result{}, fmt.Errorf("blocklists: parse %s: %w", source.Name, err)
		}
		for domain, category := range parsed {
			if _, exists := merged[domain]; !exists {
				merged[domain] = category
			}
		}
		sum := sha256.Sum256(body)
		result.Sources = append(result.Sources, SourceResult{
			Name:     source.Name,
			Category: source.Category,
			Checksum: hex.EncodeToString(sum[:]),
			Domains:  len(parsed),
		})
	}
	result.Domains = len(merged)
	m.previous = m.matcher.Swap(filtering.NewIndex(merged))
	return result, nil
}

// Rollback restores the index replaced by the last successful Update.
func (m *Manager) Rollback() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.previous == nil {
		return false
	}
	m.previous = m.matcher.Swap(m.previous)
	return true
}
