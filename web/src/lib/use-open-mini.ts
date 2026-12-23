import { useDetail } from '@/components/detail'
import { Api } from './api'
import { useToast } from './toast'
import type { Mini } from './types'

/** Opens a short entry (from the stats page, a profile or a comparison) in the details dialog. */
export function useOpenMini(onChange?: () => void) {
  const { open } = useDetail()
  const { fail } = useToast()
  return async (m: Mini) => {
    try {
      if (m.id) {
        const r = await Api.get('/api/library/' + m.id)
        open({ title: r.entry.title, entry: r.entry, onChange })
      } else {
        open({
          title: { key: m.key, source: m.key.split(':')[0], kind: m.kind, title: m.title, year: m.year, poster: m.poster, genres: [], detailed: m.key.startsWith('manual:') },
          entry: null,
          onChange,
        })
      }
    } catch (e) {
      fail(e)
    }
  }
}
