import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { REPO_URL } from '@/lib/site'
import { LibraryMock } from './library-mock'

const FACTS = ['Go backend, standard library only', 'React app, built into the program', 'One file to run']

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden px-4 pb-20 pt-36 md:pb-28 md:pt-44">
      <div className="hero-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="relative mx-auto flex max-w-6xl flex-col items-center gap-14 md:gap-16">
        <div className="flex max-w-3xl flex-col items-center gap-6 text-center">
          <p className="reveal panel flex items-center gap-2 rounded-full px-3 py-1 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
            Movies, series and anime in one log
          </p>
          <h1
            className="reveal text-balance text-4xl font-semibold leading-[1.05] tracking-tighter md:text-6xl lg:text-7xl"
            style={{ animationDelay: '80ms' }}
          >
            Every title you&apos;ve finished, kept crystal clear.
          </h1>
          <p
            className="reveal max-w-xl text-pretty text-base leading-relaxed text-muted-foreground md:text-lg"
            style={{ animationDelay: '160ms' }}
          >
            Search a title and Relog fills in the synopsis, cast, runtime and where to watch from TMDB and AniList. You
            add the rating, notes and dates. It turns them into stats, a timeline and picks, and lets friends compare
            taste.
          </p>
          <div className="reveal flex flex-col gap-3 sm:flex-row" style={{ animationDelay: '240ms' }}>
            <a
              href="#install"
              className="flex items-center justify-center gap-2 rounded-xl bg-foreground px-5 py-3 text-sm font-medium text-background transition-opacity hover:opacity-85"
            >
              Run it in one command
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="panel flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition-colors hover:bg-muted"
            >
              View the source
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
          </div>
          <ul
            className="reveal flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground"
            style={{ animationDelay: '320ms' }}
          >
            {FACTS.map((fact) => (
              <li key={fact} className="flex items-center gap-2">
                <span className="size-1 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                {fact}
              </li>
            ))}
          </ul>
        </div>

        <div className="reveal w-full max-w-5xl" style={{ animationDelay: '420ms' }}>
          <LibraryMock />
        </div>
      </div>
    </section>
  )
}
