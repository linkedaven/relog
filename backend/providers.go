package backend

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Title is one movie, series or anime, in the same shape whichever site it came from.
type Title struct {
	Key           string   `json:"key"`    // tmdb:movie:603, tmdb:tv:1396, anilist:1535 or manual:ab12...
	Source        string   `json:"source"` // tmdb, anilist or manual
	Kind          string   `json:"kind"`   // movie, series or anime
	Format        string   `json:"format,omitempty"`
	Title         string   `json:"title"`
	Original      string   `json:"original,omitempty"`
	Year          int      `json:"year,omitempty"`
	Released      string   `json:"released,omitempty"`
	Poster        string   `json:"poster,omitempty"`
	Backdrop      string   `json:"backdrop,omitempty"`
	Synopsis      string   `json:"synopsis,omitempty"`
	Tagline       string   `json:"tagline,omitempty"`
	Genres        []string `json:"genres"`
	Runtime       int      `json:"runtime,omitempty"` // minutes per episode, or the length of a movie
	Episodes      int      `json:"episodes,omitempty"`
	Seasons       int      `json:"seasons,omitempty"`
	Status        string   `json:"status,omitempty"`
	Rating        float64  `json:"rating,omitempty"` // the site's own score out of 10
	Votes         int      `json:"votes,omitempty"`
	Cast          []string `json:"cast,omitempty"`
	CastLabel     string   `json:"castLabel,omitempty"`
	Makers        []string `json:"makers,omitempty"` // directors, creators or studios
	MakersLabel   string   `json:"makersLabel,omitempty"`
	Network       string   `json:"network,omitempty"`
	Homepage      string   `json:"homepage,omitempty"` // the official website
	SourceURL     string   `json:"sourceUrl,omitempty"`
	FranchiseID   string   `json:"franchiseId,omitempty"`
	FranchiseName string   `json:"franchiseName,omitempty"`
	Related       []string `json:"related,omitempty"` // keys of prequels, sequels and spin-offs
	Detailed      bool     `json:"detailed,omitempty"`
}

type WatchOption struct {
	Name string `json:"name"`
	URL  string `json:"url,omitempty"`
}

type WatchInfo struct {
	Country string        `json:"country"`
	Link    string        `json:"link,omitempty"`
	Stream  []WatchOption `json:"stream"`
	Rent    []WatchOption `json:"rent"`
	Buy     []WatchOption `json:"buy"`
	Credit  string        `json:"credit"`
}

type Providers struct {
	cfg   *Config
	http  *http.Client
	cache *Cache
	tmdb  *bucket
	ani   *bucket
}

func newProviders(cfg *Config, cache *Cache) *Providers {
	return &Providers{
		cfg: cfg, cache: cache,
		http: &http.Client{Timeout: 12 * time.Second},
		tmdb: newBucket(20, 20),
		ani:  newBucket(8, 1.4), // AniList allows 90 requests a minute
	}
}

const (
	ttlSearch  = 30 * time.Minute
	ttlTitle   = 24 * time.Hour
	ttlSimilar = 24 * time.Hour
	ttlWatch   = 6 * time.Hour
)

var (
	tagRe   = regexp.MustCompile(`<[^>]*>`)
	breakRe = regexp.MustCompile(`(?i)<br\s*/?>`)
	spaceRe = regexp.MustCompile(`[ \t]+`)
)

func cleanSynopsis(s string) string {
	s = breakRe.ReplaceAllString(s, "\n")
	s = tagRe.ReplaceAllString(s, "")
	s = html.UnescapeString(s)
	s = spaceRe.ReplaceAllString(s, " ")
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > 3000 {
		s = string(r[:3000])
	}
	return s
}

func safeURL(s string) string {
	u, err := url.Parse(strings.TrimSpace(s))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil {
		return ""
	}
	return u.String()
}

func yearOf(date string) int {
	if len(date) >= 4 {
		if y, err := strconv.Atoi(date[:4]); err == nil && y > 1800 && y < 2200 {
			return y
		}
	}
	return 0
}

func round1(f float64) float64 { return float64(int(f*10+0.5)) / 10 }

func httpFail(provider string, status int) *apiError {
	switch {
	case status == http.StatusNotFound:
		return fail(http.StatusNotFound, "That title was not found on %s.", provider)
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		return fail(http.StatusBadGateway, "%s did not accept the request. For TMDB, check the API key in config.json.", provider)
	case status == http.StatusTooManyRequests:
		return fail(http.StatusBadGateway, "%s is busy right now. Wait a minute and try again.", provider)
	default:
		return fail(http.StatusBadGateway, "%s had a problem (status %d). Try again later.", provider, status)
	}
}

func (p *Providers) do(req *http.Request, provider string) ([]byte, error) {
	resp, err := p.http.Do(req)
	if err != nil {
		return nil, fail(http.StatusBadGateway, "Could not reach %s. Check your internet connection.", provider)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 6<<20))
	if err != nil {
		return nil, fail(http.StatusBadGateway, "The answer from %s was cut off. Try again.", provider)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, httpFail(provider, resp.StatusCode)
	}
	return body, nil
}

// ---------------------------------------------------------------- TMDB

func (p *Providers) tmdbGet(ctx context.Context, path string, params url.Values) ([]byte, error) {
	if p.cfg.TMDBKey == "" {
		return nil, fail(http.StatusServiceUnavailable, "TMDB is not set up. Put your free TMDB API key in config.json (see the README).")
	}
	if err := p.tmdb.wait(ctx); err != nil {
		return nil, fail(http.StatusBadGateway, "TMDB took too long to answer.")
	}
	if params == nil {
		params = url.Values{}
	}
	bearer := len(p.cfg.TMDBKey) > 40 // a v4 read access token is a long JWT, a v3 key is 32 characters
	if !bearer {
		params.Set("api_key", p.cfg.TMDBKey)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.cfg.TMDBBase+path+"?"+params.Encode(), nil)
	if err != nil {
		return nil, fail(http.StatusBadGateway, "The TMDB address in config.json is not valid.")
	}
	req.Header.Set("Accept", "application/json")
	if bearer {
		req.Header.Set("Authorization", "Bearer "+p.cfg.TMDBKey)
	}
	return p.do(req, "TMDB")
}

type tmdbItem struct {
	ID               int     `json:"id"`
	MediaType        string  `json:"media_type"`
	Title            string  `json:"title"`
	Name             string  `json:"name"`
	OriginalTitle    string  `json:"original_title"`
	OriginalName     string  `json:"original_name"`
	Overview         string  `json:"overview"`
	ReleaseDate      string  `json:"release_date"`
	FirstAirDate     string  `json:"first_air_date"`
	PosterPath       string  `json:"poster_path"`
	BackdropPath     string  `json:"backdrop_path"`
	VoteAverage      float64 `json:"vote_average"`
	VoteCount        int     `json:"vote_count"`
	OriginalLanguage string  `json:"original_language"`
	GenreIDs         []int   `json:"genre_ids"`
	// details only
	Genres []struct {
		Name string `json:"name"`
	} `json:"genres"`
	Runtime        int    `json:"runtime"`
	EpisodeRunTime []int  `json:"episode_run_time"`
	Episodes       int    `json:"number_of_episodes"`
	Seasons        int    `json:"number_of_seasons"`
	Status         string `json:"status"`
	Tagline        string `json:"tagline"`
	Homepage       string `json:"homepage"`
	Collection     *struct {
		ID   int    `json:"id"`
		Name string `json:"name"`
	} `json:"belongs_to_collection"`
	CreatedBy []struct {
		Name string `json:"name"`
	} `json:"created_by"`
	Networks []struct {
		Name string `json:"name"`
	} `json:"networks"`
	Companies []struct {
		Name string `json:"name"`
	} `json:"production_companies"`
	LastEpisode *struct {
		Runtime int `json:"runtime"`
	} `json:"last_episode_to_air"`
	Credits *struct {
		Cast []struct {
			Name string `json:"name"`
		} `json:"cast"`
		Crew []struct {
			Name string `json:"name"`
			Job  string `json:"job"`
		} `json:"crew"`
	} `json:"credits"`
}

func (p *Providers) tmdbImage(size, path string) string {
	if path == "" {
		return ""
	}
	return p.cfg.TMDBImageBase + size + path
}

func hasGenre(ids []int, want int) bool {
	for _, id := range ids {
		if id == want {
			return true
		}
	}
	return false
}

func (p *Providers) tmdbTitle(it tmdbItem, mediaType string) Title {
	t := Title{Source: "tmdb", Genres: []string{}}
	date := it.ReleaseDate
	t.Title, t.Original = it.Title, it.OriginalTitle
	t.Kind = "movie"
	path := "movie"
	if mediaType == "tv" {
		date = it.FirstAirDate
		t.Title, t.Original = it.Name, it.OriginalName
		t.Kind = "series"
		path = "tv"
	}
	t.Key = fmt.Sprintf("tmdb:%s:%d", path, it.ID)
	if t.Original == t.Title {
		t.Original = ""
	}
	t.Year, t.Released = yearOf(date), date
	t.Poster = p.tmdbImage("w342", it.PosterPath)
	t.Backdrop = p.tmdbImage("w780", it.BackdropPath)
	t.Synopsis = cleanSynopsis(it.Overview)
	t.Rating, t.Votes = round1(it.VoteAverage), it.VoteCount
	t.SourceURL = fmt.Sprintf("https://www.themoviedb.org/%s/%d", path, it.ID)
	return t
}

func (p *Providers) tmdbDetail(it tmdbItem, mediaType string) Title {
	t := p.tmdbTitle(it, mediaType)
	t.Detailed = true
	for _, g := range it.Genres {
		t.Genres = append(t.Genres, g.Name)
	}
	t.Status, t.Tagline, t.Homepage = it.Status, it.Tagline, safeURL(it.Homepage)
	if mediaType == "tv" {
		t.Episodes, t.Seasons = it.Episodes, it.Seasons
		if len(it.EpisodeRunTime) > 0 {
			t.Runtime = it.EpisodeRunTime[0]
		} else if it.LastEpisode != nil {
			t.Runtime = it.LastEpisode.Runtime
		}
		for _, c := range it.CreatedBy {
			t.Makers = append(t.Makers, c.Name)
		}
		t.MakersLabel = "Created by"
		if len(it.Networks) > 0 {
			t.Network = it.Networks[0].Name
		}
	} else {
		t.Runtime, t.Episodes = it.Runtime, 1
		if it.Credits != nil {
			for _, c := range it.Credits.Crew {
				if c.Job == "Director" {
					t.Makers = append(t.Makers, c.Name)
				}
			}
		}
		t.MakersLabel = "Directed by"
		if len(it.Companies) > 0 {
			t.Network = it.Companies[0].Name
		}
		if it.Collection != nil && it.Collection.ID != 0 {
			t.FranchiseID = fmt.Sprintf("tmdb:collection:%d", it.Collection.ID)
			t.FranchiseName = it.Collection.Name
		}
	}
	if it.Credits != nil {
		for i, c := range it.Credits.Cast {
			if i >= 8 {
				break
			}
			t.Cast = append(t.Cast, c.Name)
		}
		t.CastLabel = "Cast"
	}
	return t
}

func (p *Providers) tmdbSearch(ctx context.Context, q, kind string) ([]Title, error) {
	endpoint := "/search/multi"
	switch kind {
	case "movie":
		endpoint = "/search/movie"
	case "series":
		endpoint = "/search/tv"
	}
	params := url.Values{"query": {q}, "include_adult": {"false"}, "page": {"1"}}
	raw, _, err := p.cache.fetch("tmdb-search:"+endpoint+":"+strings.ToLower(q), ttlSearch, false, func() (json.RawMessage, error) {
		return p.tmdbGet(ctx, endpoint, params)
	})
	if err != nil {
		return nil, err
	}
	var res struct {
		Results []tmdbItem `json:"results"`
	}
	if err := json.Unmarshal(raw, &res); err != nil {
		return nil, fail(http.StatusBadGateway, "TMDB sent an answer that could not be read.")
	}
	var out []Title
	for _, it := range res.Results {
		mt := it.MediaType
		if endpoint == "/search/movie" {
			mt = "movie"
		} else if endpoint == "/search/tv" {
			mt = "tv"
		}
		if mt != "movie" && mt != "tv" {
			continue // people and so on
		}
		if it.OriginalLanguage == "ja" && hasGenre(it.GenreIDs, 16) {
			continue // Japanese animation is listed from AniList
		}
		out = append(out, p.tmdbTitle(it, mt))
	}
	return out, nil
}

func (p *Providers) tmdbDetails(ctx context.Context, mediaType string, id int, force bool) (Title, bool, error) {
	path := fmt.Sprintf("/%s/%d", mediaType, id)
	raw, stale, err := p.cache.fetch("title:tmdb:"+mediaType+":"+strconv.Itoa(id), ttlTitle, force, func() (json.RawMessage, error) {
		body, err := p.tmdbGet(ctx, path, url.Values{"append_to_response": {"credits"}})
		if err != nil {
			return nil, err
		}
		var it tmdbItem
		if err := json.Unmarshal(body, &it); err != nil {
			return nil, fail(http.StatusBadGateway, "TMDB sent an answer that could not be read.")
		}
		return json.Marshal(p.tmdbDetail(it, mediaType))
	})
	if err != nil {
		return Title{}, false, err
	}
	var t Title
	json.Unmarshal(raw, &t)
	return t, stale, nil
}

func (p *Providers) tmdbSimilar(ctx context.Context, mediaType string, id int) ([]Title, error) {
	raw, _, err := p.cache.fetch("similar:tmdb:"+mediaType+":"+strconv.Itoa(id), ttlSimilar, false, func() (json.RawMessage, error) {
		return p.tmdbGet(ctx, fmt.Sprintf("/%s/%d/recommendations", mediaType, id), nil)
	})
	if err != nil {
		return nil, err
	}
	var res struct {
		Results []tmdbItem `json:"results"`
	}
	if err := json.Unmarshal(raw, &res); err != nil {
		return nil, fail(http.StatusBadGateway, "TMDB sent an answer that could not be read.")
	}
	var out []Title
	for _, it := range res.Results {
		if len(out) >= 12 {
			break
		}
		if it.OriginalLanguage == "ja" && hasGenre(it.GenreIDs, 16) {
			continue
		}
		out = append(out, p.tmdbTitle(it, mediaType))
	}
	return out, nil
}

func (p *Providers) tmdbWatch(ctx context.Context, mediaType string, id int, country string) (WatchInfo, error) {
	raw, _, err := p.cache.fetch("watch:tmdb:"+mediaType+":"+strconv.Itoa(id), ttlWatch, false, func() (json.RawMessage, error) {
		return p.tmdbGet(ctx, fmt.Sprintf("/%s/%d/watch/providers", mediaType, id), nil)
	})
	if err != nil {
		return WatchInfo{}, err
	}
	var res struct {
		Results map[string]struct {
			Link     string `json:"link"`
			Flatrate []struct {
				Name string `json:"provider_name"`
			} `json:"flatrate"`
			Rent []struct {
				Name string `json:"provider_name"`
			} `json:"rent"`
			Buy []struct {
				Name string `json:"provider_name"`
			} `json:"buy"`
		} `json:"results"`
	}
	if err := json.Unmarshal(raw, &res); err != nil {
		return WatchInfo{}, fail(http.StatusBadGateway, "TMDB sent an answer that could not be read.")
	}
	info := WatchInfo{Country: country, Stream: []WatchOption{}, Rent: []WatchOption{}, Buy: []WatchOption{}, Credit: "Streaming data provided by JustWatch through TMDB."}
	r, ok := res.Results[country]
	if !ok {
		return info, nil
	}
	info.Link = safeURL(r.Link)
	for _, x := range r.Flatrate {
		info.Stream = append(info.Stream, WatchOption{Name: x.Name})
	}
	for _, x := range r.Rent {
		info.Rent = append(info.Rent, WatchOption{Name: x.Name})
	}
	for _, x := range r.Buy {
		info.Buy = append(info.Buy, WatchOption{Name: x.Name})
	}
	return info, nil
}

// ---------------------------------------------------------------- AniList

const aniBasic = `id title{romaji english native} format seasonYear startDate{year month day} coverImage{large} description(asHtml:false) averageScore genres episodes duration status siteUrl`
const aniDetail = aniBasic + ` bannerImage studios(isMain:true){nodes{name}} characters(sort:ROLE perPage:8){nodes{name{full}}} relations{edges{relationType node{id type}}} externalLinks{site url type}`

type aniMedia struct {
	ID    int `json:"id"`
	Title struct {
		Romaji  string `json:"romaji"`
		English string `json:"english"`
		Native  string `json:"native"`
	} `json:"title"`
	Format     string `json:"format"`
	SeasonYear int    `json:"seasonYear"`
	StartDate  struct {
		Year  int `json:"year"`
		Month int `json:"month"`
		Day   int `json:"day"`
	} `json:"startDate"`
	CoverImage struct {
		Large string `json:"large"`
	} `json:"coverImage"`
	BannerImage  string   `json:"bannerImage"`
	Description  string   `json:"description"`
	AverageScore int      `json:"averageScore"`
	Genres       []string `json:"genres"`
	Episodes     int      `json:"episodes"`
	Duration     int      `json:"duration"`
	Status       string   `json:"status"`
	SiteURL      string   `json:"siteUrl"`
	Studios      struct {
		Nodes []struct {
			Name string `json:"name"`
		} `json:"nodes"`
	} `json:"studios"`
	Characters struct {
		Nodes []struct {
			Name struct {
				Full string `json:"full"`
			} `json:"name"`
		} `json:"nodes"`
	} `json:"characters"`
	Relations struct {
		Edges []struct {
			Type string `json:"relationType"`
			Node struct {
				ID   int    `json:"id"`
				Type string `json:"type"`
			} `json:"node"`
		} `json:"edges"`
	} `json:"relations"`
	ExternalLinks []struct {
		Site string `json:"site"`
		URL  string `json:"url"`
		Type string `json:"type"`
	} `json:"externalLinks"`
}

func (p *Providers) aniQuery(ctx context.Context, query string, vars map[string]interface{}, out interface{}) error {
	if err := p.ani.wait(ctx); err != nil {
		return fail(http.StatusBadGateway, "AniList took too long to answer.")
	}
	body, _ := json.Marshal(map[string]interface{}{"query": query, "variables": vars})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.cfg.AniListURL, bytes.NewReader(body))
	if err != nil {
		return fail(http.StatusBadGateway, "The AniList address in config.json is not valid.")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	raw, err := p.do(req, "AniList")
	if err != nil {
		return err
	}
	var env struct {
		Data   json.RawMessage `json:"data"`
		Errors []struct {
			Message string `json:"message"`
			Status  int    `json:"status"`
		} `json:"errors"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		return fail(http.StatusBadGateway, "AniList sent an answer that could not be read.")
	}
	if len(env.Errors) > 0 {
		if env.Errors[0].Status == http.StatusNotFound {
			return fail(http.StatusNotFound, "That title was not found on AniList.")
		}
		return fail(http.StatusBadGateway, "AniList could not answer: %s", env.Errors[0].Message)
	}
	if err := json.Unmarshal(env.Data, out); err != nil {
		return fail(http.StatusBadGateway, "AniList sent an answer that could not be read.")
	}
	return nil
}

var aniStatus = map[string]string{"FINISHED": "Finished", "RELEASING": "Airing", "NOT_YET_RELEASED": "Not yet released", "CANCELLED": "Cancelled", "HIATUS": "On hiatus"}
var aniFormat = map[string]string{"TV": "TV", "TV_SHORT": "TV short", "MOVIE": "Movie", "SPECIAL": "Special", "OVA": "OVA", "ONA": "ONA", "MUSIC": "Music"}

func aniTitle(m aniMedia, detailed bool) Title {
	t := Title{Key: "anilist:" + strconv.Itoa(m.ID), Source: "anilist", Kind: "anime", Genres: []string{}}
	t.Title = m.Title.English
	if t.Title == "" {
		t.Title = m.Title.Romaji
	}
	if t.Title == "" {
		t.Title = m.Title.Native
	}
	for _, o := range []string{m.Title.Romaji, m.Title.Native} {
		if o != "" && o != t.Title && t.Original == "" {
			t.Original = o
		}
	}
	t.Format = aniFormat[m.Format]
	t.Year = m.SeasonYear
	if t.Year == 0 {
		t.Year = m.StartDate.Year
	}
	if m.StartDate.Year > 0 {
		t.Released = strconv.Itoa(m.StartDate.Year)
		if m.StartDate.Month > 0 {
			t.Released += fmt.Sprintf("-%02d", m.StartDate.Month)
			if m.StartDate.Day > 0 {
				t.Released += fmt.Sprintf("-%02d", m.StartDate.Day)
			}
		}
	}
	t.Poster = safeURL(m.CoverImage.Large)
	t.Backdrop = safeURL(m.BannerImage)
	t.Synopsis = cleanSynopsis(m.Description)
	if m.Genres != nil {
		t.Genres = m.Genres
	}
	t.Runtime, t.Episodes = m.Duration, m.Episodes
	t.Status = aniStatus[m.Status]
	if m.AverageScore > 0 {
		t.Rating = round1(float64(m.AverageScore) / 10)
	}
	t.SourceURL = safeURL(m.SiteURL)
	if detailed {
		t.Detailed = true
		for _, s := range m.Studios.Nodes {
			t.Makers = append(t.Makers, s.Name)
		}
		t.MakersLabel = "Studio"
		for _, c := range m.Characters.Nodes {
			t.Cast = append(t.Cast, c.Name.Full)
		}
		t.CastLabel = "Main characters"
		for _, e := range m.Relations.Edges {
			switch e.Type {
			case "PREQUEL", "SEQUEL", "PARENT", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY":
				if e.Node.Type == "ANIME" {
					t.Related = append(t.Related, "anilist:"+strconv.Itoa(e.Node.ID))
				}
			}
		}
	}
	return t
}

func (p *Providers) aniSearch(ctx context.Context, q string) ([]Title, error) {
	raw, _, err := p.cache.fetch("anilist-search:"+strings.ToLower(q), ttlSearch, false, func() (json.RawMessage, error) {
		var data struct {
			Page struct {
				Media []aniMedia `json:"media"`
			} `json:"Page"`
		}
		query := `query($q:String){Page(page:1,perPage:20){media(search:$q,type:ANIME,sort:SEARCH_MATCH){` + aniBasic + `}}}`
		if err := p.aniQuery(ctx, query, map[string]interface{}{"q": q}, &data); err != nil {
			return nil, err
		}
		out := make([]Title, 0, len(data.Page.Media))
		for _, m := range data.Page.Media {
			out = append(out, aniTitle(m, false))
		}
		return json.Marshal(out)
	})
	if err != nil {
		return nil, err
	}
	var out []Title
	json.Unmarshal(raw, &out)
	return out, nil
}

func (p *Providers) aniMedia(ctx context.Context, id int) (aniMedia, error) {
	var data struct {
		Media aniMedia `json:"Media"`
	}
	err := p.aniQuery(ctx, `query($id:Int){Media(id:$id,type:ANIME){`+aniDetail+`}}`, map[string]interface{}{"id": id}, &data)
	return data.Media, err
}

func (p *Providers) aniDetails(ctx context.Context, id int, force bool) (Title, bool, error) {
	raw, stale, err := p.cache.fetch("title:anilist:"+strconv.Itoa(id), ttlTitle, force, func() (json.RawMessage, error) {
		m, err := p.aniMedia(ctx, id)
		if err != nil {
			return nil, err
		}
		return json.Marshal(aniTitle(m, true))
	})
	if err != nil {
		return Title{}, false, err
	}
	var t Title
	json.Unmarshal(raw, &t)
	return t, stale, nil
}

func (p *Providers) aniSimilar(ctx context.Context, id int) ([]Title, error) {
	raw, _, err := p.cache.fetch("similar:anilist:"+strconv.Itoa(id), ttlSimilar, false, func() (json.RawMessage, error) {
		var data struct {
			Media struct {
				Recommendations struct {
					Nodes []struct {
						Media *aniMedia `json:"mediaRecommendation"`
					} `json:"nodes"`
				} `json:"recommendations"`
			} `json:"Media"`
		}
		query := `query($id:Int){Media(id:$id,type:ANIME){recommendations(sort:RATING_DESC,perPage:12){nodes{mediaRecommendation{` + aniBasic + `}}}}}`
		if err := p.aniQuery(ctx, query, map[string]interface{}{"id": id}, &data); err != nil {
			return nil, err
		}
		out := []Title{}
		for _, n := range data.Media.Recommendations.Nodes {
			if n.Media != nil {
				out = append(out, aniTitle(*n.Media, false))
			}
		}
		return json.Marshal(out)
	})
	if err != nil {
		return nil, err
	}
	var out []Title
	json.Unmarshal(raw, &out)
	return out, nil
}

func (p *Providers) aniWatch(ctx context.Context, id int) (WatchInfo, error) {
	raw, _, err := p.cache.fetch("watch:anilist:"+strconv.Itoa(id), ttlWatch, false, func() (json.RawMessage, error) {
		m, err := p.aniMedia(ctx, id)
		if err != nil {
			return nil, err
		}
		info := WatchInfo{Stream: []WatchOption{}, Rent: []WatchOption{}, Buy: []WatchOption{}, Credit: "Streaming links come from AniList and are not limited to one country."}
		for _, l := range m.ExternalLinks {
			if l.Type == "STREAMING" && safeURL(l.URL) != "" {
				info.Stream = append(info.Stream, WatchOption{Name: l.Site, URL: safeURL(l.URL)})
			}
		}
		return json.Marshal(info)
	})
	if err != nil {
		return WatchInfo{}, err
	}
	var info WatchInfo
	json.Unmarshal(raw, &info)
	return info, nil
}

// ---------------------------------------------------------------- the part the rest of the program uses

func parseKey(key string) (source, media string, id int, err error) {
	parts := strings.Split(key, ":")
	bad := fail(http.StatusBadRequest, "That title identifier is not valid.")
	switch {
	case len(parts) == 3 && parts[0] == "tmdb" && (parts[1] == "movie" || parts[1] == "tv"):
		id, e := strconv.Atoi(parts[2])
		if e != nil || id <= 0 {
			return "", "", 0, bad
		}
		return "tmdb", parts[1], id, nil
	case len(parts) == 2 && parts[0] == "anilist":
		id, e := strconv.Atoi(parts[1])
		if e != nil || id <= 0 {
			return "", "", 0, bad
		}
		return "anilist", "anime", id, nil
	}
	return "", "", 0, bad
}

// Details returns the full information for one key. stale is set when the site was unreachable and an older
// copy was used.
func (p *Providers) Details(ctx context.Context, key string, force bool) (Title, bool, error) {
	source, media, id, err := parseKey(key)
	if err != nil {
		return Title{}, false, err
	}
	if source == "anilist" {
		return p.aniDetails(ctx, id, force)
	}
	return p.tmdbDetails(ctx, media, id, force)
}

func (p *Providers) Similar(ctx context.Context, key string) ([]Title, error) {
	source, media, id, err := parseKey(key)
	if err != nil {
		return nil, err
	}
	if source == "anilist" {
		return p.aniSimilar(ctx, id)
	}
	return p.tmdbSimilar(ctx, media, id)
}

func (p *Providers) Watch(ctx context.Context, key, country string) (WatchInfo, error) {
	source, media, id, err := parseKey(key)
	if err != nil {
		return WatchInfo{}, err
	}
	if source == "anilist" {
		return p.aniWatch(ctx, id)
	}
	return p.tmdbWatch(ctx, media, id, country)
}

// Search asks the right sites in parallel. A site that fails adds a warning, it does not fail the search.
func (p *Providers) Search(ctx context.Context, q, kind string) ([]Title, []string) {
	var (
		wg              sync.WaitGroup
		tmdbRes, aniRes []Title
		tmdbErr, aniErr error
	)
	if kind != "anime" {
		wg.Add(1)
		go func() { defer wg.Done(); tmdbRes, tmdbErr = p.tmdbSearch(ctx, q, kind) }()
	}
	if kind == "all" || kind == "anime" {
		wg.Add(1)
		go func() { defer wg.Done(); aniRes, aniErr = p.aniSearch(ctx, q) }()
	}
	wg.Wait()
	warnings := []string{}
	if tmdbErr != nil {
		warnings = append(warnings, tmdbErr.Error())
	}
	if aniErr != nil {
		warnings = append(warnings, aniErr.Error())
	}
	// interleave the two lists, so the best match of each site comes first
	out := make([]Title, 0, len(tmdbRes)+len(aniRes))
	for i := 0; i < len(tmdbRes) || i < len(aniRes); i++ {
		if i < len(tmdbRes) {
			out = append(out, tmdbRes[i])
		}
		if i < len(aniRes) {
			out = append(out, aniRes[i])
		}
	}
	return out, warnings
}
