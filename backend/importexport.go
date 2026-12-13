package backend

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type exportFile struct {
	App      string  `json:"app"`
	Version  int     `json:"version"`
	Exported string  `json:"exported"`
	Entries  []Entry `json:"entries"`
}

var csvColumns = []string{"key", "kind", "title", "year", "status", "rating", "started_on", "finished_on", "rewatches", "progress",
	"season", "favourite", "tags", "notes", "genres", "runtime", "total_episodes"}

// csvSafe stops a spreadsheet from running a cell that starts like a formula.
func csvSafe(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

func csvUnsafe(s string) string {
	if len(s) > 1 && s[0] == '\'' && strings.ContainsRune("=+-@\t\r", rune(s[1])) {
		return s[1:]
	}
	return s
}

func (c *Ctx) export() error {
	entries := c.App.entriesOf(c.User.Username)
	format := c.Q("format")
	stamp := time.Now().Format("2006-01-02")
	switch format {
	case "csv":
		var buf bytes.Buffer
		buf.WriteString("\xef\xbb\xbf") // so that Excel reads it as UTF-8
		w := csv.NewWriter(&buf)
		w.Write(csvColumns)
		for _, e := range entries {
			t := e.Title
			w.Write([]string{
				e.Key, t.Kind, csvSafe(t.Title), itoaZero(t.Year), e.Status, itoaZero(e.Rating), e.StartedOn, e.FinishedOn,
				itoaZero(e.Rewatches), itoaZero(e.Progress), itoaZero(e.Season), boolStr(e.Favourite),
				csvSafe(strings.Join(e.Tags, ";")), csvSafe(e.Notes), csvSafe(strings.Join(t.Genres, ";")), itoaZero(t.Runtime), itoaZero(t.Episodes),
			})
		}
		w.Flush()
		c.W.Header().Set("Content-Type", "text/csv; charset=utf-8")
		c.W.Header().Set("Content-Disposition", `attachment; filename="watchlog-`+stamp+`.csv"`)
		_, err := c.W.Write(buf.Bytes())
		return err
	case "json", "":
		for i := range entries {
			entries[i].User = ""
		}
		if entries == nil {
			entries = []Entry{}
		}
		data, err := json.MarshalIndent(exportFile{App: "watchlog", Version: 1, Exported: time.Now().UTC().Format(time.RFC3339), Entries: entries}, "", "  ")
		if err != nil {
			return err
		}
		c.W.Header().Set("Content-Type", "application/json; charset=utf-8")
		c.W.Header().Set("Content-Disposition", `attachment; filename="watchlog-`+stamp+`.json"`)
		_, err = c.W.Write(append(data, '\n'))
		return err
	}
	return fail(http.StatusBadRequest, "The format is json or csv.")
}

func itoaZero(n int) string {
	if n == 0 {
		return ""
	}
	return strconv.Itoa(n)
}

func boolStr(b bool) string {
	if b {
		return "yes"
	}
	return ""
}

// ---------------------------------------------------------------- import

var statusAlias = map[string]string{
	"completed": "completed", "complete": "completed", "watched": "completed", "finished": "completed", "done": "completed", "seen": "completed",
	"watching": "watching", "current": "watching", "in progress": "watching", "currently watching": "watching",
	"planned": "planned", "plan to watch": "planned", "plan": "planned", "wishlist": "planned", "watchlist": "planned", "want to watch": "planned",
	"on_hold": "on_hold", "on hold": "on_hold", "hold": "on_hold", "paused": "on_hold",
	"dropped": "dropped", "drop": "dropped", "abandoned": "dropped",
}

var kindAlias = map[string]string{
	"movie": "movie", "film": "movie", "movies": "movie",
	"series": "series", "tv": "series", "show": "series", "tv show": "series", "web series": "series", "webseries": "series", "tv series": "series",
	"anime": "anime", "animation": "anime",
}

var dateLayouts = []string{"2006-01-02", "2006/01/02", "02/01/2006", "02-01-2006", "Jan 2, 2006", "2 Jan 2006"}

func parseDate(s string) (string, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", true
	}
	for _, l := range dateLayouts {
		if t, err := time.Parse(l, s); err == nil {
			return t.Format("2006-01-02"), true
		}
	}
	return "", false
}

func csvInt(s string) (int, bool) {
	s = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(s), "/10"))
	if s == "" {
		return 0, true
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || f < 0 || f > 100000 {
		return 0, false
	}
	return int(f + 0.5), true
}

func splitList(s string) []string {
	var out []string
	for _, p := range strings.FieldsFunc(s, func(r rune) bool { return r == ';' || r == '|' }) {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func keySource(key string) string {
	if i := strings.Index(key, ":"); i > 0 {
		return key[:i]
	}
	return "manual"
}

// entryFromCSV builds an entry from one row, or says what is wrong with it.
func entryFromCSV(col map[string]int, row []string) (Entry, error) {
	get := func(names ...string) string {
		for _, n := range names {
			if i, ok := col[n]; ok && i < len(row) {
				return strings.TrimSpace(row[i])
			}
		}
		return ""
	}
	var e Entry
	e.Key = get("key", "id")
	t := &e.Title
	t.Title = csvUnsafe(get("title", "name"))
	if t.Title == "" {
		return e, fmt.Errorf("there is no title")
	}
	kind, ok := kindAlias[strings.ToLower(get("kind", "type", "category"))]
	if !ok {
		return e, fmt.Errorf("the type %q is not movie, series or anime", get("kind", "type", "category"))
	}
	t.Kind = kind
	status := strings.ToLower(get("status", "list", "state"))
	if status == "" {
		status = "completed"
	}
	if e.Status, ok = statusAlias[status]; !ok {
		return e, fmt.Errorf("the status %q is not understood", status)
	}
	var good bool
	n := func(names ...string) int {
		v, okv := csvInt(get(names...))
		if !okv {
			good = false
		}
		return v
	}
	good = true
	t.Year, e.Rating = n("year", "release_year"), n("rating", "score", "my_rating")
	e.Rewatches, e.Progress, e.Season = n("rewatches", "rewatch"), n("progress", "episodes_watched"), n("season")
	t.Runtime, t.Episodes = n("runtime"), n("total_episodes", "episodes")
	if !good {
		return e, fmt.Errorf("a number column has a value that is not a number")
	}
	if e.Rating > 10 {
		return e, fmt.Errorf("the rating must be 0 to 10")
	}
	if e.FinishedOn, good = parseDate(get("finished_on", "finished", "date", "date_watched", "completed_on")); !good {
		return e, fmt.Errorf("the finish date %q is not a date", get("finished_on", "finished", "date", "date_watched", "completed_on"))
	}
	if e.StartedOn, good = parseDate(get("started_on", "started")); !good {
		return e, fmt.Errorf("the start date is not a date")
	}
	switch strings.ToLower(get("favourite", "favorite", "fav")) {
	case "yes", "y", "true", "1", "x", "♥":
		e.Favourite = true
	}
	e.Tags = splitList(csvUnsafe(get("tags")))
	e.Notes = csvUnsafe(get("notes", "review", "comment"))
	t.Genres = splitList(csvUnsafe(get("genres", "genre")))
	return e, nil
}

func (c *Ctx) importLibrary() error {
	a := c.App
	c.R.Body = http.MaxBytesReader(c.W, c.R.Body, 8<<20)
	body, err := io.ReadAll(c.R.Body)
	if err != nil {
		return fail(http.StatusRequestEntityTooLarge, "That file is too large (the limit is 8 MB).")
	}
	body = bytes.TrimPrefix(body, []byte("\xef\xbb\xbf"))
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 {
		return fail(http.StatusBadRequest, "The file is empty.")
	}
	format := c.Q("format")
	if format == "" {
		if trimmed[0] == '{' || trimmed[0] == '[' {
			format = "json"
		} else {
			format = "csv"
		}
	}
	overwrite := c.Q("overwrite") == "1"

	var candidates []Entry
	var problems []string
	switch format {
	case "json":
		var list []Entry
		var wrapped exportFile
		if trimmed[0] == '[' {
			err = json.Unmarshal(trimmed, &list)
		} else {
			if err = json.Unmarshal(trimmed, &wrapped); err == nil {
				list = wrapped.Entries
			}
		}
		if err != nil {
			return fail(http.StatusBadRequest, "That file is not a Watchlog JSON export.")
		}
		for i, e := range list {
			if e.Title.Title == "" {
				problems = append(problems, fmt.Sprintf("Item %d: there is no title.", i+1))
				continue
			}
			if e.Key == "" {
				e.Key = "manual:" + randomHex(6)
			}
			e.Title.Key = e.Key
			e.Title.Source = keySource(e.Key)
			if e.Status == "" {
				e.Status = "completed"
			}
			candidates = append(candidates, e)
		}
	case "csv":
		r := csv.NewReader(bytes.NewReader(body))
		r.FieldsPerRecord = -1
		r.LazyQuotes = true
		rows, err := r.ReadAll()
		if err != nil || len(rows) < 2 {
			return fail(http.StatusBadRequest, "That file is not a CSV with a header row and at least one title.")
		}
		col := map[string]int{}
		for i, h := range rows[0] {
			col[strings.ReplaceAll(strings.ToLower(strings.TrimSpace(h)), " ", "_")] = i
		}
		if _, ok := col["title"]; !ok {
			if _, ok := col["name"]; !ok {
				return fail(http.StatusBadRequest, "The CSV needs a header row with a \"title\" column.")
			}
		}
		for i, row := range rows[1:] {
			e, err := entryFromCSV(col, row)
			if err != nil {
				problems = append(problems, fmt.Sprintf("Row %d: %v.", i+2, err))
				continue
			}
			if e.Key == "" {
				e.Key = "manual:" + randomHex(6)
			}
			e.Title.Key, e.Title.Source = e.Key, keySource(e.Key)
			candidates = append(candidates, e)
		}
	default:
		return fail(http.StatusBadRequest, "The format is json or csv.")
	}
	if len(candidates) > 5000 {
		return fail(http.StatusBadRequest, "An import can hold 5000 titles at most.")
	}

	now := time.Now().UTC().Format(time.RFC3339)
	var valid []Entry
	for i, e := range candidates {
		e.ID, e.User, e.Added, e.Updated = randomHex(6), c.User.Username, now, now
		if e.Tags == nil {
			e.Tags = []string{}
		}
		if err := a.sanitize(&e); err != nil {
			problems = append(problems, fmt.Sprintf("Item %d (%s): %s", i+1, truncRunes(e.Title.Title, 40), err.Error()))
			continue
		}
		valid = append(valid, e)
	}

	added, updated, skipped := 0, 0, 0
	err = a.Store.Write(func(d *DB) error {
		byKey, byTitle, n := map[string]*Entry{}, map[string]*Entry{}, 0
		for _, x := range d.Entries {
			if x.User == c.User.Username {
				byKey[x.Key], byTitle[normTitle(x.Title)] = x, x
				n++
			}
		}
		for i := range valid {
			e := valid[i]
			ex := byKey[e.Key]
			if ex == nil {
				ex = byTitle[normTitle(e.Title)]
			}
			if ex != nil {
				if !overwrite {
					skipped++
					continue
				}
				e.ID, e.Added = ex.ID, ex.Added
				*ex = e
				updated++
				continue
			}
			if n >= maxEntriesPerUser {
				return fail(http.StatusBadRequest, "A library can hold %d titles.", maxEntriesPerUser)
			}
			d.Entries[e.ID] = &e
			byKey[e.Key], byTitle[normTitle(e.Title)] = &e, &e
			n++
			added++
		}
		return nil
	})
	if err != nil {
		return err
	}
	if len(problems) > 20 {
		problems = append(problems[:20], fmt.Sprintf("... and %d more.", len(problems)-20))
	}
	if problems == nil {
		problems = []string{}
	}
	return c.OK(map[string]interface{}{"added": added, "updated": updated, "skipped": skipped, "problems": problems, "read": len(candidates) + len(problems)})
}
