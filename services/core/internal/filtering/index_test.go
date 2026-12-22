package filtering

import (
	"strings"
	"sync"
	"testing"
)

func TestNormalizeDomain(t *testing.T) {
	cases := []struct {
		in      string
		want    string
		wantErr bool
	}{
		{in: "Example.COM.", want: "example.com"},
		{in: "  spaced.test  ", want: "spaced.test"},
		{in: "bücher.example", want: "xn--bcher-kva.example"},
		{in: "", wantErr: true},
		{in: "bad domain", wantErr: true},
		{in: "-bad.example", wantErr: true},
		{in: "a..b", wantErr: true},
		{in: strings.Repeat("a", 64) + ".example", wantErr: true},
	}
	for _, tc := range cases {
		got, err := NormalizeDomain(tc.in)
		if tc.wantErr {
			if err == nil {
				t.Errorf("NormalizeDomain(%q) = %q, want error", tc.in, got)
			}
			continue
		}
		if err != nil {
			t.Errorf("NormalizeDomain(%q): %v", tc.in, err)
			continue
		}
		if got != tc.want {
			t.Errorf("NormalizeDomain(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestIndexSuffixMatching(t *testing.T) {
	index := NewIndex(map[string]string{
		"example.com":     "ads",
		"sub.example.com": "malware",
	})
	cases := []struct {
		name     string
		category string
		found    bool
	}{
		{name: "example.com", category: "ads", found: true},
		{name: "ads.example.com", category: "ads", found: true},
		{name: "sub.example.com", category: "malware", found: true},
		{name: "deep.sub.example.com", category: "malware", found: true},
		{name: "notexample.com", found: false},
		{name: "example.com.evil.net", found: false},
	}
	for _, tc := range cases {
		category, found := index.Match(tc.name)
		if found != tc.found || category != tc.category {
			t.Errorf("Match(%q) = %q, %v; want %q, %v", tc.name, category, found, tc.category, tc.found)
		}
	}
}

func TestMatcherSwapAndRollback(t *testing.T) {
	matcher := NewMatcher()
	if _, ok := matcher.Match("blocked.test"); ok {
		t.Fatal("empty matcher must not match")
	}
	first := NewIndex(map[string]string{"blocked.test": "ads"})
	if previous := matcher.Swap(first); previous.Size() != 0 {
		t.Fatalf("previous size = %d, want 0", previous.Size())
	}
	if _, ok := matcher.Match("blocked.test"); !ok {
		t.Fatal("expected match after swap")
	}
	second := NewIndex(map[string]string{"other.test": "ads"})
	replaced := matcher.Swap(second)
	if _, ok := matcher.Match("blocked.test"); ok {
		t.Fatal("old index still visible")
	}
	matcher.Swap(replaced)
	if _, ok := matcher.Match("blocked.test"); !ok {
		t.Fatal("rollback did not restore the index")
	}
}

func TestMatcherConcurrentReadDuringSwap(t *testing.T) {
	matcher := NewMatcher()
	matcher.Swap(NewIndex(map[string]string{"a.test": "ads"}))
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 1000; j++ {
				_, _ = matcher.Match("sub.a.test")
			}
		}()
	}
	for i := 0; i < 100; i++ {
		matcher.Swap(NewIndex(map[string]string{"a.test": "ads"}))
	}
	wg.Wait()
}
