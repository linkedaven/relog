import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Modal } from './ui'

interface Ask {
  title: string
  text: string
  yes?: string
  danger?: boolean
}
const Ctx = createContext<(a: Ask) => Promise<boolean>>(() => Promise.resolve(false))
export const useConfirm = () => useContext(Ctx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null)
  const resolver = useRef<(v: boolean) => void>(() => {})
  const confirm = useCallback(
    (a: Ask) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve
        setAsk(a)
      }),
    [],
  )
  const done = (v: boolean) => {
    setAsk((cur) => {
      if (cur) resolver.current(v)
      return null
    })
  }
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <Modal open={!!ask} onClose={() => done(false)} className="w-[min(440px,calc(100%-1.5rem))]">
        {ask && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="text-lg font-semibold tracking-tight">{ask.title}</h2>
            <p className="text-sm text-muted-foreground">{ask.text}</p>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => done(false)}>Cancel</button>
              <button type="button" className={ask.danger ? 'btn btn-dark bg-destructive text-white hover:bg-destructive/85' : 'btn btn-primary'} onClick={() => done(true)}>
                {ask.yes || 'OK'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </Ctx.Provider>
  )
}
