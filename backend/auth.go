package backend

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	cookieName   = "watchlog_session"
	sessionDays  = 30
	pbkdf2Rounds = 120000
)

var usernameRe = regexp.MustCompile(`^[a-z0-9_]{3,20}$`)

// pbkdf2SHA256 is PBKDF2 (RFC 8018) with HMAC-SHA-256, written out so that the project needs nothing but the
// standard library of Go 1.22.
func pbkdf2SHA256(password, salt []byte, iter, keyLen int) []byte {
	prf := hmac.New(sha256.New, password)
	hLen := prf.Size()
	blocks := (keyLen + hLen - 1) / hLen
	var buf [4]byte
	dk := make([]byte, 0, blocks*hLen)
	u := make([]byte, hLen)
	for block := 1; block <= blocks; block++ {
		prf.Reset()
		prf.Write(salt)
		buf[0], buf[1], buf[2], buf[3] = byte(block>>24), byte(block>>16), byte(block>>8), byte(block)
		prf.Write(buf[:4])
		dk = prf.Sum(dk)
		t := dk[len(dk)-hLen:]
		copy(u, t)
		for n := 2; n <= iter; n++ {
			prf.Reset()
			prf.Write(u)
			u = prf.Sum(u[:0])
			for x := range u {
				t[x] ^= u[x]
			}
		}
	}
	return dk[:keyLen]
}

func randomHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic("no secure random numbers available: " + err.Error())
	}
	return hex.EncodeToString(b)
}

func hashPassword(password string) (salt, hash string, iter int) {
	salt = randomHex(16)
	raw, _ := hex.DecodeString(salt)
	return salt, hex.EncodeToString(pbkdf2SHA256([]byte(password), raw, pbkdf2Rounds, 32)), pbkdf2Rounds
}

func checkPassword(u *User, password string) bool {
	raw, err := hex.DecodeString(u.Salt)
	if err != nil {
		return false
	}
	got := hex.EncodeToString(pbkdf2SHA256([]byte(password), raw, u.Iter, 32))
	return subtle.ConstantTimeCompare([]byte(got), []byte(u.Hash)) == 1
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// limiter counts events per key inside a time window. throttle keeps the count in memory, redisThrottle in Redis
// so that every copy of the program on Vercel shares it.
type limiter interface {
	blocked(key string) bool
	add(key string)
	clear(key string)
}

type redisThrottle struct {
	rc     *redisClient
	prefix string
	max    int
	window time.Duration
}

func newRedisThrottle(rc *redisClient, name string, max int, window time.Duration) *redisThrottle {
	return &redisThrottle{rc: rc, prefix: "watchlog:t:" + name + ":", max: max, window: window}
}

func (t *redisThrottle) key(k string) string { return t.prefix + hashToken(k)[:24] }

func (t *redisThrottle) blocked(key string) bool {
	s, ok, err := t.rc.getString(t.key(key))
	if err != nil || !ok { // when the count cannot be read nobody is locked out
		return false
	}
	n := 0
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
		n = n*10 + int(r-'0')
	}
	return n >= t.max
}

func (t *redisThrottle) add(key string) {
	res, err := t.rc.do("INCR", t.key(key))
	if err != nil {
		logf("counting failed: %v", err)
		return
	}
	if string(res) == "1" {
		t.rc.do("EXPIRE", t.key(key), int(t.window.Seconds()))
	}
}

func (t *redisThrottle) clear(key string) { t.rc.do("DEL", t.key(key)) }

// throttle limits how often something may fail or happen per key.
type throttle struct {
	mu     sync.Mutex
	hits   map[string][]time.Time
	max    int
	window time.Duration
}

func newThrottle(max int, window time.Duration) *throttle {
	return &throttle{hits: map[string][]time.Time{}, max: max, window: window}
}

func (t *throttle) prune(key string, now time.Time) []time.Time {
	list := t.hits[key]
	keep := list[:0]
	for _, h := range list {
		if now.Sub(h) < t.window {
			keep = append(keep, h)
		}
	}
	if len(keep) == 0 {
		delete(t.hits, key)
	} else {
		t.hits[key] = keep
	}
	return keep
}

func (t *throttle) blocked(key string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return len(t.prune(key, time.Now())) >= t.max
}

func (t *throttle) add(key string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := time.Now()
	t.prune(key, now)
	t.hits[key] = append(t.hits[key], now)
}

func (t *throttle) clear(key string) {
	t.mu.Lock()
	delete(t.hits, key)
	t.mu.Unlock()
}

// ---------------------------------------------------------------- sessions

func (a *App) startSession(w http.ResponseWriter, r *http.Request, username string) error {
	token := randomHex(32)
	exp := time.Now().Add(sessionDays * 24 * time.Hour)
	now := time.Now().Unix()
	err := a.Store.Write(func(d *DB) error {
		for k, s := range d.Sessions { // tidy up old sessions whenever somebody signs in
			if s.Expires < now || d.Users[s.User] == nil {
				delete(d.Sessions, k)
			}
		}
		d.Sessions[hashToken(token)] = &Session{TokenHash: hashToken(token), User: username, Expires: exp.Unix()}
		return nil
	})
	if err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: token, Path: "/", Expires: exp, MaxAge: sessionDays * 24 * 3600,
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: isHTTPS(r),
	})
	return nil
}

func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (a *App) endSession(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		a.Store.Write(func(d *DB) error { delete(d.Sessions, hashToken(c.Value)); return nil })
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: isHTTPS(r)})
}

// currentUser returns a copy of the signed-in user, or nil.
func (a *App) currentUser(r *http.Request) *User {
	c, err := r.Cookie(cookieName)
	if err != nil || c.Value == "" {
		return nil
	}
	var out *User
	a.Store.Read(func(d *DB) {
		s := d.Sessions[hashToken(c.Value)]
		if s == nil || s.Expires < time.Now().Unix() {
			return
		}
		if u := d.Users[s.User]; u != nil {
			cp := *u
			out = &cp
		}
	})
	return out
}

// ---------------------------------------------------------------- handlers

type userView struct {
	Username   string `json:"username"`
	Display    string `json:"display"`
	Bio        string `json:"bio"`
	Country    string `json:"country"`
	Visibility string `json:"visibility"`
	Created    string `json:"created"`
}

func viewOf(u *User) userView {
	return userView{u.Username, u.Display, u.Bio, u.Country, u.Visibility, u.Created}
}

type credentials struct {
	Username string `json:"username"`
	Password string `json:"password"`
	Display  string `json:"display"`
}

func cleanText(s string, max int) string {
	s = strings.TrimSpace(s)
	s = strings.Map(func(r rune) rune {
		if r < 32 && r != '\n' {
			return -1
		}
		return r
	}, s)
	if utf8.RuneCountInString(s) > max {
		s = string([]rune(s)[:max])
	}
	return s
}

func (c *Ctx) register() error {
	a := c.App
	if !a.Cfg.signupOpen() {
		return fail(http.StatusForbidden, "New accounts are switched off on this server.")
	}
	var in credentials
	if err := c.Body(&in, 8<<10); err != nil {
		return err
	}
	name := strings.ToLower(strings.TrimSpace(in.Username))
	if !usernameRe.MatchString(name) {
		return fail(http.StatusBadRequest, "A username is 3 to 20 characters: letters, numbers and underscores.")
	}
	if utf8.RuneCountInString(in.Password) < 8 {
		return fail(http.StatusBadRequest, "Choose a password of at least 8 characters.")
	}
	if len(in.Password) > 200 {
		return fail(http.StatusBadRequest, "That password is too long.")
	}
	ip := clientIP(c.R)
	if a.signups.blocked(ip) {
		return fail(http.StatusTooManyRequests, "Too many accounts were created from this address. Try again later.")
	}
	display := cleanText(in.Display, 40)
	if display == "" {
		display = name
	}
	salt, hash, iter := hashPassword(in.Password)
	u := &User{Username: name, Display: display, Country: "IN", Visibility: "friends", Salt: salt, Hash: hash, Iter: iter, Created: today()}
	err := a.Store.Write(func(d *DB) error {
		if d.Users[name] != nil {
			return fail(http.StatusConflict, "That username is taken.")
		}
		d.Users[name] = u
		return nil
	})
	if err != nil {
		return err
	}
	a.signups.add(ip)
	if err := a.startSession(c.W, c.R, name); err != nil {
		return err
	}
	return c.JSON(http.StatusCreated, map[string]interface{}{"user": viewOf(u)})
}

// dummy password data, so that an unknown username takes as long to reject as a wrong password
var dummyUser = func() *User {
	salt, hash, iter := hashPassword("not a real password")
	return &User{Salt: salt, Hash: hash, Iter: iter}
}()

func (c *Ctx) login() error {
	a := c.App
	var in credentials
	if err := c.Body(&in, 8<<10); err != nil {
		return err
	}
	name := strings.ToLower(strings.TrimSpace(in.Username))
	key := clientIP(c.R) + "|" + name
	if a.logins.blocked(key) {
		return fail(http.StatusTooManyRequests, "Too many wrong attempts. Wait ten minutes and try again.")
	}
	var u *User
	a.Store.Read(func(d *DB) {
		if x := d.Users[name]; x != nil {
			cp := *x
			u = &cp
		}
	})
	ok := false
	if u != nil {
		ok = checkPassword(u, in.Password)
	} else {
		checkPassword(dummyUser, in.Password)
	}
	if !ok {
		a.logins.add(key)
		return fail(http.StatusUnauthorized, "The username or password is wrong.")
	}
	a.logins.clear(key)
	if err := a.startSession(c.W, c.R, name); err != nil {
		return err
	}
	return c.OK(map[string]interface{}{"user": viewOf(u)})
}

func (c *Ctx) logout() error {
	c.App.endSession(c.W, c.R)
	return c.OK(map[string]bool{"ok": true})
}

func (c *Ctx) me() error {
	cfg := map[string]interface{}{"tmdb": c.App.Cfg.TMDBKey != "", "anilist": true, "signup": c.App.Cfg.signupOpen()}
	if c.User == nil {
		return c.OK(map[string]interface{}{"user": nil, "config": cfg})
	}
	return c.OK(map[string]interface{}{"user": viewOf(c.User), "config": cfg})
}

func (c *Ctx) updateMe() error {
	var in struct {
		Display    *string `json:"display"`
		Bio        *string `json:"bio"`
		Country    *string `json:"country"`
		Visibility *string `json:"visibility"`
	}
	if err := c.Body(&in, 16<<10); err != nil {
		return err
	}
	var out userView
	err := c.App.Store.Write(func(d *DB) error {
		u := d.Users[c.User.Username]
		if u == nil {
			return fail(http.StatusUnauthorized, "Please sign in again.")
		}
		if in.Display != nil {
			v := cleanText(*in.Display, 40)
			if v == "" {
				return fail(http.StatusBadRequest, "The display name cannot be empty.")
			}
			u.Display = v
		}
		if in.Bio != nil {
			u.Bio = cleanText(*in.Bio, 200)
		}
		if in.Country != nil {
			cc := strings.ToUpper(strings.TrimSpace(*in.Country))
			if len(cc) != 2 || cc[0] < 'A' || cc[0] > 'Z' || cc[1] < 'A' || cc[1] > 'Z' {
				return fail(http.StatusBadRequest, "A country is a two letter code such as IN or US.")
			}
			u.Country = cc
		}
		if in.Visibility != nil {
			switch *in.Visibility {
			case "private", "friends", "public":
				u.Visibility = *in.Visibility
			default:
				return fail(http.StatusBadRequest, "Visibility is private, friends or public.")
			}
		}
		out = viewOf(u)
		return nil
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]interface{}{"user": out})
}

func (c *Ctx) changePassword() error {
	var in struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if err := c.Body(&in, 8<<10); err != nil {
		return err
	}
	if !checkPassword(c.User, in.Current) {
		return fail(http.StatusUnauthorized, "The current password is wrong.")
	}
	if utf8.RuneCountInString(in.New) < 8 || len(in.New) > 200 {
		return fail(http.StatusBadRequest, "Choose a new password of 8 to 200 characters.")
	}
	salt, hash, iter := hashPassword(in.New)
	keep := ""
	if ck, err := c.R.Cookie(cookieName); err == nil {
		keep = hashToken(ck.Value)
	}
	c.App.Store.Write(func(d *DB) error {
		u := d.Users[c.User.Username]
		u.Salt, u.Hash, u.Iter = salt, hash, iter
		for k, s := range d.Sessions { // sign out every other device
			if s.User == u.Username && k != keep {
				delete(d.Sessions, k)
			}
		}
		return nil
	})
	return c.OK(map[string]bool{"ok": true})
}

func (c *Ctx) deleteMe() error {
	var in struct {
		Password string `json:"password"`
	}
	if err := c.Body(&in, 8<<10); err != nil {
		return err
	}
	if !checkPassword(c.User, in.Password) {
		return fail(http.StatusUnauthorized, "The password is wrong.")
	}
	name := c.User.Username
	c.App.Store.Write(func(d *DB) error {
		delete(d.Users, name)
		for k, s := range d.Sessions {
			if s.User == name {
				delete(d.Sessions, k)
			}
		}
		for id, e := range d.Entries {
			if e.User == name {
				delete(d.Entries, id)
			}
		}
		keep := d.Friends[:0]
		for _, f := range d.Friends {
			if f.From != name && f.To != name {
				keep = append(keep, f)
			}
		}
		d.Friends = keep
		return nil
	})
	c.App.endSession(c.W, c.R)
	return c.OK(map[string]bool{"ok": true})
}
