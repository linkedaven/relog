import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Api, setUnauthorizedHandler } from './api'
import { useToast } from './toast'
import type { Config, User } from './types'

interface AuthState {
  user: User | null
  config: Config | null
  loading: boolean
  error: string
  setUser: (u: User | null) => void
  signOut: (message?: string) => Promise<void>
}
const Ctx = createContext<AuthState>(null as unknown as AuthState)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast()
  const [user, setUser] = useState<User | null>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    Api.get('/api/me')
      .then((me) => {
        setConfig(me.config)
        setUser(me.user)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
    setUnauthorizedHandler(() => {
      setUser((u) => {
        if (u) toast('Please sign in again.', 'warn')
        return null
      })
    })
  }, [toast])

  const signOut = useCallback(
    async (message?: string) => {
      try {
        await Api.post('/api/auth/logout')
      } catch {
        /* already signed out */
      }
      try {
        localStorage.removeItem('watchlog.library')
      } catch {
        /* storage blocked */
      }
      setUser(null)
      if (message) toast(message)
    },
    [toast],
  )

  return <Ctx.Provider value={{ user, config, loading, error, setUser, signOut }}>{children}</Ctx.Provider>
}
