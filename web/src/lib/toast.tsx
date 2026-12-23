import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { cn } from './utils'

type Kind = 'info' | 'warn' | 'error'
interface Toast {
  id: number
  text: string
  kind: Kind
}
const Ctx = createContext<{ toast: (text: string, kind?: Kind) => void; fail: (e: unknown) => void }>({ toast: () => {}, fail: () => {} })
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const toast = useCallback((text: string, kind: Kind = 'info') => {
    const id = Date.now() + Math.random()
    setItems((l) => [...l, { id, text, kind }])
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500)
  }, [])
  const fail = useCallback((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'), [toast])
  return (
    <Ctx.Provider value={{ toast, fail }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'glass pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg',
              t.kind === 'error' && 'text-destructive',
              t.kind === 'warn' && 'text-amber-600 dark:text-amber-300',
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
