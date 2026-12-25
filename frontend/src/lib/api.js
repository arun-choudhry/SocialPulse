const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim()
export const apiConfigured = Boolean(configuredBase)
const apiBase = configuredBase ? configuredBase.replace(/\/+$/, '') : ''
const tokenKey = 'socialpulse.session'
const persistKey = 'socialpulse.persist'
const accountsKey = 'socialpulse.accounts'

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

export function getSavedAccounts() {
  try {
    const raw = window.localStorage.getItem(accountsKey)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((a) => a?.uid && a?.token && a?.email) : []
  } catch {
    return []
  }
}

export function saveAccountEntry(user, token) {
  if (!user?.uid || !token) return
  try {
    const existing = getSavedAccounts().filter((a) => a.uid !== user.uid)
    const next = [
      {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Member',
        token,
        lastUsedAt: Date.now(),
      },
      ...existing,
    ].slice(0, 5)
    window.localStorage.setItem(accountsKey, JSON.stringify(next))
  } catch { /* ignore storage restrictions */ }
}

export function removeSavedAccount(uid) {
  try {
    const next = getSavedAccounts().filter((a) => a.uid !== uid)
    window.localStorage.setItem(accountsKey, JSON.stringify(next))
    return next
  } catch {
    return []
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
