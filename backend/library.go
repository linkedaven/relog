package backend

import (
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const maxEntriesPerUser = 10000

var statusList = []string{"completed", "watching", "planned", "on_hold", "dropped"}

func validStatus(s string) bool {
	for _, x := range statusList {
		if s == x {
			return true
		}
	}
	return false
}

func validKind(s string) bool { return s == "movie" || s == "series" || s == "anime" }

// manualInput is a title that is typed in by hand because no site has it.
type manualInput struct {
	Kind     string   `json:"kind"`
	Title    string   `json:"title"`
	Year     int      `json:"year"`
	Episodes int      `json:"episodes"`
	Runtime  int      `json:"runtime"`
	Genres   []string `json:"genres"`
}

// entryInput is the body of a create or an update. A missing field means "leave as it is".
type entryInput struct {
	Key        *string      `json:"key"`
	Manual     *manualInput `json:"manual"`
	Status     *string      `json:"status"`
	StartedOn  *string      `json:"startedOn"`
	FinishedOn *string      `json:"finishedOn"`
	Rating     *int         `json:"rating"`
	Notes      *string      `json:"notes"`
	Tags       *[]string    `json:"tags"`
	Favourite  *bool        `json:"favourite"`
	Rewatches  *int         `json:"rewatches"`
	Progress   *int         `json:"progress"`
	Season     *int         `json:"season"`
}

func (a *App) allowedImage(raw string) bool {
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return false
	}
	if base, err := url.Parse(a.Cfg.TMDBImageBase); err == nil && u.Host == base.Host {
		return true
	}
	return u.Host == "anilist.co" || strings.HasSuffix(u.Host, ".anilist.co")
}

func cleanTags(in []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, t := range in {
		t = strings.ToLower(cleanText(t, 30))
		if t == "" || seen[t] || len(out) >= 20 {
			continue
		}
		seen[t] = true
		out = append(out, t)
	}
	return out
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func cleanList(in []string, n, max int) []string {
	out := []string{}
	for _, s := range in {
		if s = cleanText(s, max); s != "" && len(out) < n {
			out = append(out, s)
		}
	}
	return out
}

// sanitize checks and tidies an entry, whatever it came from. It returns the first problem as a message.
func (a *App) sanitize(e *Entry) error {
	if !validStatus(e.Status) {
		return fail(http.StatusBadRequest, "The status must be one of: completed, watching, planned, on_hold, dropped.")
	}
	if !validDate(e.StartedOn) || !validDate(e.FinishedOn) {
		return fail(http.StatusBadRequest, "Dates are written like 2026-03-27 and cannot be in the future.")
	}
	if e.StartedOn != "" && e.FinishedOn != "" && e.FinishedOn < e.StartedOn {
		return fail(http.StatusBadRequest, "The finish date cannot be before the start date.")
	}
	t := &e.Title
	t.Title = cleanText(t.Title, 200)
	if t.Title == "" {
		return fail(http.StatusBadRequest, "A title needs a name.")
	}
	if !validKind(t.Kind) {
		return fail(http.StatusBadRequest, "The type must be movie, series or anime.")
	}
	t.Original = cleanText(t.Original, 200)
	t.Synopsis = cleanText(t.Synopsis, 3000)
	t.Genres = cleanList(t.Genres, 12, 40)
	t.Cast, t.Makers = cleanList(t.Cast, 12, 80), cleanList(t.Makers, 8, 80)
	t.Related = cleanList(t.Related, 40, 40)
	if !a.allowedImage(t.Poster) {
		t.Poster = ""
	}
	if !a.allowedImage(t.Backdrop) {
		t.Backdrop = ""
	}
	t.Homepage, t.SourceURL = safeURL(t.Homepage), safeURL(t.SourceURL)
	t.Year = clampInt(t.Year, 0, 2200)
	t.Runtime, t.Episodes, t.Seasons = clampInt(t.Runtime, 0, 2000), clampInt(t.Episodes, 0, 20000), clampInt(t.Seasons, 0, 500)
	e.Rating = clampInt(e.Rating, 0, 10)
	e.Notes = cleanText(e.Notes, 5000)
	e.Tags = cleanTags(e.Tags)
	e.Rewatches = clampInt(e.Rewatches, 0, 999)
	e.Season = clampInt(e.Season, 0, 500)
	e.Progress = clampInt(e.Progress, 0, 20000)
	if t.Episodes > 0 && e.Progress > t.Episodes {
		e.Progress = t.Episodes
	}
	if e.Status == "completed" {
		if t.Episodes > 0 {
			e.Progress = t.Episodes
		}
		if e.FinishedOn == "" {
			e.FinishedOn = today()
		}
	} else if e.Status == "planned" {
		e.Progress, e.FinishedOn = 0, ""
	}
	return nil
}

func normTitle(t Title) string {
	return t.Kind + "|" + strings.ToLower(strings.Join(strings.Fields(t.Title), " ")) + "|" + itoa(t.Year)
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}

func finishedStatus(s string) bool {
	switch strings.ToLower(s) {
	case "finished", "ended", "released", "canceled", "cancelled":
		return true
	}
	return false
}

// apply copies the fields that were sent onto the entry.
func apply(e *Entry, in *entryInput) {
	if in.Status != nil {
		e.Status = *in.Status
	}
	if in.StartedOn != nil {
		e.StartedOn = *in.StartedOn
	}
	if in.FinishedOn != nil {
		e.FinishedOn = *in.FinishedOn
	}
	if in.Rating != nil {
		e.Rating = *in.Rating
	}
	if in.Notes != nil {
		e.Notes = *in.Notes
	}
	if in.Tags != nil {
		e.Tags = *in.Tags
	}
	if in.Favourite != nil {
		e.Favourite = *in.Favourite
	}
	if in.Rewatches != nil {
		e.Rewatches = *in.Rewatches
	}
	if in.Progress != nil {
		e.Progress = *in.Progress
	}
	if in.Season != nil {
		e.Season = *in.Season
	}
}

// ---------------------------------------------------------------- franchises

type franchiseInfo struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Count int    `json:"count"`
}

type entryOut struct {
	Entry
	Franchise *franchiseInfo `json:"franchise,omitempty"`
}

// franchises groups entries that belong together: same TMDB collection, or linked as prequel, sequel, spin-off
// and so on by AniList. Only groups of two or more are returned, keyed by entry id.
func franchises(entries []Entry) map[string]*franchiseInfo {
	parent := make([]int, len(entries))
	for i := range parent {
		parent[i] = i
	}
	var find func(int) int
	find = func(x int) int {
		for parent[x] != x {
			parent[x] = parent[parent[x]]
			x = parent[x]
		}
		return x
	}
	union := func(a, b int) {
		if ra, rb := find(a), find(b); ra != rb {
			parent[rb] = ra
		}
	}
	byKey := map[string]int{}
	byFranchise := map[string]int{}
	for i, e := range entries {
		byKey[e.Key] = i
		if id := e.Title.FranchiseID; id != "" {
			if j, ok := byFranchise[id]; ok {
				union(i, j)
			} else {
				byFranchise[id] = i
			}
		}
	}
	for i, e := range entries {
		for _, r := range e.Title.Related {
			if j, ok := byKey[r]; ok {
				union(i, j)
			}
		}
	}
	groups := map[int][]int{}
	for i := range entries {
		groups[find(i)] = append(groups[find(i)], i)
	}
	out := map[string]*franchiseInfo{}
	for _, members := range groups {
		if len(members) < 2 {
			continue
		}
		first, name, minKey := members[0], "", entries[members[0]].Key
		for _, m := range members {
			t := entries[m].Title
			if name == "" && t.FranchiseName != "" {
				name = t.FranchiseName
			}
			f := entries[first].Title
			if (t.Year != 0 && (f.Year == 0 || t.Year < f.Year)) || (t.Year == f.Year && t.Title < f.Title) {
				first = m
			}
			if entries[m].Key < minKey {
				minKey = entries[m].Key
			}
		}
		if name == "" {
			name = entries[first].Title.Title
		}
		info := &franchiseInfo{ID: "f:" + minKey, Name: name, Count: len(members)}
		for _, m := range members {
			out[entries[m].ID] = info
		}
	}
	return out
}

func (a *App) entriesOf(user string) []Entry {
	var out []Entry
	a.Store.Read(func(d *DB) {
		for _, e := range d.userEntries(user) {
			out = append(out, *e)
		}
	})
	return out
}

func withFranchise(entries []Entry) []entryOut {
	f := franchises(entries)
	out := make([]entryOut, len(entries))
	for i, e := range entries {
		out[i] = entryOut{Entry: e, Franchise: f[e.ID]}
	}
	return out
}

// ---------------------------------------------------------------- list

type facet struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

func sortedFacets(m map[string]int) []facet {
	out := make([]facet, 0, len(m))
	for k, v := range m {
		out = append(out, facet{k, v})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].Name < out[j].Name
	})
	return out
}

func (c *Ctx) libraryList() error {
	all := c.App.entriesOf(c.User.Username)
	q := strings.ToLower(c.Q("q"))
	status, kind, genre, tag := c.Q("status"), c.Q("kind"), c.Q("genre"), strings.ToLower(c.Q("tag"))
	year := atoiSafe(c.Q("year"))
	fav := c.Q("favourite") == "1"

	facets := struct {
		Genres []facet        `json:"genres"`
		Tags   []facet        `json:"tags"`
		Years  []int          `json:"years"`
		Status map[string]int `json:"status"`
		Kinds  map[string]int `json:"kinds"`
	}{Status: map[string]int{}, Kinds: map[string]int{}}
	genres, tags, years := map[string]int{}, map[string]int{}, map[int]bool{}
	for _, e := range all {
		facets.Status[e.Status]++
		facets.Kinds[e.Title.Kind]++
		for _, g := range e.Title.Genres {
			genres[g]++
		}
		for _, t := range e.Tags {
			tags[t]++
		}
		if e.Title.Year > 0 {
			years[e.Title.Year] = true
		}
	}
	facets.Genres, facets.Tags = sortedFacets(genres), sortedFacets(tags)
	facets.Years = []int{}
	for y := range years {
		facets.Years = append(facets.Years, y)
	}
	sort.Sort(sort.Reverse(sort.IntSlice(facets.Years)))

	keep := all[:0:0]
	for _, e := range all {
		if status != "" && e.Status != status {
			continue
		}
		if kind != "" && e.Title.Kind != kind {
			continue
		}
		if fav && !e.Favourite {
			continue
		}
		if year != 0 && e.Title.Year != year {
			continue
		}
		if genre != "" && !containsFold(e.Title.Genres, genre) {
			continue
		}
		if tag != "" && !containsFold(e.Tags, tag) {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(e.Title.Title+" "+e.Title.Original+" "+strings.Join(e.Tags, " ")), q) {
			continue
		}
		keep = append(keep, e)
	}

	less := map[string]func(a, b *Entry) bool{
		"updated":  func(a, b *Entry) bool { return a.Updated > b.Updated },
		"added":    func(a, b *Entry) bool { return a.Added > b.Added },
		"finished": func(a, b *Entry) bool { return a.FinishedOn > b.FinishedOn },
		"title":    func(a, b *Entry) bool { return strings.ToLower(a.Title.Title) < strings.ToLower(b.Title.Title) },
		"rating":   func(a, b *Entry) bool { return a.Rating > b.Rating },
		"official": func(a, b *Entry) bool { return a.Title.Rating > b.Title.Rating },
		"year":     func(a, b *Entry) bool { return a.Title.Year > b.Title.Year },
	}
	cmp := less[c.Q("sort")]
	if cmp == nil {
		cmp = less["updated"]
	}
	sort.SliceStable(keep, func(i, j int) bool {
		if cmp(&keep[i], &keep[j]) {
			return true
		}
		if cmp(&keep[j], &keep[i]) {
			return false
		}
		return keep[i].Title.Title < keep[j].Title.Title
	})
	// franchises are worked out over the whole library, so a group is the same whatever the filter shows
	fr := franchises(all)
	out := make([]entryOut, len(keep))
	for i, e := range keep {
		out[i] = entryOut{Entry: e, Franchise: fr[e.ID]}
	}
	return c.OK(map[string]interface{}{"entries": out, "total": len(all), "shown": len(out), "facets": facets})
}

func containsFold(list []string, want string) bool {
	for _, s := range list {
		if strings.EqualFold(s, want) {
			return true
		}
	}
	return false
}

func atoiSafe(s string) int {
	n := 0
	for _, r := range s {
		if r < '0' || r > '9' || n > 1e8 {
			return 0
		}
		n = n*10 + int(r-'0')
	}
	return n
}

// ---------------------------------------------------------------- create, read, update, delete

func (c *Ctx) libraryAdd() error {
	var in entryInput
	if err := c.Body(&in, 64<<10); err != nil {
		return err
	}
	a := c.App
	var title Title
	switch {
	case in.Key != nil && *in.Key != "":
		var stale bool
		var err error
		title, stale, err = a.Prov.Details(c.R.Context(), *in.Key, false)
		_ = stale
		if err != nil {
			return err
		}
	case in.Manual != nil:
		m := in.Manual
		if !validKind(m.Kind) {
			return fail(http.StatusBadRequest, "Choose a type: movie, series or anime.")
		}
		name := cleanText(m.Title, 200)
		if name == "" {
			return fail(http.StatusBadRequest, "A title needs a name.")
		}
		if m.Year != 0 && (m.Year < 1870 || m.Year > 2100) {
			return fail(http.StatusBadRequest, "That year does not look right.")
		}
		title = Title{Key: "manual:" + randomHex(6), Source: "manual", Kind: m.Kind, Title: name, Year: m.Year,
			Episodes: m.Episodes, Runtime: m.Runtime, Genres: m.Genres, Detailed: true}
		if m.Kind == "movie" {
			title.Episodes = 1
		}
	default:
		return fail(http.StatusBadRequest, "Send either a title key or a manual title.")
	}

	now := time.Now().UTC().Format(time.RFC3339)
	e := &Entry{ID: randomHex(6), User: c.User.Username, Key: title.Key, Title: title, Status: "completed", Tags: []string{}, Added: now, Updated: now}
	if in.Status == nil {
		s := "completed"
		in.Status = &s
	}
	apply(e, &in)
	if err := a.sanitize(e); err != nil {
		return err
	}
	var existing *Entry
	err := a.Store.Write(func(d *DB) error {
		n := 0
		for _, x := range d.Entries {
			if x.User != e.User {
				continue
			}
			n++
			if x.Key == e.Key || normTitle(x.Title) == normTitle(e.Title) {
				cp := *x
				existing = &cp
				return nil
			}
		}
		if n >= maxEntriesPerUser {
			return fail(http.StatusBadRequest, "A library can hold %d titles.", maxEntriesPerUser)
		}
		d.Entries[e.ID] = e
		return nil
	})
	if err != nil {
		return err
	}
	if existing != nil {
		resp := &apiError{Code: http.StatusConflict, Msg: "\"" + existing.Title.Title + "\" is already in your library.", Extra: map[string]interface{}{"existing": existing}}
		return resp
	}
	return c.JSON(http.StatusCreated, map[string]interface{}{"entry": e})
}

func (c *Ctx) libraryGet() error {
	id := c.R.PathValue("id")
	var out *Entry
	c.App.Store.Read(func(d *DB) {
		if e := d.Entries[id]; e != nil && e.User == c.User.Username {
			cp := *e
			out = &cp
		}
	})
	if out == nil {
		return fail(http.StatusNotFound, "That title is not in your library.")
	}
	return c.OK(map[string]interface{}{"entry": out})
}

func (c *Ctx) libraryUpdate() error {
	id := c.R.PathValue("id")
	var in entryInput
	if err := c.Body(&in, 64<<10); err != nil {
		return err
	}
	var out Entry
	err := c.App.Store.Write(func(d *DB) error {
		e := d.Entries[id]
		if e == nil || e.User != c.User.Username {
			return fail(http.StatusNotFound, "That title is not in your library.")
		}
		next := *e
		prevStatus := next.Status
		apply(&next, &in)
		if in.Status != nil && *in.Status == "completed" && prevStatus != "completed" && in.FinishedOn == nil {
			next.FinishedOn = today()
		}
		if in.Status != nil && *in.Status == "watching" && prevStatus == "planned" && next.StartedOn == "" {
			next.StartedOn = today()
		}
		// the last episode of a series that has ended makes it completed
		if in.Progress != nil && in.Status == nil && next.Status == "watching" && next.Title.Episodes > 0 &&
			next.Progress >= next.Title.Episodes && finishedStatus(next.Title.Status) {
			next.Status = "completed"
			next.FinishedOn = today()
		}
		if err := c.App.sanitize(&next); err != nil {
			return err
		}
		next.Updated = time.Now().UTC().Format(time.RFC3339)
		*e = next
		out = next
		return nil
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]interface{}{"entry": out})
}

func (c *Ctx) libraryDelete() error {
	id := c.R.PathValue("id")
	err := c.App.Store.Write(func(d *DB) error {
		e := d.Entries[id]
		if e == nil || e.User != c.User.Username {
			return fail(http.StatusNotFound, "That title is not in your library.")
		}
		delete(d.Entries, id)
		return nil
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]bool{"ok": true})
}

// libraryRefresh fetches the title again from its site and replaces the saved copy.
func (c *Ctx) libraryRefresh() error {
	id := c.R.PathValue("id")
	var key string
	c.App.Store.Read(func(d *DB) {
		if e := d.Entries[id]; e != nil && e.User == c.User.Username {
			key = e.Key
		}
	})
	if key == "" {
		return fail(http.StatusNotFound, "That title is not in your library.")
	}
	if strings.HasPrefix(key, "manual:") {
		return fail(http.StatusBadRequest, "A title you typed in by hand has no site to refresh from.")
	}
	t, _, err := c.App.Prov.Details(c.R.Context(), key, true)
	if err != nil {
		return err
	}
	var out Entry
	err = c.App.Store.Write(func(d *DB) error {
		e := d.Entries[id]
		if e == nil || e.User != c.User.Username {
			return fail(http.StatusNotFound, "That title is not in your library.")
		}
		next := *e
		next.Title = t
		if err := c.App.sanitize(&next); err != nil {
			return err
		}
		next.Updated = time.Now().UTC().Format(time.RFC3339)
		*e = next
		out = next
		return nil
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]interface{}{"entry": out})
}

// inLibrary tells search results and detail pages which titles the user already has.
func (a *App) inLibrary(user string) map[string]string {
	m := map[string]string{}
	a.Store.Read(func(d *DB) {
		for _, e := range d.Entries {
			if e.User == user {
				m[e.Key] = e.ID
			}
		}
	})
	return m
}

func truncRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}
