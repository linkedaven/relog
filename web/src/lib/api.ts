/* Talks to the Go server. Every call returns the decoded JSON or throws an ApiError whose message is fit for the user. */
export class ApiError extends Error {
  status = 0
  data: any = null
}

let onUnauthorized: () => void = () => {}
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn
}

async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'watchlog' }
  const init: RequestInit = { method, headers, credentials: 'same-origin' }
  if (body !== undefined) {
    if (typeof body === 'string') {
      init.body = body
      headers['Content-Type'] = 'text/plain'
    } else {
      init.body = JSON.stringify(body)
      headers['Content-Type'] = 'application/json'
    }
  }
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError(
      method === 'GET'
        ? 'The server cannot be reached. Check that Relog is running and that you are online.'
        : 'You are offline, so this change was not saved.',
    )
  }
  let data: any = null
  try {
    data = await res.json()
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const err = new ApiError((data && data.error) || `Something went wrong (${res.status}).`)
    err.status = res.status
    err.data = data
    if (res.status === 401 && !path.startsWith('/api/auth/')) onUnauthorized()
    throw err
  }
  return data as T
}

const query = (obj: Record<string, unknown>) => {
  const p = new URLSearchParams()
  for (const k of Object.keys(obj)) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') p.set(k, String(obj[k]))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const Api = {
  get: <T = any,>(path: string, params?: Record<string, unknown>) => call<T>('GET', path + (params ? query(params) : '')),
  post: <T = any,>(path: string, body: unknown = {}) => call<T>('POST', path, body),
  patch: <T = any,>(path: string, body: unknown) => call<T>('PATCH', path, body),
  del: <T = any,>(path: string, body?: unknown) => call<T>('DELETE', path, body),
  text: <T = any,>(path: string, body: string) => call<T>('POST', path, body),
}
