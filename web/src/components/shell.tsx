import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { Logo } from './site/logo'
import { ThemeToggle } from './site/theme-toggle'
import { Spinner } from './ui'

const NAV = [
  ['/library', 'Library'],
  ['/search', 'Search'],
  ['/discover', 'Discover'],
  ['/stats', 'Stats'],
  ['/timeline', 'Timeline'],
  ['/friends', 'Friends'],
] as const

export function AppShell() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  return (
    <div className="min-h-screen">
      <a href="#view" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
        <div className="glass mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl px-3 py-2">
          <Link to={user ? '/library' : '/'} aria-label="Relog"><Logo /></Link>
          {user && (
            <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto md:order-none md:ml-4 md:w-auto md:flex-1">
              {NAV.map(([to, label]) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) => cn('shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors', isActive ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
                >
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {user ? (
              <>
                <Link to="/settings" className="hidden max-w-32 truncate rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground sm:block" title={`Signed in as @${user.username}. Open settings.`}>
                  {user.display}
                </Link>
                <ThemeToggle />
                <button type="button" className="btn btn-sm" onClick={async () => { await signOut(); navigate('/login') }}>Sign out</button>
              </>
            ) : (
              <>
                <ThemeToggle />
                <Link to="/login" className="btn btn-sm btn-primary">Sign in</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="view" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 outline-none">
        <Outlet />
      </main>
    </div>
  )
}

export function RequireAuth() {
  const { user, loading, error } = useAuth()
  if (loading) return <Spinner />
  if (error) return <div className="mx-auto max-w-md p-8 text-center text-destructive">{error}</div>
  return user ? <Outlet /> : <Navigate to="/login" replace />
}
