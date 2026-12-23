import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Search as SearchIcon } from 'lucide-react'
import { useDetail } from '@/components/detail'
import { CloseButton, Empty, Grid, Modal, Note, PageHead, Spinner, TitleTile } from '@/components/ui'
import { Api, ApiError } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { KIND } from '@/lib/format'
import { useAsync, useTitle } from '@/lib/hooks'
import { useToast } from '@/lib/toast'

/** A small form for a title that no site has. */
function ManualDialog({ prefill, onClose, onAdded }: { prefill: string; onClose: () => void; onAdded: () => void }) {
  const { open } = useDetail()
  const { toast } = useToast()
  const [v, setV] = useState({ kind: 'movie', title: prefill, year: '', episodes: '', runtime: '', genres: '' })
  const [err, setErr] = useState('')
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      const r = await Api.post('/api/library', {
        manual: { kind: v.kind, title: v.title, year: Number(v.year) || 0, episodes: Number(v.episodes) || 0, runtime: Number(v.runtime) || 0, genres: v.genres.split(',').map((x) => x.trim()).filter(Boolean) },
        status: 'completed',
      })
      toast('Added. You can add a rating and notes now.')
      onClose()
      onAdded()
      open({ title: r.entry.title, entry: r.entry })
    } catch (ex) {
      const x = ex as ApiError
      if (x.status === 409 && x.data?.existing) {
        onClose()
        toast(x.message, 'warn')
        open({ title: x.data.existing.title, entry: x.data.existing })
      } else setErr(x.message)
    }
  }
  return (
    <form onSubmit={submit} className="relative flex flex-col gap-4 p-6">
      <CloseButton onClick={onClose} />
      <h2 className="text-xl font-semibold tracking-tight">Add a title by hand</h2>
      <p className="text-sm text-muted-foreground">Use this when no site has the title. You will not get synopsis, cast or posters, but everything else works.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">Type<select className="input" value={v.kind} onChange={set('kind')}>{(['movie', 'series', 'anime'] as const).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></label>
        <label className="field">Title<input className="input" required autoFocus maxLength={200} value={v.title} onChange={set('title')} /></label>
        <label className="field">Year (optional)<input className="input" type="number" min={1870} max={2100} value={v.year} onChange={set('year')} /></label>
        <label className="field">Number of episodes (optional)<input className="input" type="number" min={0} max={20000} value={v.episodes} onChange={set('episodes')} /></label>
        <label className="field">Minutes per episode or movie (optional)<input className="input" type="number" min={0} max={2000} value={v.runtime} onChange={set('runtime')} /></label>
        <label className="field">Genres (optional, comma separated)<input className="input" placeholder="Comedy, Drama" value={v.genres} onChange={set('genres')} /></label>
      </div>
      {err && <Note kind="error">{err}</Note>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary">Add to library</button>
      </div>
    </form>
  )
}

export default function Search() {
  useTitle('Search')
  const { config } = useAuth()
  const { open } = useDetail()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const q = (params.get('q') || '').trim()
  const kind = params.get('kind') || 'all'
  const [text, setText] = useState(q)
  const [kindSel, setKindSel] = useState(kind)
  const [manual, setManual] = useState<string | null>(null)
  const { data: r, error, loading, reload } = useAsync(async () => (q ? await Api.get('/api/search', { q, kind }) : null), [q, kind])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (text.trim().length < 2) return toast('Type at least two letters.', 'warn')
    navigate('/search?' + new URLSearchParams({ q: text.trim(), kind: kindSel }).toString())
  }

  return (
    <>
      <PageHead title="Find a title" sub="Details come from TMDB (movies and series) and AniList (anime)." />
      {config && !config.tmdb && (
        <div className="mb-4"><Note kind="warn">No TMDB key is set, so movies and series cannot be searched yet. Anime search works. Add your key to config.json (see the README), or add titles by hand.</Note></div>
      )}
      <form onSubmit={submit} className="mb-8 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input className="input pl-9" type="search" autoFocus={!q} required minLength={2} autoComplete="off" placeholder="Title of a movie, series or anime" aria-label="Title to search for" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <select className="input w-auto" aria-label="Type" value={kindSel} onChange={(e) => setKindSel(e.target.value)}>
          <option value="all">Everything</option><option value="movie">Movies</option><option value="series">Series</option><option value="anime">Anime</option>
        </select>
        <button type="submit" className="btn btn-primary">Search</button>
        <button type="button" className="btn" onClick={() => setManual('')}>Add by hand</button>
      </form>

      {!q && <Empty title="What did you watch?" text="Search above, or add something by hand if no site lists it." />}
      {q && loading && <Spinner />}
      {error && <Note kind="error">{error.message}</Note>}
      {r && (
        <div className="flex flex-col gap-4">
          {r.warnings.map((w: string) => <Note key={w} kind="warn">{w}</Note>)}
          {!r.results.length ? (
            <Empty title={`No matches for “${q}”`} text="Check the spelling, try another type, or add it by hand.">
              <button type="button" className="btn" onClick={() => setManual(q)}>Add by hand</button>
            </Empty>
          ) : (
            <Grid>{r.results.map((t: any) => <TitleTile key={t.key} t={t} inLibrary={!!r.library[t.key]} onOpen={(x) => open({ title: x, entry: null, onChange: reload })} />)}</Grid>
          )}
        </div>
      )}

      <Modal open={manual !== null} onClose={() => setManual(null)} className="w-[min(640px,calc(100%-1.5rem))]">
        {manual !== null && <ManualDialog prefill={manual} onClose={() => setManual(null)} onAdded={reload} />}
      </Modal>
    </>
  )
}

export function Discover() {
  useTitle('Discover')
  const { open } = useDetail()
  const { data: r, error, loading, reload } = useAsync(() => Api.get('/api/recommendations'), [])
  return (
    <>
      <PageHead title="Discover" sub="Suggestions based on what you rated 8 or higher, and your favourites." />
      {loading && <Spinner />}
      {error && <Note kind="error">{error.message}</Note>}
      {r && (
        <div className="flex flex-col gap-4">
          {r.warnings.map((w: string) => <Note key={w} kind="warn">{w}</Note>)}
          {!r.recommendations.length ? (
            <Empty title="No suggestions yet" text={r.message || 'Nothing new was found for your favourites. Check back after adding more titles.'}>
              <Link to="/library" className="btn">Go to your library</Link>
            </Empty>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Based on {r.seeds} {r.seeds === 1 ? 'title' : 'titles'} you liked.</p>
              <Grid>{r.recommendations.map((rec: any) => <TitleTile key={rec.title.key} t={rec.title} because={rec.because} inLibrary={!!r.library?.[rec.title.key]} onOpen={(t) => open({ title: t, entry: null, onChange: reload })} />)}</Grid>
            </>
          )}
        </div>
      )}
    </>
  )
}
