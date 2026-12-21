import { ArrowUpRight } from 'lucide-react'
import { REPO_URL } from '@/lib/site'
import { Logo } from './logo'

export function SiteFooter() {
  return (
    <footer className="px-4 pb-10 pt-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-16">
        <div className="glass flex flex-col items-start justify-between gap-6 rounded-2xl p-8 md:flex-row md:items-center md:p-10">
          <div className="flex flex-col gap-2">
            <h2 className="text-balance text-2xl font-semibold tracking-tighter md:text-3xl">
              Start your log tonight.
            </h2>
            <p className="text-muted-foreground">Free, open source, and yours to host.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-foreground px-5 py-3 text-sm font-medium text-background transition-opacity hover:opacity-85"
            >
              Get it on GitHub
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
            <a
              href="#install"
              className="panel flex items-center justify-center rounded-xl px-5 py-3 text-sm font-medium transition-colors hover:bg-muted"
            >
              Read the setup
            </a>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t pt-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
          <Logo />
          <p className="text-pretty">
            Title data from TMDB and AniList. This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>
      </div>
    </footer>
  )
}
