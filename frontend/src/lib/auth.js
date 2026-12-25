import { apiConfigured, apiRequest, sessionToken, storeSessionToken } from './api'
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
    if (!apiConfigured || !sessionToken()) {
      currentUser = null
      notify()
      return null
    }
    try {
      currentUser = (await apiRequest('/api/auth/me')).user || null
    } catch {
      currentUser = null
      storeSessionToken('')
    }
    notify()
    return currentUser
  })()
  try {
    return await initializing
  } finally {
    initializing = null
  }
}

export function onAuthStateChanged(_auth, callback) {
  listeners.add(callback)
  if (initialized) {
    queueMicrotask(() => { if (listeners.has(callback)) callback(currentUser) })
  } else {
    initialize().catch(() => { currentUser = null; notify() })
  }
  return () => listeners.delete(callback)
}

export async function createUserWithEmailAndPassword(_auth, email, password, displayName, options = {}) {
  const result = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      email,
      password,
      displayName,
      rememberMe: options.rememberMe !== false,
      consentVersion: options.consentVersion || '2026-12',
    },
  })
  currentUser = result.user
  storeSessionToken(result.token, options.rememberMe !== false)
  notify()
  return { user: currentUser }
}

export async function signInWithEmailAndPassword(_auth, email, password, options = {}) {
  const result = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password, rememberMe: options.rememberMe !== false },
  })
  currentUser = result.user
  storeSessionToken(result.token, options.rememberMe !== false)
  notify()
  return { user: currentUser }
}

export async function signOut() {
  try {
    if (apiConfigured && sessionToken()) {
      await apiRequest('/api/auth/logout', { method: 'POST', body: {} })
    }
  } finally {
    currentUser = null
    storeSessionToken('')
    notify()
  }
}

export async function updateProfile(user, profile) {
  const result = await apiRequest('/api/auth/profile', { method: 'PATCH', body: profile })
  currentUser = result.user || { ...user, ...profile }
  notify()
  return currentUser
}

export async function sendPasswordResetEmail(_auth, email) {
  return apiRequest('/api/auth/forgot-password', { method: 'POST', body: { email } })
}

export async function confirmPasswordReset(token, newPassword) {
  return apiRequest('/api/auth/reset-password', { method: 'POST', body: { token, newPassword } })
}

export async function changePassword(currentPassword, newPassword) {
  return apiRequest('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } })
}

export async function requestEmailVerification() {
  return apiRequest('/api/auth/request-verification', { method: 'POST', body: {} })
}

export async function verifyEmailToken(token) {
  return apiRequest('/api/auth/verify-email', { method: 'POST', body: { token } })
}

export async function recordConsent(version = '2026-12') {
  return apiRequest('/api/auth/consent', { method: 'POST', body: { version } })
}

export async function deleteAccount(password) {
  const result = await apiRequest('/api/auth/account', { method: 'DELETE', body: { password } })
  currentUser = null
  storeSessionToken('')
  notify()
  return result
}

export function setCurrentUser(user) {
  currentUser = user
  notify()
}
