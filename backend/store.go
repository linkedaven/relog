package backend

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// User is an account. Password data never leaves the server.
type User struct {
	Username   string `json:"username"`
	Display    string `json:"display"`
	Bio        string `json:"bio"`
	Country    string `json:"country"`    // two letters, used for "where to watch"
	Visibility string `json:"visibility"` // private, friends or public
	Salt       string `json:"salt"`
	Hash       string `json:"hash"`
	Iter       int    `json:"iter"`
	Created    string `json:"created"`
}

type Session struct {
	TokenHash string `json:"tokenHash"`
	User      string `json:"user"`
	Expires   int64  `json:"expires"`
}

// Entry is one title in one person's library. Title is a snapshot taken when it was saved, so the library
// still works (and the statistics still add up) when the title site is slow or down.
type Entry struct {
	ID         string   `json:"id"`
	User       string   `json:"user"`
	Key        string   `json:"key"`
	Title      Title    `json:"title"`
	Status     string   `json:"status"` // completed, watching, planned, on_hold or dropped
	StartedOn  string   `json:"startedOn,omitempty"`
	FinishedOn string   `json:"finishedOn,omitempty"`
	Rating     int      `json:"rating"` // 0 for none, otherwise 1 to 10
	Notes      string   `json:"notes,omitempty"`
	Tags       []string `json:"tags"`
	Favourite  bool     `json:"favourite"`
	Rewatches  int      `json:"rewatches"`
	Progress   int      `json:"progress"` // episodes watched
	Season     int      `json:"season"`   // the season you are on, 0 when not used
	Added      string   `json:"added"`
	Updated    string   `json:"updated"`
}

// Friendship is a request (pending) or a friendship (accepted) between two users.
type Friendship struct {
	From    string `json:"from"`
	To      string `json:"to"`
	Status  string `json:"status"`
	Created string `json:"created"`
}

type DB struct {
	Users    map[string]*User    `json:"users"`
	Sessions map[string]*Session `json:"sessions"`
	Entries  map[string]*Entry   `json:"entries"`
	Friends  []*Friendship       `json:"friends"`
}

func newDB() *DB {
	return &DB{Users: map[string]*User{}, Sessions: map[string]*Session{}, Entries: map[string]*Entry{}}
}

func (d *DB) fixNil() {
	if d.Users == nil {
		d.Users = map[string]*User{}
	}
	if d.Sessions == nil {
		d.Sessions = map[string]*Session{}
	}
	if d.Entries == nil {
		d.Entries = map[string]*Entry{}
	}
}

// userEntries returns pointers to one user's entries, in no particular order.
func (d *DB) userEntries(user string) []*Entry {
	var out []*Entry
	for _, e := range d.Entries {
		if e.User == user {
			out = append(out, e)
		}
	}
	return out
}

func (d *DB) friendship(a, b string) *Friendship {
	for _, f := range d.Friends {
		if (f.From == a && f.To == b) || (f.From == b && f.To == a) {
			return f
		}
	}
	return nil
}

func (d *DB) areFriends(a, b string) bool {
	f := d.friendship(a, b)
	return f != nil && f.Status == "accepted"
}

const (
	redisDBKey  = "watchlog:db"
	redisVerKey = "watchlog:ver"
	maxSaves    = 8 // how often a change is tried again when somebody else saved first
)

// Store keeps the whole database in memory.
//
// On a computer it is written to one JSON file, replaced atomically so that a crash in the middle of a save never
// leaves a half-written file.
//
// On a host where the program can be stopped and started on many machines at once (Vercel), the database lives in
// Redis as one compressed document with a version. Every request first checks that version (Sync), and a change is
// saved only if the version is still the one it started from. If somebody else saved first the change is made
// again on top of their version, so two people saving at the same moment never lose each other's work.
type Store struct {
	mu      sync.RWMutex
	db      *DB
	path    string
	dirty   chan struct{}
	done    chan struct{}
	stopped sync.WaitGroup

	rc  *redisClient
	ver string
}

func openStore(dir string, rc *redisClient) (*Store, error) {
	if rc != nil {
		return &Store{rc: rc, db: newDB()}, nil
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("cannot create the data folder %q: %v", dir, err)
	}
	s := &Store{db: newDB(), path: filepath.Join(dir, "watchlog.json"), dirty: make(chan struct{}, 1), done: make(chan struct{})}
	data, err := os.ReadFile(s.path)
	if err == nil {
		if err := json.Unmarshal(data, s.db); err != nil {
			return nil, fmt.Errorf("%s is damaged (%v). Restore your copy or move the file away to start fresh", s.path, err)
		}
		s.db.fixNil()
	} else if !os.IsNotExist(err) {
		return nil, fmt.Errorf("cannot read %s: %v", s.path, err)
	}
	s.stopped.Add(1)
	go s.saver()
	return s, nil
}

func dbError(err error) *apiError {
	logf("database problem: %v", err)
	return fail(http.StatusServiceUnavailable, "The database is not available right now. Try again in a moment.")
}

// ---------------------------------------------------------------- Redis encoding

func encodeDB(d *DB) (string, error) {
	raw, err := json.Marshal(d)
	if err != nil {
		return "", err
	}
	var buf bytes.Buffer
	zw, _ := gzip.NewWriterLevel(&buf, gzip.BestSpeed)
	if _, err := zw.Write(raw); err != nil {
		return "", err
	}
	if err := zw.Close(); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes()), nil
}

func decodeDB(s string) (*DB, error) {
	gz, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		return nil, err
	}
	zr, err := gzip.NewReader(bytes.NewReader(gz))
	if err != nil {
		return nil, err
	}
	raw, err := io.ReadAll(zr)
	if err != nil {
		return nil, err
	}
	d := newDB()
	if err := json.Unmarshal(raw, d); err != nil {
		return nil, err
	}
	d.fixNil()
	return d, nil
}

// reloadLocked replaces the memory copy with what Redis holds. The caller holds the write lock.
func (s *Store) reloadLocked() error {
	ver, ok, err := s.rc.getString(redisVerKey)
	if err != nil {
		return err
	}
	if !ok {
		s.db, s.ver = newDB(), ""
		return nil
	}
	blob, ok, err := s.rc.getString(redisDBKey)
	if err != nil {
		return err
	}
	if !ok {
		s.db, s.ver = newDB(), ""
		return nil
	}
	d, err := decodeDB(blob)
	if err != nil {
		return fmt.Errorf("the saved database could not be decoded: %v", err)
	}
	s.db, s.ver = d, ver
	return nil
}

// Sync brings the memory copy up to date. Call it once at the start of every request. It does nothing when the
// data is kept in a file on this computer, and costs one tiny Redis call when nothing has changed.
func (s *Store) Sync() error {
	if s.rc == nil {
		return nil
	}
	ver, ok, err := s.rc.getString(redisVerKey)
	if err != nil {
		return err
	}
	s.mu.RLock()
	same := (!ok && s.ver == "") || (ok && ver == s.ver)
	s.mu.RUnlock()
	if same {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.reloadLocked()
}

// ---------------------------------------------------------------- reading and writing

func (s *Store) Read(fn func(d *DB)) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	fn(s.db)
}

// Write runs fn with the database locked. When fn returns nil the change is saved. fn may run more than once
// when somebody else saved at the same moment, so it must only change the database after it has decided to
// succeed.
func (s *Store) Write(fn func(d *DB) error) error {
	if s.rc != nil {
		return s.writeRemote(fn)
	}
	s.mu.Lock()
	err := fn(s.db)
	s.mu.Unlock()
	if err == nil {
		select {
		case s.dirty <- struct{}{}:
		default:
		}
	}
	return err
}

func (s *Store) writeRemote(fn func(d *DB) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for try := 0; try < maxSaves; try++ {
		if try > 0 {
			if err := s.reloadLocked(); err != nil {
				return dbError(err)
			}
		}
		if err := fn(s.db); err != nil {
			if rerr := s.reloadLocked(); rerr != nil { // drop any half-made change
				logf("database reload failed: %v", rerr)
			}
			return err
		}
		blob, err := encodeDB(s.db)
		if err != nil {
			return dbError(err)
		}
		next := randomHex(8)
		won, err := s.rc.compareAndSet(redisDBKey, redisVerKey, s.ver, blob, next)
		if err != nil {
			s.reloadLocked()
			return dbError(err)
		}
		if won {
			s.ver = next
			return nil
		}
	}
	s.reloadLocked()
	return fail(http.StatusConflict, "Many people are saving at once. Please try again.")
}

func (s *Store) saver() {
	defer s.stopped.Done()
	for {
		select {
		case <-s.dirty:
			time.Sleep(250 * time.Millisecond) // let a burst of changes settle
			if err := s.flush(); err != nil {
				logf("saving the database failed: %v", err)
			}
		case <-s.done:
			return
		}
	}
}

func (s *Store) flush() error {
	s.mu.RLock()
	data, err := json.Marshal(s.db)
	s.mu.RUnlock()
	if err != nil {
		return err
	}
	return writeFileAtomic(s.path, data)
}

// Close stops the saver and writes any change that is still waiting.
func (s *Store) Close() {
	if s.rc != nil {
		return
	}
	close(s.done)
	s.stopped.Wait()
	if err := s.flush(); err != nil {
		logf("saving the database failed: %v", err)
	}
}

func writeFileAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		os.Remove(path) // Windows cannot rename over an existing file in every case
		return os.Rename(tmp, path)
	}
	return nil
}
