import { apiConfigured, apiRequest, storeSessionToken } from './api'
export { apiConfigured }

export const auth = {}
let currentUser = null
let initialized = false
let initializing = null
const listeners = new Set()

function notify() {
  initialized = true
  listeners.forEach((listener) => listener(currentUser))
}

async function initialize() {
  if (initialized) return currentUser
  if (initializing) return initializing
  initializing = (async () => {
    if (!apiConfigured) { notify(); return null }
    try { currentUser = (await apiRequest('/api/auth/me')).user || null }
    catch { currentUser = null; storeSessionToken('') }
    notify()
    return currentUser
  })()
  try { return await initializing } finally { initializing = null }
}

export function onAuthStateChanged(_auth, callback) {
  listeners.add(callback)
  if (initialized) queueMicrotask(() => { if (listeners.has(callback)) callback(currentUser) })
  else initialize().catch(() => { currentUser = null; notify() })
  return () => listeners.delete(callback)
}

export async function createUserWithEmailAndPassword(_auth, email, password, displayName) {
  const result = await apiRequest('/api/auth/register', { method: 'POST', body: { email, password, displayName } })
  currentUser = result.user
  storeSessionToken(result.token)
  notify()
  return { user: currentUser }
}

export async function signInWithEmailAndPassword(_auth, email, password) {
  const result = await apiRequest('/api/auth/login', { method: 'POST', body: { email, password } })
  currentUser = result.user
  storeSessionToken(result.token)
  notify()
  return { user: currentUser }
}

export async function signOut() {
  try { if (apiConfigured) await apiRequest('/api/auth/logout', { method: 'POST', body: {} }) }
  finally { currentUser = null; storeSessionToken(''); notify() }
}

export async function updateProfile(user, profile) {
  const result = await apiRequest('/api/auth/profile', { method: 'PATCH', body: profile })
  currentUser = result.user || { ...user, ...profile }
  notify()
  return currentUser
}

export async function sendPasswordResetEmail(_auth, email) {
  void email
  throw new Error('Password reset emails are not configured for this server yet. Contact the SocialPulse administrator to recover your account.')
}

export function setCurrentUser(user) {
  currentUser = user
  notify()
}
