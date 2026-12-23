import { APP_NAME } from '@/lib/site'

export function Logo({ name = APP_NAME }: { name?: string }) {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <img src="/logo.svg" alt="" className="size-7" />
      {name}
    </span>
  )
}
