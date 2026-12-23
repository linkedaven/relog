import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SectionHeading } from './section-heading'

type Step = { text: string; code?: string }

const TABS: { id: string; label: string; intro: string; steps: Step[] }[] = [
  {
    id: 'local',
    label: 'On your computer',
    intro: 'Needs Go 1.22 or newer. Your data is kept in a JSON file next to the program.',
    steps: [
      { text: 'From the project folder, start it. Your browser opens at 127.0.0.1:8080.', code: 'go run ./cmd/api' },
      { text: 'Or build a single program you can start any time.', code: 'go build -o relog ./cmd/api' },
      {
        text: 'Anime works straight away. For movies and series, paste a free TMDB key into config.json.',
        code: '{\n  "port": 8080,\n  "tmdb_api_key": "your key here"\n}',
      },
    ],
  },
  {
    id: 'develop',
    label: 'Develop',
    intro: 'Needs Go 1.22 and Node 20 with pnpm. The React app lives in web/ and talks to the Go server through a proxy.',
    steps: [
      { text: 'Start the Go server without opening a browser.', code: 'go run ./cmd/api -no-browser' },
      { text: 'In another terminal, start the React app with live reload at localhost:5173.', code: 'cd web\npnpm install\npnpm dev' },
      { text: 'Build it into frontend/dist, which the Go program embeds.', code: 'pnpm build\ncd ..\ngo build -o relog ./cmd/api' },
    ],
  },
  {
    id: 'vercel',
    label: 'On Vercel',
    intro: 'Data lives in a free Upstash Redis database, saved as one compressed, versioned document.',
    steps: [
      { text: 'Import the repository on vercel.com. The Go preset is already set in vercel.json.' },
      { text: 'Under Storage, add Upstash Redis and connect it. The address and token are added for you.' },
      { text: 'Add your TMDB key as an environment variable, then deploy.', code: 'TMDB_API_KEY=your-key' },
      { text: 'Once your friends have accounts, close signups and redeploy.', code: 'OPEN_SIGNUP=false' },
    ],
  },
]

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="group relative">
      <pre className="overflow-x-auto rounded-xl bg-code p-4 pr-12 font-mono text-sm leading-relaxed text-code-foreground ring-1 ring-border">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1600)
        }}
        className="absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-lg text-code-foreground/70 transition-colors hover:bg-code-foreground/10 hover:text-code-foreground"
        aria-label={copied ? 'Copied' : 'Copy to clipboard'}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </button>
    </div>
  )
}

export function Install() {
  const [active, setActive] = useState(TABS[0].id)
  const tab = TABS.find((t) => t.id === active) ?? TABS[0]

  return (
    <section id="install" className="scroll-mt-24 px-4 py-20 md:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[1fr_1.3fr]">
        <div className="flex flex-col gap-8">
          <SectionHeading
            eyebrow="Install"
            title="Nothing to download but Go."
            body="The backend uses only the Go standard library. The React app is built once and compiled into the program, so what you run is still a single file."
          />
          <div role="tablist" aria-label="Where to run Relog" className="panel flex w-fit gap-1 rounded-xl p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={active === t.id}
                aria-controls={`panel-${t.id}`}
                onClick={() => setActive(t.id)}
                className={cn(
                  'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
                  active === t.id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          className="glass flex flex-col gap-6 rounded-2xl p-6 md:p-8"
        >
          <p className="text-pretty leading-relaxed text-muted-foreground">{tab.intro}</p>
          <ol className="flex flex-col gap-6">
            {tab.steps.map((step, i) => (
              <li key={step.text} className="flex gap-4">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-semibold text-primary-foreground">
                  {i + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <p className="text-pretty text-sm leading-relaxed">{step.text}</p>
                  {step.code && <CodeBlock code={step.code} />}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
