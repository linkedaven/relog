import { Play } from 'lucide-react'

export function Logo({ name = 'Watchlog' }: { name?: string }) {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Play className="size-3.5 fill-current" aria-hidden="true" />
      </span>
      {name}
    </span>
  )
}
