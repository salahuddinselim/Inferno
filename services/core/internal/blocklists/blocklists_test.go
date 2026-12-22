package blocklists

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/sabrware/inferno/services/core/internal/filtering"
)

func TestParseDomainsHostsAndPlain(t *testing.T) {
	data := []byte(`# comment
! adblock comment
0.0.0.0 ads.example.com
127.0.0.1 tracker.example.com # inline
plain.example.org
*.wild.example.net
0.0.0.0 0.0.0.0
0.0.0.0 localhost
dup.example.com
dup.example.com
`)
	got, err := ParseDomains(data, "ads", DefaultLimits())
	if err != nil {
		t.Fatalf("ParseDomains: %v", err)
	}
	want := []string{"ads.example.com", "tracker.example.com", "plain.example.org", "wild.example.net", "dup.example.com"}
	if len(got) != len(want) {
		t.Fatalf("parsed %d domains (%v), want %d", len(got), got, len(want))
	}
	for _, domain := range want {
		if got[domain] != "ads" {
			t.Errorf("domain %q missing or wrong category: %q", domain, got[domain])
		}
	}
}

func TestParseDomainsLimits(t *testing.T) {
	if _, err := ParseDomains([]byte("a.test\nb.test\nc.test\n"), "ads", Limits{MaxLines: 2}); err == nil {
		t.Fatal("expected line limit error")
	}
	invalid := []byte("bad domain\nbad domain\nbad domain\nbad domain\n")
	if _, err := ParseDomains(invalid, "ads", Limits{MaxInvalid: 2}); err == nil {
		t.Fatal("expected invalid-entry limit error")
	}
}

func TestHTTPFetcher(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/missing" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte("example.com\n"))
	}))
	defer server.Close()

	if body, err := (HTTPFetcher{}).Fetch(context.Background(), server.URL); err != nil || string(body) != "example.com\n" {
		t.Fatalf("Fetch = %q, %v", body, err)
	}
	if _, err := (HTTPFetcher{}).Fetch(context.Background(), server.URL+"/missing"); err == nil {
		t.Fatal("expected error for 404")
	}
	if _, err := (HTTPFetcher{MaxBytes: 4}).Fetch(context.Background(), server.URL); err == nil {
		t.Fatal("expected byte-cap error")
	}
}

func newSourceServer(t *testing.T, content *atomic.Value) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(content.Load().([]byte))
	}))
	t.Cleanup(server.Close)
	return server
}

func TestManagerUpdateAndRollback(t *testing.T) {
	var content atomic.Value
	content.Store([]byte("blocked.example.com\n"))
	server := newSourceServer(t, &content)
	matcher := filtering.NewMatcher()
	manager := NewManager(HTTPFetcher{}, DefaultLimits(), matcher)

	result, err := manager.Update(context.Background(), []Source{{ID: "1", Name: "test", URL: server.URL, Category: "ads"}})
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if result.Domains != 1 || len(result.Sources) != 1 || result.Sources[0].Checksum == "" {
		t.Fatalf("unexpected result: %+v", result)
	}
	if _, ok := matcher.Match("sub.blocked.example.com"); !ok {
		t.Fatal("expected match after update")
	}

	content.Store([]byte("other.example.net\n"))
	if _, err := manager.Update(context.Background(), []Source{{ID: "1", Name: "test", URL: server.URL, Category: "ads"}}); err != nil {
		t.Fatalf("second Update: %v", err)
	}
	if _, ok := matcher.Match("blocked.example.com"); ok {
		t.Fatal("old index still active after update")
	}
	if !manager.Rollback() {
		t.Fatal("Rollback returned false")
	}
	if _, ok := matcher.Match("blocked.example.com"); !ok {
		t.Fatal("rollback did not restore the previous index")
	}
}

func TestManagerAbortsOnFailedSource(t *testing.T) {
	var content atomic.Value
	content.Store([]byte("blocked.example.com\n"))
	server := newSourceServer(t, &content)
	matcher := filtering.NewMatcher()
	manager := NewManager(HTTPFetcher{}, DefaultLimits(), matcher)

	if _, err := manager.Update(context.Background(), []Source{{ID: "1", Name: "good", URL: server.URL, Category: "ads"}}); err != nil {
		t.Fatalf("seed update: %v", err)
	}
	_, err := manager.Update(context.Background(), []Source{
		{ID: "1", Name: "good", URL: server.URL, Category: "ads"},
		{ID: "2", Name: "bad", URL: "http://127.0.0.1:1/blocklist.txt", Category: "malware"},
	})
	if err == nil {
		t.Fatal("expected update to fail on broken source")
	}
	if _, ok := matcher.Match("blocked.example.com"); !ok {
		t.Fatal("active index changed after a failed update")
	}
}

func TestManagerConcurrentMatchDuringUpdate(t *testing.T) {
	var content atomic.Value
	content.Store([]byte("blocked.example.com\n"))
	server := newSourceServer(t, &content)
	matcher := filtering.NewMatcher()
	manager := NewManager(HTTPFetcher{}, DefaultLimits(), matcher)

	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 200; j++ {
				_, _ = matcher.Match("sub.blocked.example.com")
			}
		}()
	}
	for i := 0; i < 20; i++ {
		if _, err := manager.Update(context.Background(), []Source{{ID: "1", Name: "test", URL: server.URL, Category: "ads"}}); err != nil {
			t.Fatalf("update %d: %v", i, err)
		}
	}
	wg.Wait()
}
