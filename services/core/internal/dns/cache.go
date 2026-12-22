package dns

import (
	"container/list"
	"sync"
	"time"

	mdns "github.com/miekg/dns"
)

// cacheItem is one cached response. msg keeps its original TTLs; remaining
// TTLs are derived from the elapsed time on each Get.
type cacheItem struct {
	key      string
	msg      *mdns.Msg
	inserted time.Time
	expires  time.Time
}

// Cache is a concurrency-safe TTL + LRU response cache.
type Cache struct {
	mu    sync.Mutex
	max   int
	items map[string]*list.Element
	order *list.List
	now   func() time.Time // injectable clock for tests
}

// NewCache returns a cache holding at most max entries.
func NewCache(max int) *Cache {
	if max <= 0 {
		max = defaultCacheSize
	}
	return &Cache{
		max:   max,
		items: make(map[string]*list.Element),
		order: list.New(),
		now:   time.Now,
	}
}

// Get returns a copy of the cached response with TTLs decremented by the time
// it has spent in the cache. Expired entries are removed.
func (c *Cache) Get(key string) (*mdns.Msg, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	elem, ok := c.items[key]
	if !ok {
		return nil, false
	}
	item := elem.Value.(*cacheItem)
	now := c.now()
	if !now.Before(item.expires) {
		c.removeLocked(elem)
		return nil, false
	}
	c.order.MoveToFront(elem)
	elapsed := uint32(now.Sub(item.inserted) / time.Second)
	out := item.msg.Copy()
	adjustTTLs(out, elapsed)
	return out, true
}

// Put stores msg under key for ttl seconds. A zero ttl is not cached.
func (c *Cache) Put(key string, msg *mdns.Msg, ttl uint32) {
	if msg == nil || ttl == 0 {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if elem, ok := c.items[key]; ok {
		item := elem.Value.(*cacheItem)
		item.msg = msg.Copy()
		item.inserted = now
		item.expires = now.Add(time.Duration(ttl) * time.Second)
		c.order.MoveToFront(elem)
		return
	}
	item := &cacheItem{key: key, msg: msg.Copy(), inserted: now, expires: now.Add(time.Duration(ttl) * time.Second)}
	c.items[key] = c.order.PushFront(item)
	for c.order.Len() > c.max {
		c.removeLocked(c.order.Back())
	}
}

// Len reports the number of cached entries.
func (c *Cache) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.order.Len()
}

// Purge drops every entry.
func (c *Cache) Purge() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = make(map[string]*list.Element)
	c.order.Init()
}

func (c *Cache) removeLocked(elem *list.Element) {
	if elem == nil {
		return
	}
	item := elem.Value.(*cacheItem)
	delete(c.items, item.key)
	c.order.Remove(elem)
}

// adjustTTLs subtracts elapsed seconds from every resource record, leaving
// OPT pseudo-records untouched and never dropping to zero.
func adjustTTLs(msg *mdns.Msg, elapsed uint32) {
	if elapsed == 0 {
		return
	}
	for _, section := range [][]mdns.RR{msg.Answer, msg.Ns, msg.Extra} {
		for _, rr := range section {
			if rr.Header().Rrtype == mdns.TypeOPT {
				continue
			}
			if ttl := rr.Header().Ttl; ttl > elapsed {
				rr.Header().Ttl = ttl - elapsed
			} else {
				rr.Header().Ttl = 1
			}
		}
	}
}

// cacheTTL derives the cache lifetime from the smallest TTL in a response,
// clamped to [min, max]. Only positive and NXDOMAIN answers are cacheable.
func cacheTTL(msg *mdns.Msg, min, max uint32) (uint32, bool) {
	if msg == nil || (msg.Rcode != mdns.RcodeSuccess && msg.Rcode != mdns.RcodeNameError) {
		return 0, false
	}
	ttl := ^uint32(0)
	found := false
	for _, section := range [][]mdns.RR{msg.Answer, msg.Ns, msg.Extra} {
		for _, rr := range section {
			if rr.Header().Rrtype == mdns.TypeOPT {
				continue
			}
			if rr.Header().Ttl < ttl {
				ttl = rr.Header().Ttl
			}
			found = true
		}
	}
	if !found {
		return 0, false
	}
	if ttl < min {
		ttl = min
	}
	if ttl > max {
		ttl = max
	}
	return ttl, ttl > 0
}
