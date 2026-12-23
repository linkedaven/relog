const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const KIND: Record<string, string> = { movie: 'Movie', series: 'Series', anime: 'Anime' }
export const STATUS: Record<string, string> = {
  completed: 'Completed',
  watching: 'Watching',
  planned: 'Plan to watch',
  on_hold: 'On hold',
  dropped: 'Dropped',
}
export const STATUS_ORDER = ['completed', 'watching', 'planned', 'on_hold', 'dropped'] as const

export function fmtDate(iso?: string) {
  if (!iso) return ''
  const p = iso.split('-')
  if (p.length < 3) return iso
  return `${Number(p[2])} ${MONTHS[Number(p[1]) - 1].slice(0, 3)} ${p[0]}`
}
export const monthName = (ym: string) => {
  const p = ym.split('-')
  return `${MONTHS[Number(p[1]) - 1]} ${p[0]}`
}
export const monthShort = (ym: string) => MONTHS[Number(ym.split('-')[1]) - 1].slice(0, 3)

export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const plural = (n: number, one: string, many?: string) => `${n} ${n === 1 ? one : many || one + 's'}`

export function fmtHours(hours: number) {
  if (!hours) return '0 h'
  if (hours >= 48) return `${Math.round(hours).toLocaleString()} h`
  return `${Math.round(hours * 10) / 10} h`
}
export function fmtRuntime(min?: number) {
  if (!min) return ''
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim() : `${min} min`
}
export const yearKind = (t: { kind: string; year?: number }) => [KIND[t.kind], t.year || ''].filter(Boolean).join(' · ')
export const initial = (name?: string) => (name || '?').trim().charAt(0).toUpperCase()
