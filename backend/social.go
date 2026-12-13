package backend

import (
	"math"
	"net/http"
	"sort"
	"strings"
	"time"
)

type person struct {
	Username string `json:"username"`
	Display  string `json:"display"`
	Since    string `json:"since,omitempty"`
}

func personOf(u *User) person { return person{Username: u.Username, Display: u.Display} }

// canSee says whether a viewer (possibly nobody) may see an owner's library.
func canSee(d *DB, viewer string, owner *User) bool {
	if viewer == owner.Username || owner.Visibility == "public" {
		return true
	}
	return owner.Visibility == "friends" && viewer != "" && d.areFriends(viewer, owner.Username)
}

func relation(d *DB, viewer, other string) string {
	if viewer == "" {
		return "none"
	}
	if viewer == other {
		return "self"
	}
	f := d.friendship(viewer, other)
	switch {
	case f == nil:
		return "none"
	case f.Status == "accepted":
		return "friends"
	case f.From == viewer:
		return "outgoing"
	default:
		return "incoming"
	}
}

func (c *Ctx) viewerName() string {
	if c.User != nil {
		return c.User.Username
	}
	return ""
}

func (c *Ctx) userSearch() error {
	q := strings.ToLower(cleanText(c.Q("q"), 30))
	out := []person{}
	if len(q) >= 2 {
		c.App.Store.Read(func(d *DB) {
			for _, u := range d.Users {
				if u.Username == c.User.Username {
					continue
				}
				if strings.HasPrefix(u.Username, q) || strings.Contains(strings.ToLower(u.Display), q) {
					out = append(out, personOf(u))
				}
			}
		})
		sort.Slice(out, func(i, j int) bool { return out[i].Username < out[j].Username })
		if len(out) > 10 {
			out = out[:10]
		}
	}
	return c.OK(map[string]interface{}{"users": out})
}

func (c *Ctx) profile() error {
	name := strings.ToLower(c.R.PathValue("name"))
	var (
		owner   *User
		visible bool
		rel     string
		friends int
		entries []Entry
	)
	c.App.Store.Read(func(d *DB) {
		u := d.Users[name]
		if u == nil {
			return
		}
		cp := *u
		owner = &cp
		rel = relation(d, c.viewerName(), name)
		visible = canSee(d, c.viewerName(), u)
		for _, f := range d.Friends {
			if f.Status == "accepted" && (f.From == name || f.To == name) {
				friends++
			}
		}
		if visible {
			for _, e := range d.userEntries(name) {
				entries = append(entries, *e)
			}
		}
	})
	if owner == nil {
		return fail(http.StatusNotFound, "There is no one called %q.", name)
	}
	out := map[string]interface{}{
		"user":     map[string]interface{}{"username": owner.Username, "display": owner.Display, "bio": owner.Bio, "created": owner.Created, "visibility": owner.Visibility},
		"relation": rel, "visible": visible, "friends": friends,
	}
	if visible {
		st := computeStats(entries, 0)
		favs, recent := []miniEntry{}, []miniEntry{}
		sort.Slice(entries, func(i, j int) bool { return entries[i].FinishedOn > entries[j].FinishedOn })
		for _, e := range entries {
			m := mini(e)
			m.ID = ""
			if e.Favourite && len(favs) < 12 {
				favs = append(favs, m)
			}
			if e.Status == "completed" && len(recent) < 12 {
				recent = append(recent, m)
			}
		}
		out["summary"] = map[string]interface{}{"titles": st.Titles, "hours": st.Hours, "avgRating": st.AvgRating, "genres": firstGenres(st.Genres, 5), "byKind": st.ByKind, "total": len(entries)}
		out["favourites"], out["recent"] = favs, recent
	}
	return c.OK(out)
}

func firstGenres(g []genreStat, n int) []genreStat {
	if len(g) > n {
		return g[:n]
	}
	return g
}

// ---------------------------------------------------------------- friends

func (c *Ctx) friendsList() error {
	me := c.User.Username
	friends, incoming, outgoing := []person{}, []person{}, []person{}
	c.App.Store.Read(func(d *DB) {
		for _, f := range d.Friends {
			other := f.To
			if f.To == me {
				other = f.From
			} else if f.From != me {
				continue
			}
			u := d.Users[other]
			if u == nil {
				continue
			}
			p := personOf(u)
			p.Since = f.Created
			switch {
			case f.Status == "accepted":
				friends = append(friends, p)
			case f.From == me:
				outgoing = append(outgoing, p)
			default:
				incoming = append(incoming, p)
			}
		}
	})
	for _, l := range [][]person{friends, incoming, outgoing} {
		l := l
		sort.Slice(l, func(i, j int) bool { return l[i].Username < l[j].Username })
	}
	return c.OK(map[string]interface{}{"friends": friends, "incoming": incoming, "outgoing": outgoing})
}

func (c *Ctx) friendRequest() error {
	var in struct {
		Username string `json:"username"`
	}
	if err := c.Body(&in, 4<<10); err != nil {
		return err
	}
	me, other := c.User.Username, strings.ToLower(strings.TrimSpace(in.Username))
	if other == me {
		return fail(http.StatusBadRequest, "You cannot add yourself.")
	}
	state := ""
	err := c.App.Store.Write(func(d *DB) error {
		if d.Users[other] == nil {
			return fail(http.StatusNotFound, "There is no one called %q.", other)
		}
		if f := d.friendship(me, other); f != nil {
			switch {
			case f.Status == "accepted":
				return fail(http.StatusConflict, "You are already friends.")
			case f.From == me:
				return fail(http.StatusConflict, "You already sent a request to %s.", other)
			default:
				f.Status = "accepted" // they asked first, so asking back is saying yes
				state = "friends"
				return nil
			}
		}
		pending := 0
		for _, f := range d.Friends {
			if f.From == me && f.Status == "pending" {
				pending++
			}
		}
		if pending >= 100 {
			return fail(http.StatusBadRequest, "You have 100 requests waiting. Wait for some answers first.")
		}
		d.Friends = append(d.Friends, &Friendship{From: me, To: other, Status: "pending", Created: today()})
		state = "outgoing"
		return nil
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]string{"relation": state})
}

func (c *Ctx) friendAccept() error {
	var in struct {
		Username string `json:"username"`
	}
	if err := c.Body(&in, 4<<10); err != nil {
		return err
	}
	me, other := c.User.Username, strings.ToLower(strings.TrimSpace(in.Username))
	err := c.App.Store.Write(func(d *DB) error {
		f := d.friendship(me, other)
		if f == nil || f.Status != "pending" || f.To != me {
			return fail(http.StatusNotFound, "There is no request from %s waiting.", other)
		}
		f.Status, f.Created = "accepted", today()
		return nil
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]string{"relation": "friends"})
}

// friendRemove removes a friend, declines a request, or cancels a request that you sent.
func (c *Ctx) friendRemove() error {
	me, other := c.User.Username, strings.ToLower(c.R.PathValue("name"))
	err := c.App.Store.Write(func(d *DB) error {
		for i, f := range d.Friends {
			if (f.From == me && f.To == other) || (f.From == other && f.To == me) {
				d.Friends = append(d.Friends[:i], d.Friends[i+1:]...)
				return nil
			}
		}
		return fail(http.StatusNotFound, "There is nothing to remove.")
	})
	if err != nil {
		return err
	}
	return c.OK(map[string]string{"relation": "none"})
}

// ---------------------------------------------------------------- comparing taste

type sharedTitle struct {
	Key    string `json:"key"`
	Title  string `json:"title"`
	Kind   string `json:"kind"`
	Year   int    `json:"year,omitempty"`
	Poster string `json:"poster,omitempty"`
	Mine   int    `json:"mine"`
	Theirs int    `json:"theirs"`
}

func genreVector(entries []Entry) map[string]float64 {
	v := map[string]float64{}
	for _, e := range entries {
		if e.Status == "planned" {
			continue
		}
		for _, g := range e.Title.Genres {
			v[g]++
		}
	}
	return v
}

func cosine(a, b map[string]float64) float64 {
	var dot, na, nb float64
	for k, x := range a {
		na += x * x
		dot += x * b[k]
	}
	for _, y := range b {
		nb += y * y
	}
	if na == 0 || nb == 0 {
		return 0
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

func (c *Ctx) compare() error {
	me, name := c.User.Username, strings.ToLower(c.R.PathValue("name"))
	if name == me {
		return fail(http.StatusBadRequest, "Pick someone else to compare with.")
	}
	var other *User
	var theirs []Entry
	var allowed bool
	c.App.Store.Read(func(d *DB) {
		u := d.Users[name]
		if u == nil {
			return
		}
		cp := *u
		other = &cp
		if allowed = canSee(d, me, u); allowed {
			for _, e := range d.userEntries(name) {
				theirs = append(theirs, *e)
			}
		}
	})
	if other == nil {
		return fail(http.StatusNotFound, "There is no one called %q.", name)
	}
	if !allowed {
		return fail(http.StatusForbidden, "%s keeps their library private. Become friends to compare.", other.Display)
	}
	mine := c.App.entriesOf(me)

	seen := func(e Entry) bool { return e.Status != "planned" }
	idx := func(list []Entry) map[string]Entry {
		m := map[string]Entry{}
		for _, e := range list {
			if seen(e) {
				m[e.Key] = e
				if _, dup := m[normTitle(e.Title)]; !dup {
					m[normTitle(e.Title)] = e
				}
			}
		}
		return m
	}
	myIdx, theirIdx := idx(mine), idx(theirs)

	shared := []sharedTitle{}
	sharedKeys := map[string]bool{}
	var diffSum float64
	bothRated := 0
	for _, e := range mine {
		if !seen(e) {
			continue
		}
		t, ok := theirIdx[e.Key]
		if !ok {
			t, ok = theirIdx[normTitle(e.Title)]
		}
		if !ok {
			continue
		}
		sharedKeys[e.Key], sharedKeys[t.Key] = true, true
		shared = append(shared, sharedTitle{Key: e.Key, Title: e.Title.Title, Kind: e.Title.Kind, Year: e.Title.Year, Poster: e.Title.Poster, Mine: e.Rating, Theirs: t.Rating})
		if e.Rating > 0 && t.Rating > 0 {
			diffSum += math.Abs(float64(e.Rating - t.Rating))
			bothRated++
		}
	}
	sort.Slice(shared, func(i, j int) bool { return strings.ToLower(shared[i].Title) < strings.ToLower(shared[j].Title) })

	genreMatch := cosine(genreVector(mine), genreVector(theirs))
	score := genreMatch
	var ratingMatch *float64
	if bothRated > 0 {
		rm := 1 - diffSum/float64(bothRated)/9
		ratingMatch = &rm
		if bothRated >= 3 {
			score = 0.5*genreMatch + 0.5*rm
		}
	}

	only := func(list []Entry, otherIdx map[string]Entry) (int, []miniEntry) {
		var rest []Entry
		for _, e := range list {
			if !seen(e) {
				continue
			}
			if _, ok := otherIdx[e.Key]; ok {
				continue
			}
			if _, ok := otherIdx[normTitle(e.Title)]; ok {
				continue
			}
			rest = append(rest, e)
		}
		sort.SliceStable(rest, func(i, j int) bool { return rest[i].Rating > rest[j].Rating })
		out := []miniEntry{}
		for i, e := range rest {
			if i >= 8 {
				break
			}
			m := mini(e)
			m.ID = ""
			out = append(out, m)
		}
		return len(rest), out
	}
	nMine, onlyMine := only(mine, theirIdx)
	nTheirs, onlyTheirs := only(theirs, myIdx)

	common := []string{}
	mv, tv := genreVector(mine), genreVector(theirs)
	type gs struct {
		g string
		w float64
	}
	var gl []gs
	for g, x := range mv {
		if y, ok := tv[g]; ok {
			gl = append(gl, gs{g, math.Min(x, y)})
		}
	}
	sort.Slice(gl, func(i, j int) bool {
		if gl[i].w != gl[j].w {
			return gl[i].w > gl[j].w
		}
		return gl[i].g < gl[j].g
	})
	for i, x := range gl {
		if i >= 5 {
			break
		}
		common = append(common, x.g)
	}

	return c.OK(map[string]interface{}{
		"other":        personOf(other),
		"shared":       shared,
		"onlyMine":     map[string]interface{}{"count": nMine, "sample": onlyMine},
		"onlyTheirs":   map[string]interface{}{"count": nTheirs, "sample": onlyTheirs},
		"genreMatch":   math.Round(genreMatch * 100),
		"ratingMatch":  ratingMatchPercent(ratingMatch),
		"ratedBoth":    bothRated,
		"score":        math.Round(score * 100),
		"commonGenres": common,
		"generated":    time.Now().UTC().Format(time.RFC3339),
	})
}

func ratingMatchPercent(r *float64) interface{} {
	if r == nil {
		return nil
	}
	return math.Round(*r * 100)
}
