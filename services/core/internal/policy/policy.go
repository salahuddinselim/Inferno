// Package policy implements INFERNO's deterministic allow/block decision
// pipeline: user rules (most specific suffix first), then schedules, then
// enabled categories from the blocklist index.
package policy

import (
	"context"
	"fmt"
	"net"
	"strings"
	"sync/atomic"
	"time"

	"github.com/sabrware/inferno/services/core/internal/dns"
	"github.com/sabrware/inferno/services/core/internal/filtering"
)

// RuleAction mirrors the domain_rules.action column.
type RuleAction string

const (
	// RuleBlock blocks a matching domain.
	RuleBlock RuleAction = "block"
	// RuleAllow exempts a matching domain from every later stage.
	RuleAllow RuleAction = "allow"
)

// Rule is one user-defined domain rule.
type Rule struct {
	Domain   string
	Action   RuleAction
	Category string
	Source   string
	Scope    string // "global" or "device"
	DeviceID string
	Enabled  bool
}

// Category is a filter category and whether it is enabled.
type Category struct {
	ID      string
	Name    string
	Enabled bool
}

// DomainMatcher is the blocklist index contract.
type DomainMatcher interface {
	Match(name string) (category string, ok bool)
}

// Snapshot is the complete policy input. Load compiles it and swaps it in
// atomically.
type Snapshot struct {
	Rules      []Rule
	Categories []Category
	Schedules  []Schedule
	// DeviceForIP maps a client address to a device id; nil disables
	// device-scoped rules.
	DeviceForIP func(net.IP) string
	// Now is injectable for tests; nil uses time.Now.
	Now func() time.Time
}

// Engine evaluates queries against the active snapshot.
type Engine struct {
	matcher DomainMatcher
	state   atomic.Pointer[state]
}

// New builds an engine backed by matcher (which may be nil).
func New(matcher DomainMatcher) *Engine {
	e := &Engine{matcher: matcher}
	e.state.Store(&state{
		rules:             make(map[string][]Rule),
		enabledCategories: make(map[string]bool),
		now:               time.Now,
	})
	return e
}

// Load compiles snapshot and makes it active. Invalid rules or schedules
// reject the whole snapshot so protection never silently half-applies.
func (e *Engine) Load(snapshot Snapshot) error {
	compiled, err := compile(snapshot)
	if err != nil {
		return err
	}
	e.state.Store(compiled)
	return nil
}

// Decide implements dns.Policy.
func (e *Engine) Decide(_ context.Context, q dns.QueryInfo) dns.Decision {
	st := e.state.Load()
	name := strings.ToLower(strings.TrimSuffix(q.Name, "."))
	deviceID := ""
	if st.deviceForIP != nil && q.ClientIP != nil {
		deviceID = st.deviceForIP(q.ClientIP)
	}

	for suffix := name; suffix != ""; {
		if rule, ok := bestRule(st.rules[suffix], deviceID); ok {
			return dns.Decision{Action: actionFor(rule.Action), Category: rule.Category, Source: rule.Source}
		}
		dot := strings.IndexByte(suffix, '.')
		if dot < 0 {
			break
		}
		suffix = suffix[dot+1:]
	}

	if e.matcher != nil {
		if category, ok := e.matcher.Match(name); ok {
			categoryKey := strings.ToLower(category)
			now := st.now()
			for _, schedule := range st.schedules {
				if schedule.appliesToDevice(deviceID) && schedule.active(now) && schedule.hasCategory(categoryKey) {
					return dns.Decision{Action: dns.ActionBlock, Category: category, Source: "schedule"}
				}
			}
			if st.enabledCategories[categoryKey] {
				return dns.Decision{Action: dns.ActionBlock, Category: category, Source: "blocklist"}
			}
		}
	}
	return dns.Decision{Action: dns.ActionAllow, Source: "default"}
}

type state struct {
	rules             map[string][]Rule
	enabledCategories map[string]bool
	schedules         []compiledSchedule
	deviceForIP       func(net.IP) string
	now               func() time.Time
}

func compile(snapshot Snapshot) (*state, error) {
	st := &state{
		rules:             make(map[string][]Rule),
		enabledCategories: make(map[string]bool),
		deviceForIP:       snapshot.DeviceForIP,
		now:               snapshot.Now,
	}
	if st.now == nil {
		st.now = time.Now
	}
	for _, category := range snapshot.Categories {
		if !category.Enabled {
			continue
		}
		// Both the id ("ads") and the display name ("Advertisements") are
		// accepted so blocklist source categories and schedules can use
		// whichever the operator stored.
		st.enabledCategories[strings.ToLower(category.Name)] = true
		if category.ID != "" {
			st.enabledCategories[strings.ToLower(category.ID)] = true
		}
	}
	for i, rule := range snapshot.Rules {
		domain, err := filtering.NormalizeDomain(rule.Domain)
		if err != nil {
			return nil, fmt.Errorf("policy: rule %d (%q): %w", i, rule.Domain, err)
		}
		rule.Domain = domain
		st.rules[domain] = append(st.rules[domain], rule)
	}
	for i, schedule := range snapshot.Schedules {
		compiled, err := compileSchedule(schedule)
		if err != nil {
			return nil, fmt.Errorf("policy: schedule %d (%q): %w", i, schedule.Name, err)
		}
		st.schedules = append(st.schedules, compiled)
	}
	return st, nil
}

// bestRule picks the strongest applicable rule. Device-scoped rules beat
// global ones, and an allow beats a block at the same scope.
func bestRule(rules []Rule, deviceID string) (Rule, bool) {
	var best Rule
	bestRank := -1
	for _, rule := range rules {
		if !rule.Enabled {
			continue
		}
		rank := 0
		if rule.Scope == "device" {
			if rule.DeviceID == "" || rule.DeviceID != deviceID {
				continue
			}
			rank = 2
		}
		if rule.Action == RuleAllow {
			rank++
		}
		if rank > bestRank {
			best = rule
			bestRank = rank
		}
	}
	return best, bestRank >= 0
}

func actionFor(action RuleAction) dns.Action {
	if action == RuleAllow {
		return dns.ActionAllow
	}
	return dns.ActionBlock
}
