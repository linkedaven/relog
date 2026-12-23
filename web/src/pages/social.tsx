/* Friends, profiles and comparing taste. */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useConfirm } from '@/components/confirm'
import { Card, Empty, MiniTile, Note, PageHead, Spinner, Stat, StatGrid, Strip } from '@/components/ui'
import { Api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { fmtDate, fmtHours, initial, plural } from '@/lib/format'
import { useAsync, useDebounced, useTitle } from '@/lib/hooks'
import { useToast } from '@/lib/toast'
import type { Person } from '@/lib/types'
import { useOpenMini } from '@/lib/use-open-mini'
import { cn } from '@/lib/utils'

const Avatar = ({ name, big }: { name: string; big?: boolean }) => (
  <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground', big ? 'size-14 text-xl' : 'size-9 text-sm')}>{initial(name)}</span>
)

function PersonRow({ p, children }: { p: Person; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={p.display} />
      <div className="min-w-0 flex-1">
        <Link className="font-medium hover:underline" to={'/u/' + p.username}>{p.display}</Link>
        <div className="text-xs text-muted-foreground">@{p.username}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">{children}</div>
    </div>
  )
}

export function Friends() {
  useTitle('Friends')
  const { toast, fail } = useToast()
  const confirm = useConfirm()
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 250)
  const [found, setFound] = useState<Person[] | null>(null)
  const { data: r, error, loading, reload } = useAsync(() => Api.get('/api/friends'), [])

  useEffect(() => {
    if (dq.length < 2) return setFound(null)
    let live = true
    Api.get('/api/users', { q: dq }).then((x) => live && setFound(x.users), (e) => live && fail(e))
    return () => { live = false }
  }, [dq, fail])

  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); reload() } catch (e) { fail(e) }
  }
  const request = (u: string) => act(async () => {
    const x = await Api.post('/api/friends/request', { username: u })
    toast(x.relation === 'friends' ? 'You are friends now.' : 'Request sent.')
    setQ('')
  })

  return (
    <>
      <PageHead title="Friends" sub="Compare your taste with people you know." />
      {loading && !r && <Spinner />}
      {error && <Note kind="error">{error.message}</Note>}
      {r && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Add a friend" className="lg:col-span-2">
            <input className="input" type="search" autoComplete="off" placeholder="Find people by username" aria-label="Find people by username" value={q} onChange={(e) => setQ(e.target.value)} />
            {found && (found.length ? (
              <div className="flex flex-col gap-3">{found.map((p) => <PersonRow key={p.username} p={p}><button type="button" className="btn btn-sm btn-primary" onClick={() => request(p.username)}>Add friend</button></PersonRow>)}</div>
            ) : <p className="text-sm text-muted-foreground">No one found.</p>)}
          </Card>

          {(r.incoming.length > 0 || r.outgoing.length > 0) && (
            <Card title="Requests" className="lg:col-span-2">
              <div className="flex flex-col gap-3">
                {r.incoming.map((p: Person) => (
                  <PersonRow key={'in' + p.username} p={p}>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => act(() => Api.post('/api/friends/accept', { username: p.username }))}>Accept</button>
                    <button type="button" className="btn btn-sm" onClick={() => act(() => Api.del('/api/friends/' + p.username))}>Decline</button>
                  </PersonRow>
                ))}
                {r.outgoing.map((p: Person) => (
                  <PersonRow key={'out' + p.username} p={p}>
                    <span className="text-xs text-muted-foreground">Waiting</span>
                    <button type="button" className="btn btn-sm" onClick={() => act(() => Api.del('/api/friends/' + p.username))}>Cancel</button>
                  </PersonRow>
                ))}
              </div>
            </Card>
          )}

          <Card title={`Your friends (${r.friends.length})`} className="lg:col-span-2">
            {r.friends.length ? (
              <div className="flex flex-col gap-3">
                {r.friends.map((p: Person) => (
                  <PersonRow key={p.username} p={p}>
                    <Link className="btn btn-sm btn-primary" to={'/compare/' + p.username}>Compare taste</Link>
                    <button type="button" className="btn btn-sm btn-danger" onClick={async () => {
                      if (await confirm({ title: `Remove ${p.display}?`, text: 'You will stop seeing each other’s libraries unless they are public.', yes: 'Remove', danger: true })) act(() => Api.del('/api/friends/' + p.username))
                    }}>Remove</button>
                  </PersonRow>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No friends yet. Search for a username above. Your friends can see your library when your visibility is set to friends or public.</p>}
          </Card>
        </div>
      )}
    </>
  )
}

export function Profile() {
  const { name = '' } = useParams()
  const { user } = useAuth()
  useTitle('@' + name)
  const openMini = useOpenMini()
  const { fail } = useToast()
  const { data: r, error, loading, reload } = useAsync(() => Api.get('/api/users/' + encodeURIComponent(name)), [name])
  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); reload() } catch (e) { fail(e) }
  }
  if (error) return <Note kind="error">{error.message}</Note>
  if (!r) return loading ? <Spinner /> : null
  const u = r.user
  const sm = r.summary
  const row = (title: string, list: any[]) => list.length > 0 && (
    <section className="flex flex-col gap-3"><h2 className="text-lg font-semibold tracking-tight">{title}</h2><Strip>{list.map((m) => <MiniTile key={m.key + (m.id ?? '')} m={m} onOpen={openMini} />)}</Strip></section>
  )
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={u.display} big />
          <div>
            <h1 className="text-2xl font-semibold tracking-tighter">{u.display}</h1>
            <p className="text-sm text-muted-foreground">@{u.username} · joined {fmtDate(u.created)} · {plural(r.friends, 'friend')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!user && <Link className="btn btn-primary" to="/login">Sign in</Link>}
          {user && r.relation === 'self' && <Link className="btn" to="/settings">Edit profile</Link>}
          {user && r.relation === 'none' && <button type="button" className="btn btn-primary" onClick={() => act(() => Api.post('/api/friends/request', { username: u.username }))}>Add friend</button>}
          {user && r.relation === 'outgoing' && <button type="button" className="btn" onClick={() => act(() => Api.del('/api/friends/' + u.username))}>Cancel request</button>}
          {user && r.relation === 'incoming' && <button type="button" className="btn btn-primary" onClick={() => act(() => Api.post('/api/friends/accept', { username: u.username }))}>Accept request</button>}
          {user && r.relation !== 'self' && r.visible && <Link className="btn btn-primary" to={'/compare/' + u.username}>Compare taste</Link>}
          {user && r.relation === 'friends' && <button type="button" className="btn btn-danger" onClick={() => act(() => Api.del('/api/friends/' + u.username))}>Remove friend</button>}
        </div>
      </div>
      {u.bio && <p className="mb-6 max-w-2xl text-pretty">{u.bio}</p>}
      {!r.visible ? (
        <Empty title={`This library is ${u.visibility === 'private' ? 'private' : 'only for friends'}`} text={u.visibility === 'private' ? 'They have chosen not to share it.' : 'Become friends to see what they have watched.'} />
      ) : (
        <div className="flex flex-col gap-8">
          <StatGrid>
            <Stat v={sm.titles} l="Titles finished" />
            <Stat v={fmtHours(sm.hours)} l="Time watched" />
            <Stat v={sm.avgRating ? `${sm.avgRating} / 10` : '–'} l="Average rating" />
            <Stat v={sm.total} l="In library" />
          </StatGrid>
          {sm.genres.length > 0 && <div className="-mt-4 flex flex-wrap gap-1.5">{sm.genres.map((g: any) => <span key={g.name} className="chip">{g.name} · {g.count}</span>)}</div>}
          {row('Favourites', r.favourites)}
          {row('Recently finished', r.recent)}
          {!r.favourites.length && !r.recent.length && <Empty title="Nothing to show yet" text="No finished titles or favourites." />}
        </div>
      )}
    </>
  )
}

function Ring({ score }: { score: number }) {
  const C = 2 * Math.PI * 60
  return (
    <svg viewBox="0 0 150 150" role="img" aria-label={`Taste match ${score} percent`} className="size-40 shrink-0">
      <circle cx="75" cy="75" r="60" fill="none" stroke="var(--muted)" strokeWidth="12" />
      <circle cx="75" cy="75" r="60" fill="none" stroke="var(--primary)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${((C * score) / 100).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 75 75)" />
      <text x="75" y="84" textAnchor="middle" className="fill-foreground text-[30px] font-semibold">{score}%</text>
      <text x="75" y="104" textAnchor="middle" className="fill-muted-foreground text-[11px]">taste match</text>
    </svg>
  )
}

export function Compare() {
  const { name = '' } = useParams()
  useTitle('Compare')
  const navigate = useNavigate()
  const openMini = useOpenMini()
  const { data: r, error, loading } = useAsync(() => Api.get('/api/compare/' + encodeURIComponent(name)), [name])
  if (error) return <div className="flex flex-col items-start gap-4"><Note kind="error">{error.message}</Note><button type="button" className="btn" onClick={() => navigate('/friends')}>Back to friends</button></div>
  if (!r) return loading ? <Spinner /> : null
  const o = r.other
  const side = (title: string, d: any) => d.count > 0 && (
    <section className="flex flex-col gap-3"><h2 className="text-lg font-semibold tracking-tight">{title} <span className="text-sm font-normal text-muted-foreground">{d.count}</span></h2><Strip>{d.sample.map((m: any) => <MiniTile key={m.key + (m.id ?? '')} m={m} onOpen={openMini} />)}</Strip></section>
  )
  return (
    <>
      <PageHead title={`You and ${o.display}`} sub={<Link className="underline-offset-4 hover:underline" to={'/u/' + o.username}>View profile</Link>} />
      <div className="flex flex-col gap-6">
        <Card>
          <div className="flex flex-col items-center gap-6 md:flex-row">
            <Ring score={r.score} />
            <div className="grid w-full flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
              <Stat v={`${r.genreMatch}%`} l="Genre overlap" />
              <Stat v={r.ratingMatch === null ? '–' : `${r.ratingMatch}%`} l={r.ratingMatch === null ? 'Rated none in common' : `Agreement on ${plural(r.ratedBoth, 'shared rating')}`} />
              <Stat v={r.shared.length} l="Titles in common" />
            </div>
          </div>
          {r.commonGenres.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-sm text-muted-foreground">You both like:</span>{r.commonGenres.map((g: string) => <span key={g} className="chip bg-primary/15">{g}</span>)}</div>}
          <p className="text-xs text-muted-foreground">The score averages genre overlap and how closely your ratings agree. With fewer than three shared ratings only genres count.</p>
        </Card>

        {r.shared.length > 0 && (
          <Card title="Titles you both have">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2 font-medium">Title</th><th className="pb-2 text-right font-medium">You</th><th className="pb-2 text-right font-medium">{o.display.slice(0, 12)}</th></tr></thead>
                <tbody>
                  {r.shared.map((t: any) => (
                    <tr key={t.key ?? t.title} className="border-t">
                      <td className="py-2 pr-4">{t.title}{t.year ? ` (${t.year})` : ''}</td>
                      <td className="py-2 text-right tabular-nums">{t.mine || '–'}</td>
                      <td className={cn('py-2 text-right tabular-nums', t.mine && t.theirs && Math.abs(t.mine - t.theirs) >= 3 && 'font-semibold text-destructive')}>{t.theirs || '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        {side('Only you have seen', r.onlyMine)}
        {side(`Only ${o.display} has seen (try these)`, r.onlyTheirs)}
      </div>
    </>
  )
}
