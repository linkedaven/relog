import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Heart, Star, X } from 'lucide-react'
import { KIND, STATUS, yearKind } from '@/lib/format'
import type { Entry, Mini, Title } from '@/lib/types'
import { cn } from '@/lib/utils'

export function Spinner() {
  return <div role="status" aria-label="Loading" className="mx-auto my-12 size-7 animate-spin rounded-full border-2 border-muted border-t-primary" />
}

export function Note({ kind = 'info', children }: { kind?: 'info' | 'ok' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div
      role={kind === 'error' ? 'alert' : undefined}
      className={cn(
        'rounded-xl px-4 py-3 text-sm',
        kind === 'info' && 'bg-muted',
        kind === 'ok' && 'bg-primary/15',
        kind === 'warn' && 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
        kind === 'error' && 'bg-destructive/10 text-destructive',
      )}
    >
      {children}
    </div>
  )
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="panel mx-auto my-8 flex max-w-md flex-col items-center gap-3 rounded-2xl p-8 text-center">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-pretty text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  )
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tighter md:text-3xl">{title}</h1>
        {sub && <div className="mt-1 text-sm text-muted-foreground">{sub}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function Card({ className, title, children }: { className?: string; title?: string; children: ReactNode }) {
  return (
    <section className={cn('panel flex flex-col gap-4 rounded-2xl p-5 md:p-6', className)}>
      {title && <h2 className="text-base font-semibold tracking-tight">{title}</h2>}
      {children}
    </section>
  )
}

export function Stat({ v, l }: { v: ReactNode; l: string }) {
  return (
    <div className="panel rounded-2xl px-4 py-4">
      <div className="text-2xl font-semibold tracking-tighter">{v}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{l}</div>
    </div>
  )
}

export const StatGrid = ({ children }: { children: ReactNode }) => (
  <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{children}</div>
)

export const Grid = ({ children, list }: { children: ReactNode; list?: boolean }) => (
  <div className={list ? 'flex flex-col gap-2' : 'grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-3 gap-y-5'}>{children}</div>
)

// ------------------------------------------------------------------ dialogs

export function Modal({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        'm-auto max-h-[92vh] w-[min(980px,calc(100%-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm',
        className,
      )}
    >
      {open && children}
    </dialog>
  )
}

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className="glass absolute right-3 top-3 z-10 flex size-8 items-center justify-center rounded-full text-foreground"
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  )
}

// ------------------------------------------------------------------ posters and tiles

export function Poster({ t, className, children }: { t: { title: string; poster?: string }; className?: string; children?: ReactNode }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={cn('relative aspect-[2/3] overflow-hidden rounded-xl bg-muted ring-1 ring-border', className)}>
      <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-xs text-muted-foreground">{t.title}</span>
      {t.poster && !failed && (
        <img src={t.poster} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
      )}
      {children}
    </div>
  )
}

function Corner({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="absolute inset-x-1.5 top-1.5 flex items-start justify-between">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  )
}

const RatePill = ({ n, title = 'Your rating' }: { n: number; title?: string }) => (
  <span className="pill" title={title}>
    <Star className="size-2.5 fill-current" aria-hidden="true" />
    {n}
  </span>
)

const tileClass = 'group flex min-w-0 flex-col gap-1.5 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
const Meta = ({ name, meta }: { name: string; meta: string }) => (
  <div className="min-w-0">
    <p className="truncate text-sm font-medium">{name}</p>
    <p className="truncate text-xs text-muted-foreground">{meta}</p>
  </div>
)

export function EntryTile({ entry, onOpen }: { entry: Entry; onOpen: (e: Entry) => void }) {
  const t = entry.title
  const pct = entry.status === 'watching' && t.episodes ? Math.min(100, Math.round((entry.progress / t.episodes) * 100)) : null
  const meta = [yearKind(t), entry.status !== 'completed' ? STATUS[entry.status] : ''].filter(Boolean).join(' · ')
  return (
    <button type="button" className={tileClass} onClick={() => onOpen(entry)} aria-label={`${t.title}, ${STATUS[entry.status]}`}>
      <Poster t={t} className="transition-transform group-hover:-translate-y-0.5">
        <Corner
          left={entry.favourite && <span className="pill" title="Favourite"><Heart className="size-2.5 fill-destructive text-destructive" /></span>}
          right={entry.rating > 0 && <RatePill n={entry.rating} />}
        />
        {pct !== null && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-foreground/30">
            <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
        )}
      </Poster>
      <Meta name={t.title} meta={meta} />
    </button>
  )
}

export function TitleTile({ t, inLibrary, because, onOpen }: { t: Title; inLibrary?: boolean; because?: string[]; onOpen: (t: Title) => void }) {
  return (
    <button type="button" className={tileClass} onClick={() => onOpen(t)} aria-label={t.title}>
      <Poster t={t} className="transition-transform group-hover:-translate-y-0.5">
        <Corner
          left={inLibrary && <span className="pill text-primary">In library</span>}
          right={!!t.rating && <RatePill n={t.rating!} title={`Rating on ${t.source === 'anilist' ? 'AniList' : 'TMDB'}`} />}
        />
      </Poster>
      <Meta name={t.title} meta={yearKind(t)} />
      {because && because.length > 0 && <p className="text-xs text-primary">Because you liked {because.slice(0, 2).join(' and ')}</p>}
    </button>
  )
}

export function MiniTile({ m, onOpen }: { m: Mini; onOpen: (m: Mini) => void }) {
  return (
    <button type="button" className={cn(tileClass, 'w-32 shrink-0')} onClick={() => onOpen(m)} aria-label={m.title}>
      <Poster t={m} className="transition-transform group-hover:-translate-y-0.5">
        {!!m.rating && <Corner right={<RatePill n={m.rating} />} />}
      </Poster>
      <Meta name={m.title} meta={[KIND[m.kind], m.year || ''].filter(Boolean).join(' · ')} />
    </button>
  )
}

export const Strip = ({ children }: { children: ReactNode }) => <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">{children}</div>

// ------------------------------------------------------------------ small widgets

export function RatingPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div role="group" aria-label="Your rating out of 10" className="flex flex-wrap gap-1">
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          aria-label={`Rate ${n} out of 10`}
          onClick={() => onChange(value === n ? 0 : n)}
          className={cn('size-8 rounded-lg border text-sm font-medium transition-colors', value === n ? 'border-transparent bg-primary text-primary-foreground' : 'hover:bg-muted')}
        >
          {n}
        </button>
      ))}
    </div>
  )
}

export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number | null; onChange: (v: number) => void; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className="btn btn-sm" aria-label={`One less ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b className="min-w-8 text-center tabular-nums" aria-live="polite">{value}</b>
      <button type="button" className="btn btn-sm" aria-label={`One more ${label}`} disabled={max !== null && value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  )
}
