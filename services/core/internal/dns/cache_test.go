package dns

import (
	"net"
	"testing"
	"time"

	mdns "github.com/miekg/dns"
)

func testResponse(ttl uint32) *mdns.Msg {
	msg := new(mdns.Msg)
	msg.SetQuestion("example.test.", mdns.TypeA)
	msg.Response = true
	msg.Answer = append(msg.Answer, &mdns.A{
		Hdr: mdns.RR_Header{Name: "example.test.", Rrtype: mdns.TypeA, Class: mdns.ClassINET, Ttl: ttl},
		A:   net.ParseIP("192.0.2.1").To4(),
	})
	return msg
}

func TestCacheTTLDecrementsAndExpires(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	cache := NewCache(4)
	cache.now = func() time.Time { return now }

	cache.Put("key", testResponse(60), 60)
	got, ok := cache.Get("key")
	if !ok {
		t.Fatal("expected cache hit")
	}
	if ttl := got.Answer[0].Header().Ttl; ttl != 60 {
		t.Fatalf("ttl = %d, want 60", ttl)
	}

	now = now.Add(15 * time.Second)
	got, ok = cache.Get("key")
	if !ok {
		t.Fatal("expected cache hit after 15s")
	}
	if ttl := got.Answer[0].Header().Ttl; ttl != 45 {
		t.Fatalf("ttl = %d, want 45", ttl)
	}

	now = now.Add(46 * time.Second)
	if _, ok := cache.Get("key"); ok {
		t.Fatal("expected expiry after 61s")
	}
	if cache.Len() != 0 {
		t.Fatalf("len = %d, want 0 after expiry", cache.Len())
	}
}

func TestCacheReturnsIsolatedCopies(t *testing.T) {
	cache := NewCache(4)
	cache.Put("key", testResponse(60), 60)

	first, ok := cache.Get("key")
	if !ok {
		t.Fatal("expected cache hit")
	}
	first.Answer[0].(*mdns.A).A = net.ParseIP("203.0.113.9").To4()

	second, ok := cache.Get("key")
	if !ok {
		t.Fatal("expected second cache hit")
	}
	if got := second.Answer[0].(*mdns.A).A.String(); got != "192.0.2.1" {
		t.Fatalf("cached answer mutated: got %s, want 192.0.2.1", got)
	}
}

func TestCacheLRUEviction(t *testing.T) {
	cache := NewCache(2)
	cache.Put("a", testResponse(60), 60)
	cache.Put("b", testResponse(60), 60)
	if _, ok := cache.Get("a"); !ok {
		t.Fatal("expected a")
	}
	cache.Put("c", testResponse(60), 60) // "a" was touched, so "b" is evicted
	if _, ok := cache.Get("b"); ok {
		t.Fatal("b should have been evicted")
	}
	for _, key := range []string{"a", "c"} {
		if _, ok := cache.Get(key); !ok {
			t.Fatalf("%s should still be cached", key)
		}
	}
}

func TestCacheZeroTTLNotStored(t *testing.T) {
	cache := NewCache(2)
	cache.Put("key", testResponse(60), 0)
	if cache.Len() != 0 {
		t.Fatalf("len = %d, want 0", cache.Len())
	}
}

func TestCacheTTLClamping(t *testing.T) {
	if ttl, ok := cacheTTL(testResponse(5), 10, 3600); !ok || ttl != 10 {
		t.Fatalf("ttl = %d, ok = %v, want 10", ttl, ok)
	}
	if ttl, ok := cacheTTL(testResponse(7200), 10, 3600); !ok || ttl != 3600 {
		t.Fatalf("ttl = %d, ok = %v, want 3600", ttl, ok)
	}
	failure := &mdns.Msg{MsgHdr: mdns.MsgHdr{Rcode: mdns.RcodeServerFailure}}
	if _, ok := cacheTTL(failure, 5, 3600); ok {
		t.Fatal("SERVFAIL must not be cacheable")
	}
	empty := new(mdns.Msg)
	if _, ok := cacheTTL(empty, 5, 3600); ok {
		t.Fatal("response without records must not be cacheable")
	}
}
