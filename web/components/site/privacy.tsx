import { Database, EyeOff, KeyRound, ShieldCheck } from 'lucide-react'
import { SectionHeading } from './section-heading'

const POINTS = [
  {
    icon: Database,
    title: 'Your data, your file',
    body: 'Locally it lives in data/watchlog.json. On Vercel, in your own Redis. Download a JSON copy whenever you like.',
  },
  {
    icon: KeyRound,
    title: 'Salted, hashed passwords',
    body: 'PBKDF2-SHA-256 with 120,000 rounds. Never stored in plain text, and repeated wrong guesses are slowed down.',
  },
  {
    icon: ShieldCheck,
    title: 'HttpOnly sessions',
    body: 'A session cookie scripts cannot read, lasting 30 days.',
  },
  {
    icon: EyeOff,
    title: 'Private by choice',
    body: 'Set your library to private, friends or public. Notes and tags are never shown to others.',
  },
]

export function Privacy() {
  return (
    <section id="privacy" className="scroll-mt-24 px-4 py-20 md:py-28">
      <div className="mx-auto flex max-w-6xl flex-col gap-12">
        <SectionHeading eyebrow="Data, privacy and safety" title="Clear about where everything goes." />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {POINTS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="panel flex flex-col gap-4 rounded-2xl p-6">
              <span className="flex size-10 items-center justify-center rounded-xl bg-muted">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1.5">
                <h3 className="font-medium">{title}</h3>
                <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
