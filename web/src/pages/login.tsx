import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Logo } from '@/components/site/logo'
import { Note } from '@/components/ui'
import { Api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { cn } from '@/lib/utils'

export default function Login() {
  useTitle('Sign in')
  const { user, config, setUser, error: bootError } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'login' | 'register'>(params.get('mode') === 'register' ? 'register' : 'login')
  const [name, setName] = useState('')
  const [display, setDisplay] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const signup = !config || config.signup !== false
  if (user) return <Navigate to="/library" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const body: Record<string, string> = { username: name, password: pass }
      if (mode === 'register') body.display = display
      const r = await Api.post('/api/auth/' + mode, body)
      setUser(r.user)
      navigate('/library')
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="hero-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="glass relative w-full max-w-md rounded-2xl p-7 md:p-8">
        <Link to="/" aria-label="Back to the home page" className="mb-6 block w-fit"><Logo /></Link>
        <h1 className="text-2xl font-semibold tracking-tighter">{mode === 'login' ? 'Welcome back' : 'Create your log'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Keep every movie, series and anime you have finished, with the details from TMDB and AniList.</p>

        {signup && (
          <div role="tablist" className="panel mt-6 flex gap-1 rounded-xl p-1">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m} type="button" role="tab" aria-selected={mode === m}
                onClick={() => { setMode(m); setError('') }}
                className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors', mode === m ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
              >
                {m === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-4">
          <label className="field">Username
            <input className="input" autoFocus required maxLength={20} autoCapitalize="none" spellCheck={false} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {mode === 'register' && (
            <label className="field">Display name (optional)
              <input className="input" maxLength={40} autoComplete="nickname" value={display} onChange={(e) => setDisplay(e.target.value)} />
            </label>
          )}
          <label className="field">{mode === 'register' ? 'Password (at least 8 characters)' : 'Password'}
            <input className="input" type="password" required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pass} onChange={(e) => setPass(e.target.value)} />
          </label>
          <div aria-live="assertive">{(error || bootError) && <Note kind="error">{error || bootError}</Note>}</div>
          <button type="submit" className="btn btn-primary py-2.5" disabled={busy}>{mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
      </div>
    </div>
  )
}
