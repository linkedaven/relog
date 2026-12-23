package backend

import (
	"fmt"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path"
	"strings"
	"time"

	"watchlog/frontend"
)

// App is the whole program: the database, the title sites and the web server's handlers.
type App struct {
	Cfg     *Config
	Store   *Store
	Cache   *Cache
	Prov    *Providers
	logins  limiter
	signups limiter
	csp     string
	files   fs.FS
}

// Open prepares everything the server needs. Close it when the server stops.
func Open(cfg *Config) (*App, error) {
	files, err := fs.Sub(frontend.Files, "dist")
	if err != nil {
		return nil, err
	}
	if cfg.FrontendDir != "" {
		if _, err := os.Stat(cfg.FrontendDir + "/index.html"); err != nil {
			return nil, fmt.Errorf("cannot find the frontend in %q", cfg.FrontendDir)
		}
		files = os.DirFS(cfg.FrontendDir)
	}
	var rc *redisClient
	if cfg.RedisURL != "" {
		rc = newRedis(cfg.RedisURL, cfg.RedisToken)
	}
	store, err := openStore(cfg.DataDir, rc)
	if err != nil {
		return nil, err
	}
	cache := openCache(cfg.DataDir, rc)
	a := &App{Cfg: cfg, Store: store, Cache: cache, Prov: newProviders(cfg, cache), files: files}
	if rc != nil {
		a.logins = newRedisThrottle(rc, "login", 8, 10*time.Minute)
		a.signups = newRedisThrottle(rc, "signup", 10, time.Hour)
	} else {
		a.logins = newThrottle(8, 10*time.Minute)
		a.signups = newThrottle(10, time.Hour)
	}
	a.csp = a.contentPolicy()
	return a, nil
}

func (a *App) Close() {
	a.Store.Close()
	a.Cache.Close()
}

func (a *App) contentPolicy() string {
	img := "'self' data: https:"
	if u, err := url.Parse(a.Cfg.TMDBImageBase); err == nil && u.Scheme == "http" {
		img += " http://" + u.Host // only when the image address in config.json is not https
	}
	return "default-src 'self'; img-src " + img + "; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
}

// ---------------------------------------------------------------- routing

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()
	route := func(pattern string, needUser bool, h func(*Ctx) error) { mux.HandleFunc(pattern, a.wrap(needUser, h)) }

	route("GET /api/me", false, (*Ctx).me)
	route("POST /api/auth/register", false, (*Ctx).register)
	route("POST /api/auth/login", false, (*Ctx).login)
	route("POST /api/auth/logout", false, (*Ctx).logout)
	route("PATCH /api/me", true, (*Ctx).updateMe)
	route("POST /api/me/password", true, (*Ctx).changePassword)
	route("DELETE /api/me", true, (*Ctx).deleteMe)

	route("GET /api/search", true, (*Ctx).search)
	route("GET /api/title", true, (*Ctx).titleDetails)
	route("GET /api/title/similar", true, (*Ctx).titleSimilar)
	route("GET /api/title/watch", true, (*Ctx).titleWatch)

	route("GET /api/library", true, (*Ctx).libraryList)
	route("POST /api/library", true, (*Ctx).libraryAdd)
	route("GET /api/library/{id}", true, (*Ctx).libraryGet)
	route("PATCH /api/library/{id}", true, (*Ctx).libraryUpdate)
	route("DELETE /api/library/{id}", true, (*Ctx).libraryDelete)
	route("POST /api/library/{id}/refresh", true, (*Ctx).libraryRefresh)
	route("GET /api/export", true, (*Ctx).export)
	route("POST /api/import", true, (*Ctx).importLibrary)

	route("GET /api/stats", true, (*Ctx).stats)
	route("GET /api/timeline", true, (*Ctx).timeline)
	route("GET /api/recommendations", true, (*Ctx).recommendations)

	route("GET /api/users", true, (*Ctx).userSearch)
	route("GET /api/users/{name}", false, (*Ctx).profile)
	route("GET /api/friends", true, (*Ctx).friendsList)
	route("POST /api/friends/request", true, (*Ctx).friendRequest)
	route("POST /api/friends/accept", true, (*Ctx).friendAccept)
	route("DELETE /api/friends/{name}", true, (*Ctx).friendRemove)
	route("GET /api/compare/{name}", true, (*Ctx).compare)

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		(&Ctx{W: w, R: r, App: a}).JSON(http.StatusNotFound, map[string]string{"error": "There is no such API address."})
	})
	// Everything else is the React app. A real file (script, style, image) is sent as it is. Any other address
	// without a file extension, such as /library or /u/sam, gets index.html so React Router can draw that screen.
	files := http.FileServer(http.FS(a.files))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if p == "" {
			p = "index.html"
		}
		if info, err := fs.Stat(a.files, p); err != nil || info.IsDir() {
			if path.Ext(p) != "" {
				http.NotFound(w, r)
				return
			}
			r.URL.Path = "/"
		}
		if strings.HasPrefix(p, "assets/") { // file names carry a hash, so they never change
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", a.csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		mux.ServeHTTP(w, r)
	})
}

func (a *App) wrap(needUser bool, h func(*Ctx) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c := &Ctx{W: w, R: r, App: a}
		defer func() {
			if p := recover(); p != nil {
				logf("panic in %s %s: %v", r.Method, r.URL.Path, p)
				c.JSON(http.StatusInternalServerError, map[string]string{"error": "Something went wrong on the server."})
			}
		}()
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if r.Header.Get("X-Requested-With") != "watchlog" {
				c.JSON(http.StatusForbidden, map[string]string{"error": "That request was not allowed."})
				return
			}
			if o := r.Header.Get("Origin"); o != "" {
				if u, err := url.Parse(o); err != nil || u.Host != r.Host {
					c.JSON(http.StatusForbidden, map[string]string{"error": "That request came from another site."})
					return
				}
			}
		}
		if err := a.Store.Sync(); err != nil {
			e := dbError(err)
			c.JSON(e.Code, map[string]string{"error": e.Msg})
			return
		}
		c.User = a.currentUser(r)
		if needUser && c.User == nil {
			c.JSON(http.StatusUnauthorized, map[string]string{"error": "Please sign in."})
			return
		}
		if err := h(c); err != nil {
			if ae, ok := err.(*apiError); ok {
				body := map[string]interface{}{"error": ae.Msg}
				for k, v := range ae.Extra {
					body[k] = v
				}
				c.JSON(ae.Code, body)
				return
			}
			logf("error in %s %s: %v", r.Method, r.URL.Path, err)
			c.JSON(http.StatusInternalServerError, map[string]string{"error": "Something went wrong on the server."})
		}
	}
}
