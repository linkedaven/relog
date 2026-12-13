package backend

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

type cacheItem struct {
	At   int64           `json:"at"`
	Data json.RawMessage `json:"data"`
}

// Cache remembers answers from the title sites on disk. Repeated lookups never touch the network, and an old
// answer is still used when a site is down.
//
// On a computer the answers are kept in a file. On Vercel they are kept in Redis, so every copy of the program
// shares them.
type Cache struct {
	mu    sync.Mutex
	items map[string]cacheItem
	path  string
	dirty bool
	stop  chan struct{}
	wg    sync.WaitGroup
	rc    *redisClient
}

const cacheMax = 3000

func openCache(dir string, rc *redisClient) *Cache {
	if rc != nil {
		return &Cache{rc: rc}
	}
	c := &Cache{items: map[string]cacheItem{}, path: filepath.Join(dir, "cache.json"), stop: make(chan struct{})}
	if data, err := os.ReadFile(c.path); err == nil {
		if json.Unmarshal(data, &c.items) != nil || c.items == nil {
			c.items = map[string]cacheItem{} // a damaged cache is only a cache
		}
	}
	c.wg.Add(1)
	go func() {
		defer c.wg.Done()
		tick := time.NewTicker(5 * time.Second)
		defer tick.Stop()
		for {
			select {
			case <-tick.C:
				c.flush()
			case <-c.stop:
				return
			}
		}
	}()
	return c
}

func redisCacheKey(key string) string {
	sum := sha256.Sum256([]byte(key))
	return "watchlog:c:" + hex.EncodeToString(sum[:16])
}

func (c *Cache) get(key string) (json.RawMessage, time.Time, bool) {
	if c.rc != nil {
		s, ok, err := c.rc.getString(redisCacheKey(key))
		if err != nil || !ok {
			return nil, time.Time{}, false // a cache that cannot be read is the same as an empty one
		}
		var it cacheItem
		if json.Unmarshal([]byte(s), &it) != nil {
			return nil, time.Time{}, false
		}
		return it.Data, time.Unix(it.At, 0), true
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	it, ok := c.items[key]
	return it.Data, time.Unix(it.At, 0), ok
}

func (c *Cache) put(key string, data json.RawMessage) {
	if c.rc != nil {
		raw, err := json.Marshal(cacheItem{At: time.Now().Unix(), Data: data})
		if err == nil {
			if err := c.rc.setString(redisCacheKey(key), string(raw), 30*24*3600); err != nil {
				logf("saving to the cache failed: %v", err)
			}
		}
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.items[key] = cacheItem{At: time.Now().Unix(), Data: data}
	c.dirty = true
	if len(c.items) > cacheMax {
		type kv struct {
			k string
			t int64
		}
		all := make([]kv, 0, len(c.items))
		for k, v := range c.items {
			all = append(all, kv{k, v.At})
		}
		sort.Slice(all, func(i, j int) bool { return all[i].t < all[j].t })
		for _, x := range all[:len(all)/10] {
			delete(c.items, x.k)
		}
	}
}

func (c *Cache) flush() {
	if c.rc != nil {
		return
	}
	c.mu.Lock()
	if !c.dirty {
		c.mu.Unlock()
		return
	}
	data, err := json.Marshal(c.items)
	c.dirty = false
	c.mu.Unlock()
	if err == nil {
		if err := writeFileAtomic(c.path, data); err != nil {
			logf("saving the cache failed: %v", err)
		}
	}
}

func (c *Cache) Close() {
	if c.rc != nil {
		return
	}
	close(c.stop)
	c.wg.Wait()
	c.flush()
}

// fetch returns the cached answer when it is younger than ttl, otherwise calls do and caches the result. If do
// fails and an older answer exists, that one is returned with stale set.
func (c *Cache) fetch(key string, ttl time.Duration, force bool, do func() (json.RawMessage, error)) (data json.RawMessage, stale bool, err error) {
	old, at, ok := c.get(key)
	if ok && !force && time.Since(at) < ttl {
		return old, false, nil
	}
	fresh, err := do()
	if err != nil {
		if ok {
			return old, true, nil
		}
		return nil, false, err
	}
	c.put(key, fresh)
	return fresh, false, nil
}

// bucket is a token bucket: a burst of up to max requests, then rate per second.
type bucket struct {
	mu     sync.Mutex
	tokens float64
	max    float64
	rate   float64
	last   time.Time
}

func newBucket(max, perSecond float64) *bucket {
	return &bucket{tokens: max, max: max, rate: perSecond, last: time.Now()}
}

func (b *bucket) wait(ctx context.Context) error {
	for {
		b.mu.Lock()
		now := time.Now()
		b.tokens += now.Sub(b.last).Seconds() * b.rate
		if b.tokens > b.max {
			b.tokens = b.max
		}
		b.last = now
		if b.tokens >= 1 {
			b.tokens--
			b.mu.Unlock()
			return nil
		}
		need := time.Duration((1 - b.tokens) / b.rate * float64(time.Second))
		b.mu.Unlock()
		select {
		case <-time.After(need):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}
