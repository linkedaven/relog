import { useEffect, useState } from 'react'

/** Runs an async function whenever deps change. The previous data stays on screen while the next load runs. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: Error | null; loading: boolean }>({ data: null, error: null, loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, loading: true, error: null }))
    fn().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error) => live && setState({ data: null, error, loading: false }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { ...state, reload: () => setTick((t) => t + 1) }
}

export function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Relog`
  }, [title])
}

export function useLocalState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      return { ...initial, ...JSON.parse(localStorage.getItem('watchlog.' + key) || '{}') }
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('watchlog.' + key, JSON.stringify(v))
    } catch {
      /* storage blocked */
    }
  }, [key, v])
  return [v, setV] as const
}
