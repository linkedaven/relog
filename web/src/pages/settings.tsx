/* Settings: profile, privacy, theme, your data (export and import), password and deleting the account. */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useConfirm } from '@/components/confirm'
import { Card, Note, PageHead } from '@/components/ui'
import { Api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { setTheme, useTheme, type ThemeChoice } from '@/lib/theme'

const COUNTRIES: [string, string][] = [['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['NZ', 'New Zealand'], ['IE', 'Ireland'],
  ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['BE', 'Belgium'], ['PT', 'Portugal'], ['SE', 'Sweden'], ['NO', 'Norway'],
  ['DK', 'Denmark'], ['FI', 'Finland'], ['PL', 'Poland'], ['CH', 'Switzerland'], ['AT', 'Austria'], ['BR', 'Brazil'], ['MX', 'Mexico'], ['AR', 'Argentina'], ['CL', 'Chile'],
  ['JP', 'Japan'], ['KR', 'South Korea'], ['SG', 'Singapore'], ['MY', 'Malaysia'], ['PH', 'Philippines'], ['TH', 'Thailand'], ['ID', 'Indonesia'], ['AE', 'United Arab Emirates'],
  ['SA', 'Saudi Arabia'], ['TR', 'Turkey'], ['ZA', 'South Africa'], ['NG', 'Nigeria'], ['KE', 'Kenya'], ['EG', 'Egypt'], ['PK', 'Pakistan'], ['BD', 'Bangladesh'], ['LK', 'Sri Lanka'], ['NP', 'Nepal']]

type Msg = { kind: 'ok' | 'error' | 'warn'; text: string } | null
const Msgs = ({ m }: { m: Msg }) => (m ? <div aria-live="polite"><Note kind={m.kind}>{m.text}</Note></div> : null)

export default function Settings() {
  useTitle('Settings')
  const { user, setUser, signOut } = useAuth()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const theme = useTheme()

  const u = user!
  const countries = COUNTRIES.some((c) => c[0] === u.country) ? COUNTRIES : [...COUNTRIES, [u.country, u.country] as [string, string]]
  const [p, setP] = useState({ display: u.display, bio: u.bio, country: u.country, visibility: u.visibility })
  const [pMsg, setPMsg] = useState<Msg>(null)
  const [file, setFile] = useState<File | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const [iMsg, setIMsg] = useState<{ m: Msg; problems: string[] }>({ m: null, problems: [] })
  const [importing, setImporting] = useState(false)
  const [pw, setPw] = useState({ cur: '', next: '' })
  const [wMsg, setWMsg] = useState<Msg>(null)
  const [delPw, setDelPw] = useState('')
  const [dMsg, setDMsg] = useState<Msg>(null)

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const r = await Api.patch('/api/me', p)
      setUser(r.user)
      setPMsg({ kind: 'ok', text: 'Saved.' })
    } catch (err) { setPMsg({ kind: 'error', text: (err as Error).message }) }
  }

  const doImport = async () => {
    if (!file) return setIMsg({ m: { kind: 'warn', text: 'Choose a .json or .csv file first.' }, problems: [] })
    setImporting(true)
    try {
      const text = await file.text()
      const fmt = /\.csv$/i.test(file.name) ? 'csv' : /\.json$/i.test(file.name) ? 'json' : ''
      const params = new URLSearchParams()
      if (fmt) params.set('format', fmt)
      if (overwrite) params.set('overwrite', '1')
      const qs = params.toString()
      const r = await Api.text('/api/import' + (qs ? '?' + qs : ''), text)
      setIMsg({ m: { kind: r.problems.length ? 'warn' : 'ok', text: `${r.added} added, ${r.updated} updated, ${r.skipped} skipped (already in your library).` }, problems: r.problems })
      setFile(null)
    } catch (err) { setIMsg({ m: { kind: 'error', text: (err as Error).message }, problems: [] }) }
    setImporting(false)
  }

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await Api.post('/api/me/password', { current: pw.cur, new: pw.next })
      setPw({ cur: '', next: '' })
      setWMsg({ kind: 'ok', text: 'Password changed. Other devices were signed out.' })
    } catch (err) { setWMsg({ kind: 'error', text: (err as Error).message }) }
  }

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!(await confirm({ title: 'Delete your account?', text: 'Everything you saved will be erased. This cannot be undone.', yes: 'Delete everything', danger: true }))) return
    try {
      await Api.del('/api/me', { password: delPw })
      await signOut('Your account was deleted.')
      navigate('/login')
    } catch (err) { setDMsg({ kind: 'error', text: (err as Error).message }) }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageHead title="Settings" />

      <form onSubmit={saveProfile}>
        <Card title="Profile">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">Display name<input className="input" maxLength={40} value={p.display} onChange={(e) => setP({ ...p, display: e.target.value })} /></label>
            <label className="field">Country (for “where to watch”)
              <select className="input" value={p.country} onChange={(e) => setP({ ...p, country: e.target.value })}>{countries.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
            </label>
          </div>
          <label className="field">About you<textarea className="input min-h-20" maxLength={200} placeholder="A line about you (optional)" value={p.bio} onChange={(e) => setP({ ...p, bio: e.target.value })} /></label>
          <label className="field">Who can see your library
            <select className="input" value={p.visibility} onChange={(e) => setP({ ...p, visibility: e.target.value as typeof p.visibility })}>
              <option value="private">Private: only you</option><option value="friends">Friends: people you accepted</option><option value="public">Public: anyone with the link</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground">Others see titles, ratings and favourites. Your notes and tags are never shown.</p>
          <Msgs m={pMsg} />
          <div className="flex gap-2"><button type="submit" className="btn btn-primary">Save profile</button><Link className="btn" to={'/u/' + u.username}>View my profile</Link></div>
        </Card>
      </form>

      <Card title="Appearance">
        <label className="field">Theme
          <select className="input" value={theme} onChange={(e) => setTheme(e.target.value as ThemeChoice)}>
            <option value="auto">Match my device</option><option value="dark">Dark</option><option value="light">Light</option>
          </select>
        </label>
      </Card>

      <Card title="Your data">
        <p className="text-sm text-muted-foreground">Your library belongs to you. Download a copy at any time, or bring in a list from a file.</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn" href="/api/export?format=json" download>Download JSON (everything)</a>
          <a className="btn" href="/api/export?format=csv" download>Download CSV (for a spreadsheet)</a>
        </div>
        <h3 className="mt-2 font-medium">Import</h3>
        <p className="text-xs text-muted-foreground">A Relog JSON or CSV file. A CSV needs a header row with at least a title column; type, status, rating and date columns are understood too (for example from a spreadsheet you kept yourself).</p>
        <label className="field">File<input className="input" type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />Replace titles that are already in my library</label>
        <button type="button" className="btn w-fit" disabled={importing} onClick={doImport}>Import file</button>
        <Msgs m={iMsg.m} />
        {iMsg.problems.length > 0 && <ul className="list-disc pl-5 text-xs text-muted-foreground">{iMsg.problems.map((x) => <li key={x}>{x}</li>)}</ul>}
      </Card>

      <form onSubmit={changePassword}>
        <Card title="Password">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">Current password<input className="input" type="password" required autoComplete="current-password" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} /></label>
            <label className="field">New password (8 or more characters)<input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
          </div>
          <Msgs m={wMsg} />
          <button type="submit" className="btn w-fit">Change password</button>
        </Card>
      </form>

      <form onSubmit={deleteAccount}>
        <Card title="Delete my account">
          <p className="text-sm text-muted-foreground">This removes your account, your whole library and your friendships for good. Download your data first if you want to keep it.</p>
          <label className="field">Your password<input className="input" type="password" required autoComplete="current-password" value={delPw} onChange={(e) => setDelPw(e.target.value)} /></label>
          <Msgs m={dMsg} />
          <button type="submit" className="btn btn-danger w-fit border-destructive/40">Delete my account</button>
        </Card>
      </form>
    </div>
  )
}
