package backend

import (
	"net/http"
	"strings"
	"unicode/utf8"
)

func (c *Ctx) search() error {
	q := cleanText(c.Q("q"), 100)
	if utf8.RuneCountInString(q) < 2 {
		return fail(http.StatusBadRequest, "Type at least two letters to search.")
	}
	kind := c.Q("kind")
	if kind == "" {
		kind = "all"
	}
	if kind != "all" && !validKind(kind) {
		return fail(http.StatusBadRequest, "The type must be all, movie, series or anime.")
	}
	results, warnings := c.App.Prov.Search(c.R.Context(), q, kind)
	if results == nil {
		results = []Title{}
	}
	return c.OK(map[string]interface{}{"results": results, "warnings": warnings, "library": c.App.inLibrary(c.User.Username)})
}

func (c *Ctx) titleDetails() error {
	key := c.Q("key")
	t, stale, err := c.App.Prov.Details(c.R.Context(), key, false)
	if err != nil {
		return err
	}
	var entry *Entry
	c.App.Store.Read(func(d *DB) {
		for _, e := range d.Entries {
			if e.User == c.User.Username && (e.Key == key || normTitle(e.Title) == normTitle(t)) {
				cp := *e
				entry = &cp
				break
			}
		}
	})
	return c.OK(map[string]interface{}{"title": t, "stale": stale, "entry": entry})
}

func (c *Ctx) titleSimilar() error {
	list, err := c.App.Prov.Similar(c.R.Context(), c.Q("key"))
	if err != nil {
		return err
	}
	if list == nil {
		list = []Title{}
	}
	return c.OK(map[string]interface{}{"results": list, "library": c.App.inLibrary(c.User.Username)})
}

func (c *Ctx) titleWatch() error {
	country := strings.ToUpper(c.Q("country"))
	if len(country) != 2 {
		country = c.User.Country
	}
	info, err := c.App.Prov.Watch(c.R.Context(), c.Q("key"), country)
	if err != nil {
		return err
	}
	info.Country = country
	return c.OK(info)
}
