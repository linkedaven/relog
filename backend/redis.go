package backend

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// redisClient speaks the Upstash REST protocol: every command is one HTTPS POST whose body is a JSON array,
// for example ["SET","key","value"]. Nothing but the standard library is needed.
type redisClient struct {
	base  string
	token string
	http  *http.Client
}

func newRedis(url, token string) *redisClient {
	return &redisClient{base: strings.TrimRight(url, "/"), token: token, http: &http.Client{Timeout: 10 * time.Second}}
}

type redisReply struct {
	Result json.RawMessage `json:"result"`
	Error  string          `json:"error"`
}

func (r *redisClient) do(args ...interface{}) (json.RawMessage, error) {
	body, err := json.Marshal(args)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequest(http.MethodPost, r.base, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("the database address is not valid")
	}
	req.Header.Set("Authorization", "Bearer "+r.token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := r.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("the database could not be reached")
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 64<<20))
	if err != nil {
		return nil, fmt.Errorf("the answer from the database was cut off")
	}
	var rep redisReply
	if json.Unmarshal(raw, &rep) != nil {
		return nil, fmt.Errorf("the database sent an answer that could not be read (status %d)", resp.StatusCode)
	}
	if rep.Error != "" {
		return nil, fmt.Errorf("the database refused the request: %s", rep.Error)
	}
	if resp.StatusCode == http.StatusUnauthorized {
		return nil, fmt.Errorf("the database did not accept the token")
	}
	return rep.Result, nil
}

// getString returns the string stored at key, and whether it exists.
func (r *redisClient) getString(key string) (string, bool, error) {
	res, err := r.do("GET", key)
	if err != nil {
		return "", false, err
	}
	if len(res) == 0 || string(res) == "null" {
		return "", false, nil
	}
	var s string
	if err := json.Unmarshal(res, &s); err != nil {
		return "", false, fmt.Errorf("the database sent an unexpected value")
	}
	return s, true, nil
}

func (r *redisClient) setString(key, value string, ttlSeconds int) error {
	if ttlSeconds > 0 {
		_, err := r.do("SET", key, value, "EX", ttlSeconds)
		return err
	}
	_, err := r.do("SET", key, value)
	return err
}

// casScript replaces the database only if nobody else changed it since we read it. The version is a random
// string that is replaced on every save. watchlog-cas
const casScript = `-- watchlog-cas
local cur = redis.call('GET', KEYS[2])
if (cur == false and ARGV[1] == '') or cur == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2])
  redis.call('SET', KEYS[2], ARGV[3])
  return 1
end
return 0`

// compareAndSet stores blob under dbKey when the version key still holds expected ("" for a database that does
// not exist yet), and reports whether it did.
func (r *redisClient) compareAndSet(dbKey, verKey, expected, blob, next string) (bool, error) {
	res, err := r.do("EVAL", casScript, 2, dbKey, verKey, expected, blob, next)
	if err != nil {
		return false, err
	}
	return strings.TrimSpace(string(res)) == "1", nil
}
