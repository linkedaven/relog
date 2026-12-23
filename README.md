# Relog

Keep a record of every movie, series and anime you have finished. Search a title and Relog fetches its details
(synopsis, cast, genres, runtime, official website, where to watch) from TMDB and AniList. You add your own rating,
notes and dates, and it turns the list into statistics, a timeline and recommendations. Friends can compare taste.

The **backend is Go, standard library only** (nothing to download). The **frontend is a React app** (Vite, TypeScript,
Tailwind) in `web/`. It is built once into `frontend/dist`, and that folder is compiled into the Go program, so what you run is still
one file and you only need Node when you change the frontend. `frontend/dist` is committed so `go run ./cmd/api` works straight away.
Data is kept in a JSON file on your computer, or in Redis when you host it on Vercel.

![Screenshot](assets/screenshot.png)

*The screenshot uses placeholder posters. With a TMDB key you get the real ones.*

## Run it on your computer

You need [Go](https://go.dev/dl/) 1.22 or newer. From the project folder (the one with `go.mod`):

```
go run ./cmd/api
```

Your browser opens at http://127.0.0.1:8080. Create an account on the first screen. Press Ctrl+C in the terminal to
stop. To build a single program instead, run `go build -o relog ./cmd/api` and start `relog` (`relog.exe`
on Windows).

Options: `-port 9000` uses another port, `-no-browser` does not open the browser, `-config path` reads another
config file.

### Get a TMDB key (for movies and series)

Anime works straight away, because AniList needs no key. Movies and series come from TMDB, which is free:

1. Make an account at [themoviedb.org](https://www.themoviedb.org) and open Settings, then API.
2. Request an API key (choose the personal, non-commercial use). Copy the **API Key** (or the longer **API Read
   Access Token**, both work).
3. Copy `config.json.example` to `config.json` (in the project folder) and paste the key in:

```json
{
  "port": 8080,
  "tmdb_api_key": "your key here"
}
```

Restart the program. `config.json` is listed in `ignore.txt` so the key is not committed. The key can also be given
as the environment variable `TMDB_API_KEY`.

All config fields (all optional): `host` (default `127.0.0.1`), `port`, `data_dir` (default `data`), `tmdb_api_key`,
`tmdb_base_url`, `tmdb_image_base_url`, `anilist_url`, `open_signup` (set to `false` to stop new accounts),
`redis_rest_url` and `redis_rest_token` (keep the data in Upstash Redis, see below), `trust_proxy` and `frontend_dir`
(to work on the page files without rebuilding).

Environment variables override the file: `TMDB_API_KEY`, `OPEN_SIGNUP=false`, `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` (the names `KV_REST_API_URL` and `KV_REST_API_TOKEN` also work).

## Host it on Vercel

Vercel does not keep files between requests, so on Vercel the data lives in a free Upstash Redis database. The whole
database is stored as one compressed document with a version number. Every change is saved only if nobody else
saved first, otherwise it is applied again on top of their version, so two people saving at once never lose each
other's work. Sessions, the cache of answers from TMDB and AniList, and the wrong-password counter live in Redis too,
so every copy of the program that Vercel starts shares them.

1. Put the project on GitHub (rename `ignore.txt` to `.gitignore` first).
2. On [vercel.com](https://vercel.com) choose **Add New, Project** and import the repository. If it asks for a
   framework preset, choose **Go** (`vercel.json` already says so). Do not deploy yet.
3. In the project, open **Storage** (or the Marketplace), add **Upstash Redis**, create a database and connect it to
   the project. Vercel adds the address and token as environment variables.
4. Under **Settings, Environment Variables** add `TMDB_API_KEY` with your key.
5. Deploy (or redeploy, so the variables are picked up). Open the address Vercel gives you and create your account.
6. Optional: once you and your friends have accounts, add `OPEN_SIGNUP` = `false` and redeploy to stop strangers
   from signing up.

Things to know:
- Vercel's Go support is in beta, so check its [Go runtime page](https://vercel.com/docs/functions/runtimes/go) if a
  deploy fails.
- The free Upstash plan allows 500,000 commands a month. A page view costs roughly 2 to 4 commands, so that is
  enough for a few friends. Search and details answers are cached to save commands and TMDB calls.
- All libraries share one document, which suits a group of friends. It is not meant for thousands of users.
- The first request after a quiet period is a little slower while Vercel starts the program.
- You can also run the same program on your computer against the same Redis by setting the two Redis variables.


## What it does

**Your library**
- Search movies, series and anime in one box, or add a title by hand when no site has it.
- Lists: completed, watching, plan to watch, on hold and dropped.
- Your rating (1 to 10), notes, tags, favourites, start and finish dates, rewatch count, and the episode and season
  you are on.
- Filter by list, type, genre, year, tag or text. Sort by recently updated, finish date, your rating, the official
  rating and more. Grid or list view.
- Franchise grouping: prequels, sequels and spin-offs (AniList) and collections (TMDB) can be shown together.
- A warning when a title is already in your library.

**Information from the sites**
- Synopsis, cast or main characters, directors, creators or studio, runtime, episodes, status, official rating and
  the official website when the site has one.
- Where to watch in your country (TMDB, from JustWatch) and streaming links for anime (AniList).
- Similar titles for each title. A **Discover** page suggests titles from your favourites and things you rated 8 or
  higher.

**Statistics**
- Titles finished, hours watched, episodes, average rating, favourites and rewatches, for all time or for one year.
- Charts of titles and hours per month, titles per year, top genres, your rating spread, and movies against series
  against anime. A timeline lists what you finished each month.
- Time is an estimate: a title's length times its episodes times the number of viewings. Where a site gives no
  length, a typical one is used and the page says so.

**Friends**
- Send and accept friend requests, and choose who sees your library: private, friends or public.
- A profile page and a **Compare taste** page with a score, the titles you share and the titles only one of you has
  seen. Notes and tags are never shown to others.

**Everything else**
- Import and export as JSON or CSV. A CSV with a `title` column works, and common column names such as type, status,
  score and date watched are understood.
- Works offline: the pages and your last library, statistics and friends are kept, so you can read them without a
  connection. Changes need a connection.
- Dark, light or follow-your-device theme, and a layout that works on a phone.

## How the taste score works

Each person gets a vector of how many titles they have seen in each genre. The genre overlap is the cosine
similarity of the two vectors:

$$
g = \frac{\mathbf{a}\cdot\mathbf{b}}{\lVert\mathbf{a}\rVert\,\lVert\mathbf{b}\rVert}
$$

For titles you both rated, the rating agreement is

$$
r = 1 - \frac{1}{9n}\sum_{i=1}^{n}\lvert a_i - b_i\rvert
$$

where $n$ is the number of shared rated titles. The score is $0.5\,g + 0.5\,r$ when $n \ge 3$, and $g$ alone
otherwise.

## Data, privacy and safety

- On your computer everything is stored in `data/watchlog.json` (accounts and libraries) and `data/cache.json`
  (answers from the sites, so repeated lookups are instant and an outage does not stop you). Back up the first file.
  On Vercel it is stored in your Upstash Redis database. Use Settings, Download JSON to keep your own copy at any time.
- Passwords are stored as salted PBKDF2-SHA-256 hashes (120,000 rounds), never in plain text. Sessions use an
  HttpOnly cookie and last 30 days. Repeated wrong passwords are slowed down.
- By default the server listens on `127.0.0.1`, so only your own computer can reach it. To let friends use it over a
  network, set `"host": "0.0.0.0"` and put it behind HTTPS (a reverse proxy such as Caddy), because the sign-in
  cookie should not travel over plain HTTP on the internet.
- Poster and other addresses from the sites are checked before they are saved, and the page is served with a strict
  Content Security Policy.

## The API

All requests and answers are JSON. Changing requests need the header `X-Requested-With: watchlog` and a signed-in
cookie. A problem gets a 4xx or 5xx status and `{"error": "a message for the user"}`.

| Request | Purpose |
| --- | --- |
| `GET /api/me`, `PATCH /api/me` | The signed-in user and the config (is TMDB set up), update profile |
| `POST /api/auth/register`, `login`, `logout` | Accounts |
| `POST /api/me/password`, `DELETE /api/me` | Change password, delete account |
| `GET /api/search?q=&kind=` | Search TMDB and AniList (kind: all, movie, series, anime) |
| `GET /api/title?key=` | Full details for `tmdb:movie:ID`, `tmdb:tv:ID` or `anilist:ID` |
| `GET /api/title/similar?key=`, `/api/title/watch?key=&country=` | Similar titles, where to watch |
| `GET /api/library` | Your library with filters and sorting |
| `POST /api/library`, `GET`, `PATCH`, `DELETE /api/library/{id}` | Add, read, change, remove a title |
| `POST /api/library/{id}/refresh` | Fetch a title's details again |
| `GET /api/stats?year=`, `/api/timeline`, `/api/recommendations` | Statistics, timeline, suggestions |
| `GET /api/export?format=`, `POST /api/import?format=&overwrite=` | JSON or CSV |
| `GET /api/users?q=`, `GET /api/users/{name}` | Find people, view a profile |
| `GET /api/friends`, `POST /api/friends/request`, `accept`, `DELETE /api/friends/{name}` | Friends |
| `GET /api/compare/{name}` | Compare taste |

## Project structure

```
.
├── go.mod
├── vercel.json
├── config.json.example
├── cmd/api/main.go      starts the server (on your computer and on Vercel)
├── backend/
│   ├── app.go           the program, routing and security headers
│   ├── config.go        config.json, environment variables and defaults
│   ├── store.go         the database: a JSON file, or Redis with versioned saves
│   ├── redis.go         Upstash REST client
│   ├── auth.go          accounts, PBKDF2, sessions, throttling
│   ├── providers.go     TMDB and AniList clients in one shape
│   ├── cache.go         cache of site answers (file or Redis) and rate limiting
│   ├── titles.go        search, details, similar, where to watch
│   ├── library.go       your library, validation and franchises
│   ├── stats.go         statistics and timeline
│   ├── recommend.go     Discover
│   ├── social.go        friends, profiles, comparing taste
│   ├── importexport.go  JSON and CSV
│   └── util.go
├── frontend/
│   ├── embed.go         builds dist/ into the program
│   └── dist/            the built React app (made by pnpm build, committed)
├── web/                 the React app: landing page and every screen of the app
│   ├── src/pages/       landing, login, library, search, stats, social, settings
│   ├── src/components/  shell, details dialog, UI pieces, landing sections
│   ├── src/lib/         api client, auth, theme, formatting
│   └── public/          icons, posters, theme-init.js
└── assets/screenshot.png
```

## Credits

Movie and series data and images are from [TMDB](https://www.themoviedb.org). *This product uses the TMDB API but is
not endorsed or certified by TMDB.* Streaming availability is provided by JustWatch through TMDB. Anime data is from
[AniList](https://anilist.co).

## License

MIT, see [LICENSE](LICENSE).


## Working on the frontend

```
go run ./cmd/api -no-browser     # the server, on :8080
cd web && pnpm install && pnpm dev   # the app with live reload on :5173, /api is proxied to :8080
pnpm build                       # writes frontend/dist; rebuild the Go program afterwards
```

The Go server sends `index.html` for any address without a file extension (`/library`, `/u/sam`), so React Router handles the screens.
Addresses from the old app, such as `/#/stats`, are redirected to the matching page.
