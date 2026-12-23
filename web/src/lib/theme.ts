import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'auto' | 'dark' | 'light'
const KEY = 'watchlog.theme' // the same key the old app used, so a saved choice carries over
const listeners = new Set<() => void>()

export function getTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'dark' || v === 'light' || v === 'auto') return v
  } catch {
    /* storage blocked */
  }
  return 'auto'
}

export function applyTheme(choice: ThemeChoice = getTheme()) {
  const dark = choice === 'dark' || (choice === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

export function setTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    /* storage blocked */
  }
  applyTheme(choice)
  listeners.forEach((l) => l())
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme())

export const useTheme = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    getTheme,
    () => 'auto' as ThemeChoice,
  )
