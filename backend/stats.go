package backend

import (
	"math"
	"sort"
	"strconv"
	"time"
)

// miniEntry is the short form of an entry, used in lists on the statistics page and on profiles.
type miniEntry struct {
	ID         string  `json:"id,omitempty"`
	Key        string  `json:"key"`
	Title      string  `json:"title"`
	Kind       string  `json:"kind"`
	Year       int     `json:"year,omitempty"`
	Poster     string  `json:"poster,omitempty"`
	Rating     int     `json:"rating"`
	FinishedOn string  `json:"finishedOn,omitempty"`
	Rewatches  int     `json:"rewatches,omitempty"`
	Hours      float64 `json:"hours,omitempty"`
}

func mini(e Entry) miniEntry {
	return miniEntry{ID: e.ID, Key: e.Key, Title: e.Title.Title, Kind: e.Title.Kind, Year: e.Title.Year, Poster: e.Title.Poster,
		Rating: e.Rating, FinishedOn: e.FinishedOn, Rewatches: e.Rewatches}
}

func defaultRuntime(kind string) int {
	switch kind {
	case "movie":
		return 100
	case "anime":
		return 24
	}
	return 45
}

// minutesWatched estimates the time spent on a completed title: the length of an episode, times the number of
// episodes, times the number of viewings. When a site does not know a length, a typical one is used and
// estimated is set.
func minutesWatched(e Entry) (minutes int, estimated bool) {
	rt := e.Title.Runtime
	if rt == 0 {
		rt, estimated = defaultRuntime(e.Title.Kind), true
	}
	eps := 1
	if e.Title.Kind != "movie" {
		switch {
		case e.Title.Episodes > 0:
			eps = e.Title.Episodes
		case e.Progress > 0:
			eps = e.Progress
		default:
			estimated = true
		}
	}
	return rt * eps * (1 + e.Rewatches), estimated
}

func hours(minutes int) float64 { return math.Round(float64(minutes)/6) / 10 }

type kindStat struct {
	Count int     `json:"count"`
	Hours float64 `json:"hours"`
}

type periodStat struct {
	Period string  `json:"period"`
	Count  int     `json:"count"`
	Hours  float64 `json:"hours"`
}

type genreStat struct {
	Name      string  `json:"name"`
	Count     int     `json:"count"`
	AvgRating float64 `json:"avgRating"`
}

type Stats struct {
	Year  int   `json:"year"`
	Years []int `json:"years"`

	Titles     int     `json:"titles"`
	Hours      float64 `json:"hours"`
	Episodes   int     `json:"episodes"`
	AvgRating  float64 `json:"avgRating"`
	Rated      int     `json:"rated"`
	Favourites int     `json:"favourites"`
	Rewatches  int     `json:"rewatches"`
	Estimated  bool    `json:"estimated"`

	ByStatus      map[string]int      `json:"byStatus"`
	ByKind        map[string]kindStat `json:"byKind"`
	ByYear        []periodStat        `json:"byYear"`
	ByMonth       []periodStat        `json:"byMonth"`
	Genres        []genreStat         `json:"genres"`
	Ratings       []int               `json:"ratings"` // index 0 is a rating of 1
	TopRated      []miniEntry         `json:"topRated"`
	MostRewatched []miniEntry         `json:"mostRewatched"`
	Longest       *miniEntry          `json:"longest"`
}

func finishedYear(e Entry) int {
	if len(e.FinishedOn) >= 4 {
		if y, err := strconv.Atoi(e.FinishedOn[:4]); err == nil {
			return y
		}
	}
	return 0
}

func computeStats(entries []Entry, year int) Stats {
	s := Stats{Year: year, Years: []int{}, ByStatus: map[string]int{}, ByKind: map[string]kindStat{}, ByYear: []periodStat{},
		ByMonth: []periodStat{}, Genres: []genreStat{}, Ratings: make([]int, 10), TopRated: []miniEntry{}, MostRewatched: []miniEntry{}}
	yearsSeen := map[int]bool{}
	yearAgg := map[int]*periodStat{}
	monthAgg := map[string]*periodStat{}
	genreAgg := map[string]*genreStat{}
	genreRated := map[string]int{}
	var scope []Entry
	var ratingSum, totalMinutes int

	for _, e := range entries {
		s.ByStatus[e.Status]++
		if e.Status != "completed" {
			continue
		}
		fy := finishedYear(e)
		mins, est := minutesWatched(e)
		if fy > 0 {
			yearsSeen[fy] = true
			ya := yearAgg[fy]
			if ya == nil {
				ya = &periodStat{Period: strconv.Itoa(fy)}
				yearAgg[fy] = ya
			}
			ya.Count++
			ya.Hours += float64(mins)
		}
		if e.FinishedOn != "" && len(e.FinishedOn) >= 7 {
			m := e.FinishedOn[:7]
			ma := monthAgg[m]
			if ma == nil {
				ma = &periodStat{Period: m}
				monthAgg[m] = ma
			}
			ma.Count++
			ma.Hours += float64(mins)
		}
		if year != 0 && fy != year {
			continue
		}
		scope = append(scope, e)
		s.Titles++
		totalMinutes += mins
		if est {
			s.Estimated = true
		}
		eps := 1
		if e.Title.Kind != "movie" {
			eps = e.Title.Episodes
			if eps == 0 {
				eps = e.Progress
			}
		}
		s.Episodes += eps * (1 + e.Rewatches)
		s.Rewatches += e.Rewatches
		if e.Favourite {
			s.Favourites++
		}
		ks := s.ByKind[e.Title.Kind]
		ks.Count++
		ks.Hours += float64(mins)
		s.ByKind[e.Title.Kind] = ks
		if e.Rating > 0 {
			s.Rated++
			ratingSum += e.Rating
			s.Ratings[e.Rating-1]++
		}
		for _, g := range e.Title.Genres {
			ga := genreAgg[g]
			if ga == nil {
				ga = &genreStat{Name: g}
				genreAgg[g] = ga
			}
			ga.Count++
			if e.Rating > 0 {
				ga.AvgRating += float64(e.Rating)
				genreRated[g]++
			}
		}
	}

	s.Hours = hours(totalMinutes)
	if s.Rated > 0 {
		s.AvgRating = math.Round(float64(ratingSum)/float64(s.Rated)*10) / 10
	}
	for k, v := range s.ByKind {
		v.Hours = hours(int(v.Hours))
		s.ByKind[k] = v
	}
	for y := range yearsSeen {
		s.Years = append(s.Years, y)
	}
	sort.Sort(sort.Reverse(sort.IntSlice(s.Years)))
	ys := make([]int, 0, len(yearAgg))
	for y := range yearAgg {
		ys = append(ys, y)
	}
	sort.Ints(ys)
	for _, y := range ys {
		p := *yearAgg[y]
		p.Hours = hours(int(p.Hours))
		s.ByYear = append(s.ByYear, p)
	}

	// twelve months: the chosen year, or the last twelve months
	var months []string
	if year != 0 {
		for m := 1; m <= 12; m++ {
			months = append(months, strconv.Itoa(year)+"-"+twoDigits(m))
		}
	} else {
		now := time.Now()
		for i := 11; i >= 0; i-- {
			months = append(months, now.AddDate(0, -i, 0).Format("2006-01"))
		}
	}
	for _, m := range months {
		p := periodStat{Period: m}
		if a := monthAgg[m]; a != nil {
			p.Count, p.Hours = a.Count, hours(int(a.Hours))
		}
		s.ByMonth = append(s.ByMonth, p)
	}

	for g, ga := range genreAgg {
		if n := genreRated[g]; n > 0 {
			ga.AvgRating = math.Round(ga.AvgRating/float64(n)*10) / 10
		} else {
			ga.AvgRating = 0
		}
		s.Genres = append(s.Genres, *ga)
	}
	sort.Slice(s.Genres, func(i, j int) bool {
		if s.Genres[i].Count != s.Genres[j].Count {
			return s.Genres[i].Count > s.Genres[j].Count
		}
		return s.Genres[i].Name < s.Genres[j].Name
	})
	if len(s.Genres) > 10 {
		s.Genres = s.Genres[:10]
	}

	sort.SliceStable(scope, func(i, j int) bool {
		if scope[i].Rating != scope[j].Rating {
			return scope[i].Rating > scope[j].Rating
		}
		return scope[i].Title.Rating > scope[j].Title.Rating
	})
	for _, e := range scope {
		if e.Rating > 0 && len(s.TopRated) < 5 {
			s.TopRated = append(s.TopRated, mini(e))
		}
	}
	sort.SliceStable(scope, func(i, j int) bool { return scope[i].Rewatches > scope[j].Rewatches })
	for _, e := range scope {
		if e.Rewatches > 0 && len(s.MostRewatched) < 3 {
			s.MostRewatched = append(s.MostRewatched, mini(e))
		}
	}
	best := -1
	for _, e := range scope { // the longest single title, counting one viewing
		m, _ := minutesWatched(e)
		m /= 1 + e.Rewatches
		if m > best {
			best = m
			x := mini(e)
			x.Hours = hours(m)
			s.Longest = &x
		}
	}
	return s
}

func twoDigits(n int) string {
	if n < 10 {
		return "0" + strconv.Itoa(n)
	}
	return strconv.Itoa(n)
}

func (c *Ctx) stats() error {
	year := atoiSafe(c.Q("year"))
	return c.OK(computeStats(c.App.entriesOf(c.User.Username), year))
}

type monthGroup struct {
	Month   string      `json:"month"`
	Hours   float64     `json:"hours"`
	Entries []miniEntry `json:"entries"`
}

func (c *Ctx) timeline() error {
	entries := c.App.entriesOf(c.User.Username)
	groups := map[string]*monthGroup{}
	undated := 0
	for _, e := range entries {
		if e.Status != "completed" {
			continue
		}
		if len(e.FinishedOn) < 7 {
			undated++
			continue
		}
		m := e.FinishedOn[:7]
		g := groups[m]
		if g == nil {
			g = &monthGroup{Month: m}
			groups[m] = g
		}
		mins, _ := minutesWatched(e)
		x := mini(e)
		x.Hours = hours(mins)
		g.Entries = append(g.Entries, x)
	}
	out := make([]*monthGroup, 0, len(groups))
	for _, g := range groups {
		sort.Slice(g.Entries, func(i, j int) bool { return g.Entries[i].FinishedOn > g.Entries[j].FinishedOn })
		total := 0.0
		for _, x := range g.Entries {
			total += x.Hours
		}
		g.Hours = math.Round(total*10) / 10
		out = append(out, g)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Month > out[j].Month })
	return c.OK(map[string]interface{}{"months": out, "undated": undated})
}
