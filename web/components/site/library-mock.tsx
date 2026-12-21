import Image from 'next/image'
import { Heart, Plus, Star } from 'lucide-react'
import { cn } from '@/lib/utils'

const POSTERS = [
  { src: '/posters/kitsune-road.png', title: 'Kitsune Road', meta: 'Anime · 2019', rating: 10, fav: true },
  { src: '/posters/low-tide.png', title: 'Low Tide', meta: 'Movie · 2021', rating: 9, fav: false },
  { src: '/posters/orbit-nine.png', title: 'Orbit Nine', meta: 'Series · 2023 · Watching', progress: 62 },
  { src: '/posters/paper-lanterns.png', title: 'Paper Lanterns', meta: 'Anime · 2016', rating: 9, fav: true },
  { src: '/posters/glass-hour.png', title: 'The Glass Hour', meta: 'Movie · 2018', rating: 8, fav: false },
  { src: '/posters/northbound.png', title: 'Northbound', meta: 'Series · 2022 · Plan to watch' },
] as const

const LISTS = [
  { label: 'All', count: 214, active: true },
  { label: 'Completed', count: 187 },
  { label: 'Watching', count: 6 },
  { label: 'Plan to watch', count: 19 },
  { label: 'On hold', count: 2 },
]

const TABS = ['Library', 'Search', 'Discover', 'Stats', 'Timeline', 'Friends']

export function LibraryMock() {
  return (
    <div
      className="glass overflow-hidden rounded-2xl p-1.5"
      role="img"
      aria-label="Preview of the Watchlog library: a grid of posters with your ratings, favourites and watch progress"
    >
      <div className="overflow-hidden rounded-xl bg-card" aria-hidden="true">
        <div className="flex items-center gap-4 border-b px-4 py-3">
          <span className="flex size-6 items-center justify-center rounded-md bg-primary text-[10px] text-primary-foreground">
            {'▶'}
          </span>
          <div className="flex gap-1 overflow-hidden">
            {TABS.map((tab, i) => (
              <span
                key={tab}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs',
                  i === 0 ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground',
                  i > 2 && 'hidden sm:inline',
                )}
              >
                {tab}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4 p-4 md:p-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-base font-semibold tracking-tight">Your library</p>
              <p className="text-xs text-muted-foreground">214 titles saved</p>
            </div>
            <span className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground">
              <Plus className="size-3.5" />
              Add a title
            </span>
          </div>

          <div className="flex gap-1.5 overflow-hidden">
            {LISTS.map((list) => (
              <span
                key={list.label}
                className={cn(
                  'shrink-0 rounded-full border px-2.5 py-1 text-xs',
                  list.active ? 'border-transparent bg-foreground text-background' : 'text-muted-foreground',
                )}
              >
                {list.label} <span className="opacity-60">{list.count}</span>
              </span>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 md:grid-cols-6">
            {POSTERS.map((p, i) => (
              <div key={p.title} className={cn('flex flex-col gap-1.5', i > 2 && 'hidden md:flex')}>
                <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-muted">
                  <Image src={p.src} alt="" fill sizes="(min-width: 768px) 160px, 30vw" className="object-cover" priority={i < 3} />
                  <div className="absolute inset-x-1.5 top-1.5 flex items-center justify-between">
                    {'fav' in p && p.fav ? (
                      <span className="glass flex size-5 items-center justify-center rounded-full">
                        <Heart className="size-3 fill-destructive text-destructive" />
                      </span>
                    ) : (
                      <span />
                    )}
                    {'rating' in p && (
                      <span className="glass flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold">
                        <Star className="size-2.5 fill-foreground" />
                        {p.rating}
                      </span>
                    )}
                  </div>
                  {'progress' in p && (
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-foreground/30">
                      <div className="h-full bg-primary" style={{ width: `${p.progress}%` }} />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium">{p.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{p.meta}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
