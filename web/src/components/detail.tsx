/* The details dialog: everything the sites say about a title, and your own record of it. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ExternalLink, Heart, RefreshCw, Trash2 } from 'lucide-react'
import { Api, ApiError } from '@/lib/api'
import { fmtDate, fmtRuntime, KIND, plural, STATUS, STATUS_ORDER, today } from '@/lib/format'
import { useAsync } from '@/lib/hooks'
import { useToast } from '@/lib/toast'
import type { Entry, Status, Title } from '@/lib/types'
import { useConfirm } from './confirm'
import { CloseButton, Modal, Note, Poster, RatingPicker, Spinner, Stepper, TitleTile } from './ui'

export interface OpenOpts {
  title: Title
  entry: Entry | null
  onChange?: () => void
}
const Ctx = createContext<{ open: (o: OpenOpts) => void }>({ open: () => {} })
export const useDetail = () => useContext(Ctx)

export function DetailProvider({ children }: { children: ReactNode }) {
  const [cur, setCur] = useState<OpenOpts | null>(null)
  const isOpen = useRef(false)
  const changed = useRef(false)
  const onChange = useRef<(() => void) | undefined>(undefined)

  // Opening a title from inside the dialog (a similar title) keeps the first caller's refresh callback.
  const open = useCallback((o: OpenOpts) => {
    if (!isOpen.current) {
      isOpen.current = true
      changed.current = false
      onChange.current = o.onChange
    }
    setCur(o)
  }, [])
  const close = useCallback(() => {
    if (!isOpen.current) return
    isOpen.current = false
    setCur(null)
    const fn = changed.current ? onChange.current : undefined
    changed.current = false
    fn?.()
  }, [])

  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Modal open={!!cur} onClose={close}>
        {cur && <Loader key={cur.title.key} opts={cur} markChanged={() => (changed.current = true)} close={close} />}
      </Modal>
    </Ctx.Provider>
  )
}

/** Fetches the full details when the title only came from a list. */
function Loader({ opts, markChanged, close }: { opts: OpenOpts; markChanged: () => void; close: () => void }) {
  const { fail } = useToast()
  const needs = !opts.title.detailed && !opts.title.key.startsWith('manual:')
  const { data, error } = useAsync(
    async () => (needs ? await Api.get('/api/title', { key: opts.title.key }) : { title: opts.title, entry: opts.entry, stale: false }),
    [opts.title.key],
  )
  useEffect(() => {
    if (error) {
      close()
      fail(error)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])
  if (!data) {
    return (
      <div className="relative min-h-60">
        <CloseButton onClick={close} />
        <Spinner />
      </div>
    )
  }
  return <View title={data.title} entry={data.entry} stale={data.stale} markChanged={markChanged} close={close} onChange={opts.onChange} />
}

interface Form {
  status: Status
  rating: number
  startedOn: string
  finishedOn: string
  progress: number
  season: number
  rewatches: number
  favourite: boolean
  tags: string[]
  notes: string
}

function formFrom(entry: Entry | null, t: Title): Form {
  const maxEp = t.episodes && t.episodes > 0 ? t.episodes : 0
  const f: Form = entry
    ? {
        status: entry.status, rating: entry.rating, startedOn: entry.startedOn || '', finishedOn: entry.finishedOn || '', progress: entry.progress,
        season: entry.season, rewatches: entry.rewatches, favourite: entry.favourite, tags: entry.tags.slice(), notes: entry.notes || '',
      }
    : { status: 'completed', rating: 0, startedOn: '', finishedOn: today(), progress: 0, season: 0, rewatches: 0, favourite: false, tags: [], notes: '' }
  if (f.status === 'completed' && maxEp) f.progress = maxEp
  return f
}

function View({ title: t0, entry: e0, stale, markChanged, close, onChange }: { title: Title; entry: Entry | null; stale: boolean; markChanged: () => void; close: () => void; onChange?: () => void }) {
  const { toast, fail } = useToast()
  const confirm = useConfirm()
  const { open } = useDetail()
  const [t, setT] = useState(t0)
  const [entry, setEntry] = useState(e0)
  const [f, setF] = useState(() => formFrom(e0, t0))
  const [tagText, setTagText] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<Form>) => setF((cur) => ({ ...cur, ...p }))

  const maxEp = t.episodes && t.episodes > 0 ? t.episodes : null
  const sourceName = t.source === 'anilist' ? 'AniList' : t.source === 'tmdb' ? 'TMDB' : ''

  const onStatus = (status: Status) => {
    const p: Partial<Form> = { status }
    if (status === 'completed' && !f.finishedOn) p.finishedOn = today()
    if (status === 'watching' && !f.startedOn) p.startedOn = today()
    if (status === 'completed' && maxEp) p.progress = maxEp
    set(p)
  }

  const addTag = (raw = tagText) => {
    const v = raw.replace(/,/g, '').trim().toLowerCase()
    setTagText('')
    if (v && !f.tags.includes(v) && f.tags.length < 20) set({ tags: [...f.tags, v] })
    return v && !f.tags.includes(v) ? [...f.tags, v] : f.tags
  }

  const save = async () => {
    const tags = tagText.trim() ? addTag() : f.tags
    const body: Record<string, unknown> = {
      status: f.status, rating: f.rating, startedOn: f.startedOn, finishedOn: f.status === 'planned' ? '' : f.finishedOn,
      notes: f.notes, tags, favourite: f.favourite, rewatches: f.rewatches, progress: f.progress, season: f.season,
    }
    setBusy(true)
    try {
      let r
      if (entry) {
        r = await Api.patch('/api/library/' + entry.id, body)
        toast('Saved.')
      } else {
        if (t.source === 'manual') body.manual = { kind: t.kind, title: t.title }
        else body.key = t.key
        r = await Api.post('/api/library', body)
        toast('Added to your library.')
      }
      setEntry(r.entry)
      setF(formFrom(r.entry, t))
      markChanged()
    } catch (e) {
      const err = e as ApiError
      if (err.status === 409 && err.data?.existing) {
        setEntry(err.data.existing)
        setF(formFrom(err.data.existing, t))
        markChanged()
        toast(err.message, 'warn')
      } else fail(e)
    }
    setBusy(false)
  }

  const refresh = async () => {
    setBusy(true)
    try {
      const r = await Api.post('/api/library/' + entry!.id + '/refresh')
      setEntry(r.entry)
      setT(r.entry.title)
      markChanged()
      toast('Details updated.')
    } catch (e) {
      fail(e)
    }
    setBusy(false)
  }

  const remove = async () => {
    if (!(await confirm({ title: 'Remove from your library?', text: `"${t.title}" and your rating and notes will be deleted.`, yes: 'Remove', danger: true }))) return
    try {
      await Api.del('/api/library/' + entry!.id)
      markChanged()
      close()
      toast('Removed.')
    } catch (e) {
      fail(e)
    }
  }

  const facts: [string, string][] = (
    [
      ['Released', fmtDate(t.released) || t.released || ''],
      [t.kind === 'movie' ? 'Studio' : 'Network', t.source === 'anilist' ? '' : t.network || ''],
      [t.makersLabel || 'Made by', (t.makers || []).join(', ')],
      [t.castLabel || 'Cast', (t.cast || []).join(', ')],
      ['Collection', t.franchiseName || ''],
    ] as [string, string][]
  ).filter(([, v]) => v)

  return (
    <div className="relative">
      <CloseButton onClick={close} />

      <div className="relative overflow-hidden border-b">
        {t.backdrop && <div className="absolute inset-0 bg-cover bg-center opacity-25 blur-[2px]" style={{ backgroundImage: `url("${t.backdrop.replace(/"/g, '%22')}")` }} />}
        <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
        <div className="relative flex gap-5 p-5 pr-14 md:p-7">
          <Poster t={t} className="w-28 shrink-0 shadow-lg md:w-40" />
          <div className="flex min-w-0 flex-col justify-end gap-3">
            <div>
              <h2 className="text-balance text-2xl font-semibold tracking-tighter md:text-4xl">{t.title}</h2>
              {t.original && t.original !== t.title && <p className="text-sm text-muted-foreground">{t.original}</p>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="chip">{KIND[t.kind] + (t.format && t.format !== 'TV' ? ' · ' + t.format : '')}</span>
              {!!t.year && <span className="chip">{t.year}</span>}
              {!!t.runtime && <span className="chip">{fmtRuntime(t.runtime) + (t.kind !== 'movie' ? ' per episode' : '')}</span>}
              {t.kind !== 'movie' && !!t.episodes && <span className="chip">{plural(t.episodes, 'episode')}</span>}
              {!!t.seasons && <span className="chip">{plural(t.seasons, 'season')}</span>}
              {t.status && <span className="chip">{t.status}</span>}
              {!!t.rating && <span className="chip" title={'Rating on ' + sourceName}>★ {t.rating} {sourceName}</span>}
            </div>
            {t.tagline && <p className="text-sm italic text-muted-foreground">{t.tagline}</p>}
            {!!t.genres?.length && <div className="flex flex-wrap gap-1.5">{t.genres.map((g) => <span key={g} className="chip bg-primary/15">{g}</span>)}</div>}
          </div>
        </div>
      </div>

      <div className="grid gap-8 p-5 md:grid-cols-[1.15fr_1fr] md:p-7">
        <div className="flex min-w-0 flex-col gap-6">
          {stale && <Note kind="warn">The site could not be reached, so this is the copy saved earlier.</Note>}
          <Section title="Synopsis"><p className="text-pretty text-sm leading-relaxed">{t.synopsis || 'No synopsis is available.'}</p></Section>
          {facts.length > 0 && (
            <Section title="Details">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {facts.map(([k, v]) => (
                  <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
                ))}
              </dl>
            </Section>
          )}
          {(t.homepage || t.sourceUrl) && (
            <Section title="Links">
              <div className="flex flex-wrap gap-2 text-sm">
                {t.homepage && <a className="btn btn-sm" href={t.homepage} target="_blank" rel="noopener noreferrer">Official website <ExternalLink className="size-3" /></a>}
                {t.sourceUrl && <a className="btn btn-sm" href={t.sourceUrl} target="_blank" rel="noopener noreferrer">View on {sourceName} <ExternalLink className="size-3" /></a>}
              </div>
            </Section>
          )}
          {t.source !== 'manual' && <Section title="Where to watch"><Watch tkey={t.key} source={t.source} /></Section>}
          {t.source !== 'manual' && <Section title="Similar titles"><Similar tkey={t.key} onOpen={(s) => open({ title: s, entry: null, onChange })} /></Section>}
        </div>

        <div className="panel flex h-fit flex-col gap-5 rounded-2xl p-5">
          <h3 className="font-semibold tracking-tight">{entry ? 'In your library' : 'Add to your library'}</h3>

          <div className="flex items-end justify-between gap-3">
            <label className="field flex-1">List
              <select className="input" value={f.status} onChange={(e) => onStatus(e.target.value as Status)}>
                {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={f.favourite} onChange={(e) => set({ favourite: e.target.checked })} />
              <Heart className="size-4 text-destructive" /> Favourite
            </label>
          </div>

          <div className="field">Your rating<RatingPicker value={f.rating} onChange={(v) => set({ rating: v })} /></div>

          <div className="grid grid-cols-2 gap-3">
            <label className="field">Started on<input className="input" type="date" max={today()} value={f.startedOn} onChange={(e) => set({ startedOn: e.target.value })} /></label>
            {f.status !== 'planned' && <label className="field">Finished on<input className="input" type="date" max={today()} value={f.finishedOn} onChange={(e) => set({ finishedOn: e.target.value })} /></label>}
          </div>

          {t.kind !== 'movie' && (
            <div className="flex items-end justify-between gap-3">
              <div className="field">Episodes watched{maxEp ? ` (of ${maxEp})` : ''}<Stepper value={f.progress} min={0} max={maxEp} label="episode" onChange={(v) => set({ progress: v })} /></div>
              {t.kind === 'series' && <label className="field w-24">Season<input className="input" type="number" min={0} max={500} value={f.season || ''} onChange={(e) => set({ season: Number(e.target.value) || 0 })} /></label>}
            </div>
          )}

          <div className="field">Times watched again<Stepper value={f.rewatches} min={0} max={999} label="rewatch" onChange={(v) => set({ rewatches: v })} /></div>

          <div className="field">Tags
            <div className="input flex flex-wrap items-center gap-1.5">
              {f.tags.map((tg) => (
                <span key={tg} className="chip">{tg}<button type="button" aria-label={'Remove tag ' + tg} onClick={() => set({ tags: f.tags.filter((x) => x !== tg) })}>×</button></span>
              ))}
              <input
                className="min-w-24 flex-1 bg-transparent outline-none" placeholder="Add a tag and press Enter" maxLength={30} aria-label="Add a tag" value={tagText}
                onChange={(e) => setTagText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag() } }}
                onBlur={() => tagText.trim() && addTag()}
              />
            </div>
          </div>

          <label className="field">Notes
            <textarea className="input min-h-24" maxLength={5000} placeholder="Your thoughts, where you stopped, who recommended it…" value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{entry ? 'Save changes' : 'Add to library'}</button>
            {entry && !entry.key.startsWith('manual:') && (
              <button type="button" className="btn" disabled={busy} onClick={refresh} title="Fetch the details from the site again"><RefreshCw className="size-3.5" /> Refresh info</button>
            )}
            {entry && <button type="button" className="btn btn-danger ml-auto" onClick={remove}><Trash2 className="size-3.5" /> Remove</button>}
          </div>
        </div>
      </div>
    </div>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{title}</h3>
    {children}
  </section>
)

function Watch({ tkey, source }: { tkey: string; source: string }) {
  const { data: w, error, loading } = useAsync(() => Api.get('/api/title/watch', { key: tkey }), [tkey])
  if (loading) return <p className="text-sm text-muted-foreground">Looking up where to watch…</p>
  if (error || !w) return <p className="text-sm text-muted-foreground">Where to watch could not be loaded: {error?.message}</p>
  const any = w.stream.length + w.rent.length + w.buy.length
  const group = (label: string, list: { name: string; url?: string }[]) =>
    list.length > 0 && (
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="w-14 text-sm">{label}</b>
        {list.map((o) => (o.url ? <a key={o.name} className="chip hover:bg-primary/20" href={o.url} target="_blank" rel="noopener noreferrer">{o.name}</a> : <span key={o.name} className="chip">{o.name}</span>))}
      </div>
    )
  return (
    <div className="flex flex-col gap-2">
      {!any ? (
        <p className="text-sm text-muted-foreground">{source === 'tmdb' ? `Not listed for ${w.country}. Change your country in Settings.` : 'No streaming links are listed.'}</p>
      ) : (
        <>{group('Stream', w.stream)}{group('Rent', w.rent)}{group('Buy', w.buy)}</>
      )}
      {any > 0 && source === 'tmdb' && <p className="text-xs text-muted-foreground">{w.credit} ({w.country})</p>}
      {w.link && <a className="text-sm text-primary underline-offset-4 hover:underline" href={w.link} target="_blank" rel="noopener noreferrer">More options</a>}
    </div>
  )
}

function Similar({ tkey, onOpen }: { tkey: string; onOpen: (t: Title) => void }) {
  const { fail } = useToast()
  const [r, setR] = useState<{ results: Title[]; library: Record<string, unknown> } | null>(null)
  const [loading, setLoading] = useState(false)
  if (loading) return <Spinner />
  if (!r) {
    return (
      <button type="button" className="btn btn-sm w-fit" onClick={async () => {
        setLoading(true)
        try { setR(await Api.get('/api/title/similar', { key: tkey })) } catch (e) { fail(e) }
        setLoading(false)
      }}>Show similar titles</button>
    )
  }
  if (!r.results.length) return <p className="text-sm text-muted-foreground">No similar titles were found.</p>
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3">{r.results.map((s) => <TitleTile key={s.key} t={s} inLibrary={!!r.library[s.key]} onOpen={onOpen} />)}</div>
}
