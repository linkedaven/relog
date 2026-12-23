import { Monitor, Moon, Sun } from 'lucide-react'
import { setTheme, useTheme, type ThemeChoice } from '@/lib/theme'

const NEXT: Record<ThemeChoice, ThemeChoice> = { auto: 'dark', dark: 'light', light: 'auto' }
const LABEL: Record<ThemeChoice, string> = { auto: 'Match my device', dark: 'Dark', light: 'Light' }

export function ThemeToggle() {
  const theme = useTheme()
  const Icon = theme === 'auto' ? Monitor : theme === 'dark' ? Moon : Sun
  return (
    <button
      type="button"
      onClick={() => setTheme(NEXT[theme])}
      aria-label={`Theme: ${LABEL[theme]}. Click to change.`}
      title={`Theme: ${LABEL[theme]}`}
      className="flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  )
}
