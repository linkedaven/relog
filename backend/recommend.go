package backend

import (
	"sort"
	"strings"
	"sync"
)

type recommendation struct {
	Title   Title    `json:"title"`
	Because []string `json:"because"`
	Score   float64  `json:"score"`
}

// recommendations looks up "similar titles" for the things you rated highly (or marked as favourites) and ranks
// the titles that several of them point to.
func (c *Ctx) recommendations() error {
	entries := c.App.entriesOf(c.User.Username)
	have := map[string]bool{}
	for _, e := range entries {
		have[e.Key] = true
		have[normTitle(e.Title)] = true
	}
	var seeds []Entry
	for _, e := range entries {
		if e.Source() == "manual" || e.Status == "planned" {
			continue
		}
		if e.Favourite || e.Rating >= 8 {
			seeds = append(seeds, e)
		}
	}
	if len(seeds) == 0 {
		return c.OK(map[string]interface{}{"recommendations": []recommendation{}, "seeds": 0, "warnings": []string{},
			"message": "Rate some titles 8 or higher, or mark favourites, and recommendations will appear here."})
	}
	sort.SliceStable(seeds, func(i, j int) bool {
		if seeds[i].Favourite != seeds[j].Favourite {
			return seeds[i].Favourite
		}
		if seeds[i].Rating != seeds[j].Rating {
			return seeds[i].Rating > seeds[j].Rating
		}
		return seeds[i].FinishedOn > seeds[j].FinishedOn
	})
	if len(seeds) > 8 {
		seeds = seeds[:8]
	}

	type result struct {
		seed Entry
		list []Title
		err  error
	}
	results := make([]result, len(seeds))
	var wg sync.WaitGroup
	sem := make(chan struct{}, 3)
	for i, s := range seeds {
		wg.Add(1)
		go func(i int, s Entry) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			list, err := c.App.Prov.Similar(c.R.Context(), s.Key)
			results[i] = result{s, list, err}
		}(i, s)
	}
	wg.Wait()

	agg := map[string]*recommendation{}
	var warnings []string
	seenWarn := map[string]bool{}
	for _, r := range results {
		if r.err != nil {
			if !seenWarn[r.err.Error()] {
				seenWarn[r.err.Error()] = true
				warnings = append(warnings, r.err.Error())
			}
			continue
		}
		weight := float64(r.seed.Rating) / 10
		if r.seed.Favourite && weight < 1 {
			weight = 1
		}
		for _, t := range r.list {
			if have[t.Key] || have[normTitle(t)] {
				continue
			}
			rec := agg[t.Key]
			if rec == nil {
				rec = &recommendation{Title: t}
				agg[t.Key] = rec
			}
			rec.Because = append(rec.Because, r.seed.Title.Title)
			rec.Score += weight
		}
	}
	out := make([]recommendation, 0, len(agg))
	for _, r := range agg {
		out = append(out, *r)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Score != out[j].Score {
			return out[i].Score > out[j].Score
		}
		if out[i].Title.Rating != out[j].Title.Rating {
			return out[i].Title.Rating > out[j].Title.Rating
		}
		return strings.ToLower(out[i].Title.Title) < strings.ToLower(out[j].Title.Title)
	})
	if len(out) > 24 {
		out = out[:24]
	}
	if warnings == nil {
		warnings = []string{}
	}
	return c.OK(map[string]interface{}{"recommendations": out, "seeds": len(seeds), "warnings": warnings, "library": c.App.inLibrary(c.User.Username)})
}

// Source tells where an entry's title came from: tmdb, anilist or manual.
func (e Entry) Source() string {
	if i := strings.Index(e.Key, ":"); i > 0 {
		return e.Key[:i]
	}
	return "manual"
}
