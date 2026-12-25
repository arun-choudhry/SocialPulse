const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim()
export const apiConfigured = Boolean(configuredBase)
const apiBase = configuredBase ? configuredBase.replace(/\/+$/, '') : ''
const tokenKey = 'socialpulse.session'
const persistKey = 'socialpulse.persist'

export function sessionToken() {
  try {
    return window.localStorage.getItem(tokenKey) || window.sessionStorage.getItem(tokenKey) || ''
  } catch {
    return ''
  }
}

export function storeSessionToken(token, rememberMe = true) {
  try {
    if (!token) {
      window.localStorage.removeItem(tokenKey)
      window.sessionStorage.removeItem(tokenKey)
      window.localStorage.removeItem(persistKey)
      return
    }
    if (rememberMe) {
      window.localStorage.setItem(tokenKey, token)
      window.localStorage.setItem(persistKey, '1')
      window.sessionStorage.removeItem(tokenKey)
    } else {
      window.sessionStorage.setItem(tokenKey, token)
      window.localStorage.removeItem(tokenKey)
      window.localStorage.removeItem(persistKey)
    }
  } catch {
    // Private browsing may restrict storage; in-memory session still works for the current tab.
  }
}

export async function apiRequest(path, options = {}) {
  if (!apiConfigured) {
    throw new Error('Set VITE_API_BASE_URL to your SocialPulse Spring API URL, then rebuild the frontend.')
  }
  const url = new URL(`${apiBase}${path}`, window.location.origin)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('The SocialPulse API must use HTTPS outside local development.')
  }
  const headers = new Headers(options.headers || {})
  const token = sessionToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  let response
  try {
    response = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'omit',
      cache: 'no-store',
    })
  } catch {
    throw new Error('Could not reach the SocialPulse API. Check its URL and deployment status.')
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'The SocialPulse API request failed.')
    error.status = response.status
    if (response.status === 401) error.code = 'auth/invalid-credential'
    if (response.status === 403) error.code = 'permission-denied'
    if (response.status === 429) error.code = 'auth/too-many-requests'
    throw error
  }
  return result
}
