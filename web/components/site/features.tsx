import Image from 'next/image'
import { CloudOff, FileSpreadsheet, Layers, SunMoon, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SectionHeading } from './section-heading'

const MONTHS = [
  { m: 'J', h: 18 },
  { m: 'F', h: 26 },
  { m: 'M', h: 14 },
  { m: 'A', h: 32 },
  { m: 'M', h: 22 },
  { m: 'J', h: 41 },
  { m: 'J', h: 37 },
  { m: 'A', h: 29 },
  { m: 'S', h: 20 },
  { m: 'O', h: 34 },
  { m: 'N', h: 45 },
  { m: 'D', h: 38 },
]
const MAX_HOURS = 45

const EXTRAS = [
  { icon: FileSpreadsheet, title: 'Import and export', body: 'JSON or CSV. Any CSV with a title column works.' },
  { icon: Layers, title: 'Franchise grouping', body: 'Prequels, sequels and collections shown together.' },
  { icon: CloudOff, title: 'Works offline', body: 'Your last library, stats and friends stay readable.' },
  { icon: SunMoon, title: 'Light, dark or auto', body: 'And a layout that works on a phone.' },
]

function Card({ className, title, body, children }: { className?: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <article className={cn('panel flex flex-col gap-6 overflow-hidden rounded-2xl p-6 md:p-7', className)}>
      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{body}</p>
      </div>
      <div className="mt-auto">{children}</div>
    </article>
  )
}

export function Features() {
  return (
    <section id="features" className="scroll-mt-24 px-4 py-20 md:py-28">
      <div className="mx-auto flex max-w-6xl flex-col gap-12">
        <SectionHeading
          eyebrow="What it does"
          title="Your record, the facts, and what they add up to."
          body="Everything from the sites is fetched for you. Everything personal stays yours."
        />

        <div className="grid gap-4 md:grid-cols-6">
          <Card
            className="md:col-span-3"
            title="Your library"
            body="Ratings from 1 to 10, notes, tags, favourites, start and finish dates, rewatches and the episode you're on. Filter by list, type, genre, year or tag."
          >
            <div className="flex flex-col gap-3" aria-hidden="true">
              <div className="flex flex-wrap gap-1.5">
                {['Completed', 'Watching', 'Plan to watch', 'On hold', 'Dropped'].map((l, i) => (
                  <span
                    key={l}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs',
                      i === 1 ? 'border-transparent bg-primary text-primary-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {l}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-muted p-3 text-sm">
                <TriangleAlert className="size-4 shrink-0" />
                <span className="text-pretty">
                  <span className="font-medium">Low Tide</span> is already in your library.
                </span>
              </div>
            </div>
          </Card>

          <Card
            className="md:col-span-3"
            title="Details, filled in"
            body="Synopsis, cast, directors or studio, runtime, episodes and the official site, from TMDB and AniList. Plus where to watch in your country."
          >
            <div className="flex items-center gap-4 rounded-xl bg-muted p-3" aria-hidden="true">
              <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-md">
                <Image src="/posters/paper-lanterns.png" alt="" fill sizes="64px" className="object-cover" />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <div>
                  <p className="truncate text-sm font-medium">Paper Lanterns</p>
                  <p className="truncate text-xs text-muted-foreground">Anime · 2016 · 12 episodes · 24 min</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['Drama', 'Slice of life', 'Streaming on 2 services'].map((t) => (
                    <span key={t} className="rounded-md bg-card px-2 py-0.5 text-[11px]">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card
            className="md:col-span-4"
            title="Statistics and a timeline"
            body="Titles finished, hours watched, episodes and average rating, for all time or one year. Charts by month, genre and rating, and a timeline of what you finished."
          >
            <div className="flex flex-col gap-4" aria-hidden="true">
              <div className="grid grid-cols-3 gap-3">
                {[
                  ['187', 'titles finished'],
                  ['356 h', 'watched this year'],
                  ['8.1', 'average rating'],
                ].map(([v, l]) => (
                  <div key={l} className="rounded-xl bg-muted p-3">
                    <p className="text-xl font-semibold tracking-tight">{v}</p>
                    <p className="text-xs text-muted-foreground">{l}</p>
                  </div>
                ))}
              </div>
              <div className="flex h-28 items-end gap-1.5">
                {MONTHS.map((month, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                    <div
                      className={cn('w-full rounded-t-md', i === 10 ? 'bg-primary' : 'bg-foreground/10')}
                      style={{ height: `${(month.h / MAX_HOURS) * 100}%` }}
                    />
                    <span className="font-mono text-[10px] text-muted-foreground">{month.m}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card
            className="md:col-span-2"
            title="Friends"
            body="Send requests, choose who sees your library, and compare taste. Notes and tags are never shown."
          >
            <div className="flex items-center gap-4" aria-hidden="true">
              <div
                className="relative flex size-20 shrink-0 items-center justify-center rounded-full"
                style={{ background: 'conic-gradient(var(--primary) 0 87%, var(--muted) 87% 100%)' }}
              >
                <div className="flex size-16 items-center justify-center rounded-full bg-card text-lg font-semibold">
                  87
                </div>
              </div>
              <div className="text-sm">
                <p className="font-medium">You and Mira</p>
                <p className="text-muted-foreground">42 titles in common</p>
              </div>
            </div>
          </Card>
        </div>

        <ul className="grid gap-x-8 gap-y-6 border-t pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {EXTRAS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex gap-3">
              <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium">{title}</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
