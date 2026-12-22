package policy

import (
	"context"
	"net"
	"sync"
	"testing"
	"time"

	"github.com/sabrware/inferno/services/core/internal/dns"
	"github.com/sabrware/inferno/services/core/internal/filtering"
)

func newEngine(t *testing.T, snapshot Snapshot, domains map[string]string) *Engine {
	t.Helper()
	matcher := filtering.NewMatcher()
	if domains != nil {
		matcher.Swap(filtering.NewIndex(domains))
	}
	engine := New(matcher)
	if err := engine.Load(snapshot); err != nil {
		t.Fatalf("Load: %v", err)
	}
	return engine
}

func decide(engine *Engine, name string) dns.Decision {
	return decideFor(engine, name, nil)
}

func decideFor(engine *Engine, name string, ip net.IP) dns.Decision {
	return engine.Decide(context.Background(), dns.QueryInfo{Name: name + ".", ClientIP: ip})
}

func TestRulePrecedence(t *testing.T) {
	snapshot := Snapshot{
		Rules: []Rule{
			{Domain: "example.com", Action: RuleAllow, Enabled: true, Source: "user"},
			{Domain: "ads.example.com", Action: RuleBlock, Enabled: true, Source: "user"},
			{Domain: "same.test", Action: RuleAllow, Enabled: true, Source: "user"},
			{Domain: "same.test", Action: RuleBlock, Enabled: true, Source: "user"},
			{Domain: "device.test", Action: RuleAllow, Enabled: true, Source: "user"},
			{Domain: "device.test", Action: RuleBlock, Scope: "device", DeviceID: "dev1", Enabled: true, Source: "user"},
			{Domain: "disabled-rule.test", Action: RuleBlock, Enabled: false, Source: "user"},
		},
		Categories: []Category{{Name: "ads", Enabled: true}},
		DeviceForIP: func(ip net.IP) string {
			if ip.String() == "10.0.0.5" {
				return "dev1"
			}
			return ""
		},
	}
	engine := newEngine(t, snapshot, map[string]string{
		"cat.test":           "Ads",
		"disabled-cat.test":  "malware",
		"under-example.test": "ads",
	})

	cases := []struct {
		name string
		ip   net.IP
		want dns.Action
		why  string
	}{
		{name: "sub.example.com", want: dns.ActionAllow, why: "parent allow applies"},
		{name: "ads.example.com", want: dns.ActionBlock, why: "more specific block wins"},
		{name: "same.test", want: dns.ActionAllow, why: "allow beats block at the same scope"},
		{name: "device.test", ip: net.ParseIP("10.0.0.5"), want: dns.ActionBlock, why: "device rule beats global rule"},
		{name: "device.test", ip: net.ParseIP("10.0.0.6"), want: dns.ActionAllow, why: "device rule does not apply to other devices"},
		{name: "cat.test", want: dns.ActionBlock, why: "enabled category blocks"},
		{name: "disabled-cat.test", want: dns.ActionAllow, why: "disabled category does not block"},
		{name: "unknown.test", want: dns.ActionAllow, why: "default allow"},
		{name: "disabled-rule.test", want: dns.ActionAllow, why: "disabled rule is ignored"},
	}
	for _, tc := range cases {
		got := decideFor(engine, tc.name, tc.ip)
		if got.Action != tc.want {
			t.Errorf("%s: action = %s, want %s (%s)", tc.name, got.Action, tc.want, tc.why)
		}
	}
}

func TestScheduleBlocksCategories(t *testing.T) {
	now := time.Date(2026, 12, 8, 23, 30, 0, 0, time.Local) // Tuesday night
	snapshot := Snapshot{
		Categories: []Category{{Name: "ads", Enabled: false}},
		Schedules: []Schedule{{
			Name: "night", Days: []time.Weekday{time.Tuesday},
			Start: "22:00", End: "06:00", Categories: []string{"ads"}, Enabled: true,
		}},
		Now: func() time.Time { return now },
	}
	engine := newEngine(t, snapshot, map[string]string{"cat.test": "ads"})

	if got := decide(engine, "cat.test"); got.Action != dns.ActionBlock || got.Source != "schedule" {
		t.Fatalf("23:30 Tuesday = %s (%s), want scheduled block", got.Action, got.Source)
	}
	now = now.Add(8 * time.Hour) // 07:30 Wednesday
	if got := decide(engine, "cat.test"); got.Action != dns.ActionAllow {
		t.Fatalf("07:30 Wednesday = %s, want allow", got.Action)
	}
	now = time.Date(2026, 12, 9, 1, 0, 0, 0, time.Local) // Wednesday 01:00, window from Tuesday
	if got := decide(engine, "cat.test"); got.Action != dns.ActionBlock {
		t.Fatalf("01:00 Wednesday = %s, want overnight block from Tuesday", got.Action)
	}
	now = time.Date(2026, 12, 7, 23, 30, 0, 0, time.Local) // Monday 23:30
	if got := decide(engine, "cat.test"); got.Action != dns.ActionAllow {
		t.Fatalf("23:30 Monday = %s, want allow (wrong day)", got.Action)
	}
}

func TestUserAllowOverridesSchedule(t *testing.T) {
	now := time.Date(2026, 12, 8, 23, 30, 0, 0, time.Local)
	snapshot := Snapshot{
		Rules:      []Rule{{Domain: "cat.test", Action: RuleAllow, Enabled: true, Source: "user"}},
		Categories: []Category{{Name: "ads", Enabled: true}},
		Schedules:  []Schedule{{Name: "night", Days: []time.Weekday{time.Tuesday}, Start: "22:00", End: "06:00", Categories: []string{"ads"}, Enabled: true}},
		Now:        func() time.Time { return now },
	}
	engine := newEngine(t, snapshot, map[string]string{"cat.test": "ads"})
	if got := decide(engine, "cat.test"); got.Action != dns.ActionAllow {
		t.Fatalf("action = %s, want allow override", got.Action)
	}
}

func TestLoadRejectsInvalidInput(t *testing.T) {
	engine := New(nil)
	if err := engine.Load(Snapshot{Rules: []Rule{{Domain: "bad domain", Enabled: true}}}); err == nil {
		t.Fatal("expected invalid rule domain error")
	}
	if err := engine.Load(Snapshot{Schedules: []Schedule{{Start: "25:00", End: "06:00"}}}); err == nil {
		t.Fatal("expected invalid schedule time error")
	}
	if err := engine.Load(Snapshot{Schedules: []Schedule{{Start: "10:00", End: "10:00"}}}); err == nil {
		t.Fatal("expected equal start/end error")
	}
	// A rejected snapshot must not replace the active one.
	if err := engine.Load(Snapshot{Rules: []Rule{{Domain: "ok.test", Action: RuleBlock, Enabled: true}}}); err != nil {
		t.Fatalf("valid snapshot rejected: %v", err)
	}
	if got := decide(engine, "ok.test"); got.Action != dns.ActionBlock {
		t.Fatalf("action = %s, want block", got.Action)
	}
}

func TestConcurrentReloadAndDecide(t *testing.T) {
	engine := New(nil)
	first := Snapshot{Rules: []Rule{{Domain: "a.test", Action: RuleBlock, Enabled: true}}}
	second := Snapshot{Rules: []Rule{{Domain: "b.test", Action: RuleBlock, Enabled: true}}}
	if err := engine.Load(first); err != nil {
		t.Fatalf("load: %v", err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 500; j++ {
				_ = decide(engine, "a.test")
				_ = decide(engine, "b.test")
			}
		}()
	}
	for i := 0; i < 100; i++ {
		snapshot := first
		if i%2 == 1 {
			snapshot = second
		}
		if err := engine.Load(snapshot); err != nil {
			t.Fatalf("reload %d: %v", i, err)
		}
	}
	wg.Wait()
}
