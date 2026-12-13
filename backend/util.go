package backend

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"strings"
	"time"
)

// apiError is an error with an HTTP status and a message that is safe to show to the user.
type apiError struct {
	Code  int
	Msg   string
	Extra map[string]interface{}
}

func (e *apiError) Error() string { return e.Msg }

func fail(code int, format string, args ...interface{}) *apiError {
	return &apiError{Code: code, Msg: fmt.Sprintf(format, args...)}
}

// Ctx is what every API handler receives.
type Ctx struct {
	W    http.ResponseWriter
	R    *http.Request
	User *User // a copy; nil on public routes when nobody is signed in
	App  *App
}

func (c *Ctx) JSON(code int, v interface{}) error {
	c.W.Header().Set("Content-Type", "application/json; charset=utf-8")
	c.W.Header().Set("Cache-Control", "no-store")
	c.W.WriteHeader(code)
	return json.NewEncoder(c.W).Encode(v)
}

func (c *Ctx) OK(v interface{}) error { return c.JSON(http.StatusOK, v) }

// Body decodes a JSON request body of at most limit bytes.
func (c *Ctx) Body(v interface{}, limit int64) error {
	c.R.Body = http.MaxBytesReader(c.W, c.R.Body, limit)
	dec := json.NewDecoder(c.R.Body)
	if err := dec.Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return fail(http.StatusRequestEntityTooLarge, "That request is too large.")
		}
		if err == io.EOF {
			return fail(http.StatusBadRequest, "The request had no body.")
		}
		return fail(http.StatusBadRequest, "The request body is not valid JSON.")
	}
	return nil
}

func (c *Ctx) Q(name string) string { return strings.TrimSpace(c.R.URL.Query().Get(name)) }

// trustProxy is set when the program runs behind a host (Vercel) that reports the visitor's address in a header.
var trustProxy bool

func clientIP(r *http.Request) string {
	if trustProxy {
		if v := strings.TrimSpace(r.Header.Get("X-Real-IP")); v != "" {
			return v
		}
		if v := r.Header.Get("X-Forwarded-For"); v != "" {
			return strings.TrimSpace(strings.Split(v, ",")[0])
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func today() string { return time.Now().Format("2006-01-02") }

func validDate(s string) bool {
	if s == "" {
		return true
	}
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return false
	}
	return !t.After(time.Now().Add(48 * time.Hour)) // a little slack for time zones
}

func logf(format string, args ...interface{}) { log.Printf(format, args...) }
