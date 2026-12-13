package backend

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
)

// Config is read from config.json (see config.json.example). Every field is optional.
type Config struct {
	Host          string `json:"host"`                // address to listen on, default 127.0.0.1
	Port          int    `json:"port"`                // default 8080
	DataDir       string `json:"data_dir"`            // where the database and cache files live, default ./data
	FrontendDir   string `json:"frontend_dir"`        // for developing the page: read it from this folder instead of from inside the program
	TMDBKey       string `json:"tmdb_api_key"`        // a TMDB v3 API key or a v4 read access token
	TMDBBase      string `json:"tmdb_base_url"`       // default https://api.themoviedb.org/3
	TMDBImageBase string `json:"tmdb_image_base_url"` // default https://image.tmdb.org/t/p/
	AniListURL    string `json:"anilist_url"`         // default https://graphql.anilist.co
	OpenSignup    *bool  `json:"open_signup"`         // false stops new accounts being created, default true
	RedisURL      string `json:"redis_rest_url"`      // Upstash Redis REST address: keeps the data in Redis instead of a file
	RedisToken    string `json:"redis_rest_token"`
	TrustProxy    bool   `json:"trust_proxy"` // believe X-Forwarded-For (set automatically on Vercel)
}

// redisFromEnv finds the Upstash address and token. Vercel's Upstash integration calls them KV_REST_API_URL and
// KV_REST_API_TOKEN, or UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, and lets you add a prefix of your own
// (for example STORAGE_KV_REST_API_URL), so any variable that ends like one of those is accepted. The read-only
// token is never used.
func redisFromEnv() (url, token string) {
	url = firstEnv("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL", "WATCHLOG_REDIS_URL")
	token = firstEnv("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN", "WATCHLOG_REDIS_TOKEN")
	for _, kv := range os.Environ() {
		i := strings.Index(kv, "=")
		if i < 0 {
			continue
		}
		name, val := strings.ToUpper(kv[:i]), strings.TrimSpace(kv[i+1:])
		if val == "" || strings.Contains(name, "READ_ONLY") {
			continue
		}
		switch {
		case url == "" && (strings.HasSuffix(name, "REST_API_URL") || strings.HasSuffix(name, "REST_URL")):
			url = val
		case token == "" && (strings.HasSuffix(name, "REST_API_TOKEN") || strings.HasSuffix(name, "REST_TOKEN")):
			token = val
		}
	}
	return url, token
}

func firstEnv(names ...string) string {
	for _, n := range names {
		if v := strings.TrimSpace(os.Getenv(n)); v != "" {
			return v
		}
	}
	return ""
}

func LoadConfig(path string, explicit bool) (*Config, error) {
	c := &Config{}
	data, err := os.ReadFile(path)
	switch {
	case err == nil:
		if err := json.Unmarshal(data, c); err != nil {
			return nil, fmt.Errorf("%s is not valid JSON: %v", path, err)
		}
	case os.IsNotExist(err) && !explicit:
		// no config file: run on the defaults
	default:
		return nil, fmt.Errorf("cannot read %s: %v", path, err)
	}
	if v := strings.TrimSpace(os.Getenv("TMDB_API_KEY")); v != "" {
		c.TMDBKey = v
	}
	// On Vercel everything comes from environment variables. The Upstash integration names them UPSTASH_REDIS_REST_*
	// or KV_REST_API_*.
	if u, t := redisFromEnv(); u != "" && t != "" {
		c.RedisURL, c.RedisToken = u, t
	}
	if (c.RedisURL == "") != (c.RedisToken == "") {
		return nil, fmt.Errorf("the Redis address and the Redis token must be given together")
	}
	if os.Getenv("OPEN_SIGNUP") == "false" {
		f := false
		c.OpenSignup = &f
	}
	if os.Getenv("VERCEL") != "" {
		c.TrustProxy = true
	}
	trustProxy = c.TrustProxy
	if os.Getenv("VERCEL") != "" && c.RedisURL == "" {
		return nil, fmt.Errorf("no Redis database is connected. In the Vercel project open Storage, add Upstash Redis, connect it to this project and redeploy (the app looks for variables such as KV_REST_API_URL and KV_REST_API_TOKEN)")
	}
	c.TMDBKey = strings.TrimSpace(c.TMDBKey)
	if c.TMDBKey == "PASTE_YOUR_TMDB_KEY_HERE" {
		c.TMDBKey = ""
	}
	if c.Host == "" {
		c.Host = "127.0.0.1"
	}
	if c.Port == 0 {
		c.Port = 8080
	}
	if c.DataDir == "" {
		c.DataDir = "data"
	}
	if c.TMDBBase == "" {
		c.TMDBBase = "https://api.themoviedb.org/3"
	}
	if c.TMDBImageBase == "" {
		c.TMDBImageBase = "https://image.tmdb.org/t/p/"
	}
	if c.AniListURL == "" {
		c.AniListURL = "https://graphql.anilist.co"
	}
	c.TMDBBase = strings.TrimRight(c.TMDBBase, "/")
	if !strings.HasSuffix(c.TMDBImageBase, "/") {
		c.TMDBImageBase += "/"
	}
	return c, nil
}

func (c *Config) signupOpen() bool { return c.OpenSignup == nil || *c.OpenSignup }
