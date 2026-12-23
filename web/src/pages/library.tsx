import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LayoutGrid, List, Plus } from 'lucide-react'
import { useDetail } from '@/components/detail'
import { Empty, EntryTile, Grid, Note, PageHead, Poster, Spinner } from '@/components/ui'
import { Api } from '@/lib/api'
import { fmtDate, KIND, plural, STATUS, STATUS_ORDER, yearKind } from '@/lib/format'
import { useAsync, useDebounced, useLocalState, useTitle } from '@/lib/hooks'
import type { Entry } from '@/lib/types'
import { cn } from '@/lib/utils'

const DEFAULTS = { status: '', kind: '', genre: '', year: '', tag: '', fav: false, sort: 'updated', view: 'grid', group: false }
const SORTS: [string, string][] = [
  ['updated', 'Recently updated'], ['added', 'Recently added'], ['finished', 'Finished date'], ['title', 'Title A–Z'],
  ['rating', 'My rating'], ['official', 'Official rating'], ['year', 'Release year'],
]

function Row({ e, onOpen }: { e: Entry; onOpen: (e: Entry) => void }) {
  return (
    <button type="button" onClick={() => onOpen(e)} className="panel flex items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-muted">
      <Poster t={e.title} className="w-10 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{e.title.title}</p>
        <p className="truncate text-xs text-muted-foreground">{yearKind(e.title)}{e.finishedOn ? ' · finished ' + fmtDate(e.finishedOn) : ''}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs">
        {e.favourite && <span className="text-destructive">♥</span>}
        {e.rating > 0 && <span>★ {e.rating}</span>}
        <span className="chip">{STATUS[e.status]}</span>
      </div>
    </button>
  )
}

export default function Library() {
  useTitle('Library')
  const { open } = useDetail()
  const [s, setS] = useLocalState('library', DEFAULTS)
  const [q, setQ] = useState('')
  const dq = useDebounced(q, 200)
  const { data, error, loading, reload } = useAsync(
    () => Api.get('/api/library', { status: s.status, kind: s.kind, genre: s.genre, year: s.year, tag: s.tag, q: dq, favourite: s.fav ? '1' : '', sort: s.sort }),
    [s.status, s.kind, s.genre, s.year, s.tag, dq, s.fav, s.sort],
  )
  const set = (p: Partial<typeof DEFAULTS>) => setS((cur) => ({ ...cur, ...p }))
  const f = data?.facets
  const total = f ? (Object.values(f.status) as number[]).reduce((a, b) => a + b, 0) : 0
  const onOpen = (entry: Entry) => open({ title: entry.title, entry, onChange: reload })

  const groups = useMemo(() => {
    if (!data || !s.group) return null
    const map = new Map<string, { info: NonNullable<Entry['franchise']>; items: Entry[] }>()
    const rest: Entry[] = []
    for (const e of data.entries as Entry[]) {
      if (!e.franchise) rest.push(e)
      else (map.get(e.franchise.id) ?? map.set(e.franchise.id, { info: e.franchise, items: [] }).get(e.franchise.id)!).items.push(e)
    }
    const list = [...map.values()].sort((a, b) => a.info.name.localeCompare(b.info.name))
    list.forEach((g) => g.items.sort((a, b) => (a.title.year || 0) - (b.title.year || 0)))
    return { list, rest }
  }, [data, s.group])

  const tile = (e: Entry) => (s.view === 'grid' ? <EntryTile key={e.id} entry={e} onOpen={onOpen} /> : <Row key={e.id} e={e} onOpen={onOpen} />)
  const select = (label: string, key: 'kind' | 'genre' | 'year' | 'tag', items: { value: string | number; label: string }[]) => (
    <select className="input w-auto" aria-label={label} value={s[key]} onChange={(e) => set({ [key]: e.target.value })}>
      <option value="">{label}</option>
      {items.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
    </select>
  )

  return (
    <>
      <PageHead title="Your library" sub={data?.total ? `${plural(data.total, 'title')} saved${data.shown !== data.total ? `, ${data.shown} shown` : ''}` : undefined}>
        <Link to="/search" className="btn btn-primary"><Plus className="size-4" /> Add a title</Link>
      </PageHead>

      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Lists">
        {[['', 'All', total] as const, ...STATUS_ORDER.map((st) => [st, STATUS[st], f?.status[st] || 0] as const)].map(([v, label, n]) => (
          <button
            key={v} type="button" aria-pressed={s.status === v} onClick={() => set({ status: v })}
            className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', s.status === v ? 'border-transparent bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}
          >
            {label} <span className="opacity-60">{n}</span>
          </button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <input className="input w-full sm:w-56" type="search" placeholder="Search your library" aria-label="Search your library" value={q} onChange={(e) => setQ(e.target.value)} />
        {select('Any type', 'kind', (['movie', 'series', 'anime'] as const).filter((k) => !f || f.kinds[k]).map((k) => ({ value: k, label: KIND[k] })))}
        {select('Any genre', 'genre', (f?.genres ?? []).map((g: any) => ({ value: g.name, label: `${g.name} (${g.count})` })))}
        {select('Any year', 'year', (f?.years ?? []).map((y: number) => ({ value: y, label: String(y) })))}
        {select('Any tag', 'tag', (f?.tags ?? []).map((t: any) => ({ value: t.name, label: `${t.name} (${t.count})` })))}
        <select className="input w-auto" aria-label="Sort by" value={s.sort} onChange={(e) => set({ sort: e.target.value })}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>Sort: {l}</option>)}
        </select>
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={s.fav} onChange={(e) => set({ fav: e.target.checked })} />♥ Favourites</label>
        <label className="flex cursor-pointer items-center gap-2 text-sm" title="Put prequels, sequels and collections together"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={s.group} onChange={(e) => set({ group: e.target.checked })} />Group franchises</label>
        <button type="button" className="btn btn-sm ml-auto" aria-label="Switch between grid and list" onClick={() => set({ view: s.view === 'grid' ? 'list' : 'grid' })}>
          {s.view === 'grid' ? <><List className="size-3.5" /> List view</> : <><LayoutGrid className="size-3.5" /> Grid view</>}
        </button>
      </div>

      {error && <Note kind="error">{error.message}</Note>}
      {!data && loading && <Spinner />}
      {data && !data.total && (
        <Empty title="Your library is empty" text="Search for something you have watched and add it, or type it in by hand.">
          <Link to="/search" className="btn btn-primary">Find a title</Link>
        </Empty>
      )}
      {data && data.total > 0 && !data.entries.length && <Empty title="Nothing matches" text="Try removing a filter." />}
      {data && data.entries.length > 0 && (
        <div className={cn(loading && 'opacity-60 transition-opacity')}>
          {!groups ? (
            <Grid list={s.view !== 'grid'}>{data.entries.map(tile)}</Grid>
          ) : (
            <div className="flex flex-col gap-8">
              {groups.list.map((g) => (
                <section key={g.info.id}>
                  <h2 className="mb-3 flex items-baseline gap-3 text-lg font-semibold tracking-tight">{g.info.name}<span className="text-xs font-normal text-muted-foreground">{plural(g.info.count, 'title')} in this franchise</span></h2>
                  <Grid list={s.view !== 'grid'}>{g.items.map(tile)}</Grid>
                </section>
              ))}
              {groups.rest.length > 0 && (
                <section>
                  {groups.list.length > 0 && <h2 className="mb-3 text-lg font-semibold tracking-tight">Other titles</h2>}
                  <Grid list={s.view !== 'grid'}>{groups.rest.map(tile)}</Grid>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
