/* Statistics and the timeline. Charts are plain SVG, no library. */
import { Link, useSearchParams } from 'react-router-dom'
import { Card, Empty, MiniTile, Note, PageHead, Poster, Spinner, Stat, StatGrid, Strip } from '@/components/ui'
import { Api } from '@/lib/api'
import { fmtHours, KIND, monthName, monthShort, plural } from '@/lib/format'
import { useAsync, useTitle } from '@/lib/hooks'
import { useOpenMini } from '@/lib/use-open-mini'
import { cn } from '@/lib/utils'

/** Vertical bars. */
export function Bars({ items, color = 'var(--primary)', fmt, label }: { items: { label: string; value: number }[]; color?: string; fmt?: (v: number) => string; label: string }) {
  const W = 520, H = 190, pad = 8, top = 22, bottom = 26
  const max = Math.max(1, ...items.map((i) => i.value))
  const step = (W - pad * 2) / items.length
  const bw = Math.min(40, step * 0.64)
  const show = (v: number) => (fmt ? fmt(v) : String(v))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full text-[11px]">
      <line x1={pad} x2={W - pad} y1={H - bottom} y2={H - bottom} stroke="var(--border)" />
      {items.map((it, i) => {
        const x = pad + step * i + (step - bw) / 2
        const bh = it.value > 0 ? Math.max(2, ((H - top - bottom) * it.value) / max) : 0
        return (
          <g key={i} className="fill-muted-foreground">
            {bh > 0 && <rect x={x} y={H - bottom - bh} width={bw} height={bh} rx={4} fill={color}><title>{`${it.label}: ${show(it.value)}`}</title></rect>}
            {it.value > 0 && <text x={x + bw / 2} y={H - bottom - bh - 5} textAnchor="middle" className="fill-foreground">{show(it.value)}</text>}
            <text x={x + bw / 2} y={H - 8} textAnchor="middle">{it.label}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** Horizontal bars. */
export function HBars({ items, color = 'var(--primary)' }: { items: { label: string; value: number; note: string }[]; color?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((i) => (
        <div key={i.label} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate" title={i.label}>{i.label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.round((i.value / max) * 100))}%`, background: color }} /></div>
          <span className="text-xs text-muted-foreground">{i.note}</span>
        </div>
      ))}
    </div>
  )
}

export function Stats() {
  const [params, setParams] = useSearchParams()
  const year = params.get('year') || ''
  useTitle('Stats')
  const openMini = useOpenMini()
  const { data: s, error, loading } = useAsync(() => Api.get('/api/stats', { year }), [year])
  const go = (y: string | number) => setParams(y ? { year: String(y) } : {})

  if (error) return <Note kind="error">{error.message}</Note>
  if (!s) return loading ? <Spinner /> : null

  const sub = !s.titles
    ? 'Finish a title to see your statistics.'
    : `You ${s.year ? 'finished' : 'have finished'} ${plural(s.titles, 'title')}${s.year ? ' in ' + s.year : ''}, about ${fmtHours(s.hours)} of watching.`
  const list = (title: string, items: any[], note: (m: any) => string) =>
    items.length > 0 && (
      <Card title={title} className="min-w-0">
        <div className="flex flex-col gap-1">
          {items.map((m) => (
            <button key={m.key + (m.id ?? '')} type="button" onClick={() => openMini(m)} className="flex items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-muted">
              <Poster t={m} className="w-9 shrink-0 rounded-md" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{note(m)}</span>
            </button>
          ))}
        </div>
      </Card>
    )

  return (
    <>
      <PageHead title={s.year ? `Your ${s.year}` : 'Your statistics'} sub={sub} />
      <div className="mb-6 flex flex-wrap gap-1.5" role="group" aria-label="Year">
        {[['', 'All time'], ...s.years.map((y: number) => [String(y), String(y)])].map(([v, label]) => (
          <button key={v} type="button" aria-pressed={String(s.year || '') === v} onClick={() => go(v)}
            className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', String(s.year || '') === v ? 'border-transparent bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}>
            {label}
          </button>
        ))}
      </div>

      {!s.titles ? (
        <Empty title="Nothing here yet" text={s.year ? `No titles were finished in ${s.year}.` : 'Mark titles as completed with a finish date and your statistics appear here.'}>
          <Link to="/search" className="btn btn-primary">Add a title</Link>
        </Empty>
      ) : (
        <div className={cn('flex flex-col gap-6', loading && 'opacity-60')}>
          <StatGrid>
            <Stat v={s.titles} l="Titles finished" />
            <Stat v={fmtHours(s.hours)} l="Time watched" />
            <Stat v={s.episodes.toLocaleString()} l="Episodes and films" />
            <Stat v={s.rated ? `${s.avgRating} / 10` : '–'} l="Average rating" />
            <Stat v={s.favourites} l="Favourites" />
            <Stat v={s.rewatches} l="Rewatches" />
          </StatGrid>
          {s.estimated && <p className="-mt-3 text-xs text-muted-foreground">Time is an estimate where a site does not list a length: a typical film, episode or anime episode length is used.</p>}

          <div className="grid gap-4 md:grid-cols-2">
            <Card title={s.year ? 'Titles finished each month' : 'Titles finished, last 12 months'}>
              <Bars label="Titles finished per month" items={s.byMonth.map((m: any) => ({ label: monthShort(m.period), value: m.count }))} />
            </Card>
            {!s.year && s.byYear.length > 1 && (
              <Card title="Titles finished each year"><Bars color="#4c8dff" label="Titles finished per year" items={s.byYear.map((y: any) => ({ label: y.period, value: y.count }))} /></Card>
            )}
            <Card title="Hours each month">
              <Bars color="#8b5cf6" label="Hours watched per month" fmt={(v) => String(Math.round(v))} items={s.byMonth.map((m: any) => ({ label: monthShort(m.period), value: m.hours }))} />
            </Card>
            {s.genres.length > 0 && (
              <Card title="Top genres"><HBars items={s.genres.map((g: any) => ({ label: g.name, value: g.count, note: g.count + (g.avgRating ? ' · ★ ' + g.avgRating : '') }))} /></Card>
            )}
            <Card title="How you rate">
              {s.rated ? <Bars color="#f59e0b" label="Number of titles for each rating" items={s.ratings.map((n: number, i: number) => ({ label: String(i + 1), value: n }))} /> : <p className="text-sm text-muted-foreground">Rate titles to see this chart.</p>}
            </Card>
            <Card title="Movies, series and anime">
              <HBars items={Object.keys(s.byKind).map((k) => ({ label: KIND[k], value: s.byKind[k].count, note: `${s.byKind[k].count} · ${fmtHours(s.byKind[k].hours)}` }))} />
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {list('Highest rated', s.topRated, (m) => '★ ' + m.rating)}
            {list('Watched again', s.mostRewatched, (m) => m.rewatches + 'x again')}
            {s.longest && list('Longest to watch', [s.longest], (m) => fmtHours(m.hours))}
          </div>
        </div>
      )}
    </>
  )
}

export function Timeline() {
  useTitle('Timeline')
  const openMini = useOpenMini()
  const { data: r, error, loading } = useAsync(() => Api.get('/api/timeline'), [])
  return (
    <>
      <PageHead title="Timeline" sub="What you finished, month by month." />
      {loading && <Spinner />}
      {error && <Note kind="error">{error.message}</Note>}
      {r && !r.months.length && (
        <Empty title="No dated titles yet" text="Titles you complete with a finish date appear here."><Link to="/search" className="btn btn-primary">Add a title</Link></Empty>
      )}
      {r && r.months.length > 0 && (
        <div className="flex flex-col gap-8">
          {r.undated > 0 && <p className="text-sm text-muted-foreground">{plural(r.undated, 'completed title')} without a finish date {r.undated === 1 ? 'is' : 'are'} not shown.</p>}
          {r.months.map((m: any) => (
            <section key={m.month} className="grid gap-3 md:grid-cols-[11rem_1fr]">
              <h2 className="flex flex-col text-lg font-semibold tracking-tight">
                {monthName(m.month)}
                <span className="text-xs font-normal text-muted-foreground">{plural(m.entries.length, 'title')} · {fmtHours(m.hours)}</span>
              </h2>
              <Strip>{m.entries.map((e: any) => <MiniTile key={e.id ?? e.key} m={e} onOpen={openMini} />)}</Strip>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
