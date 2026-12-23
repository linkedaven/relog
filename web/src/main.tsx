import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ConfirmProvider } from '@/components/confirm'
import { DetailProvider } from '@/components/detail'
import { AppShell, RequireAuth } from '@/components/shell'
import { AuthProvider } from '@/lib/auth'
import { applyTheme } from '@/lib/theme'
import { ToastProvider } from '@/lib/toast'
import Landing from '@/pages/landing'
import Library from '@/pages/library'
import Login from '@/pages/login'
import { Discover } from '@/pages/search'
import Search from '@/pages/search'
import Settings from '@/pages/settings'
import { Compare, Friends, Profile } from '@/pages/social'
import { Stats, Timeline } from '@/pages/stats'
import './globals.css'

applyTheme()

// Addresses of the old app looked like /#/stats?year=2024. Send them to the matching page.
if (location.hash.startsWith('#/')) {
  const old = location.hash.slice(1)
  history.replaceState(null, '', old === '/' ? '/library' : old.replace(/^\/login/, '/login'))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ConfirmProvider>
            <DetailProvider>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route element={<AppShell />}>
                  <Route path="/u/:name" element={<Profile />} />
                  <Route element={<RequireAuth />}>
                    <Route path="/library" element={<Library />} />
                    <Route path="/search" element={<Search />} />
                    <Route path="/discover" element={<Discover />} />
                    <Route path="/stats" element={<Stats />} />
                    <Route path="/timeline" element={<Timeline />} />
                    <Route path="/friends" element={<Friends />} />
                    <Route path="/compare/:name" element={<Compare />} />
                    <Route path="/settings" element={<Settings />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </DetailProvider>
          </ConfirmProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)
