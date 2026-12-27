import {
  apiConfigured, apiRequest, getSavedAccounts, removeSavedAccount,
  saveAccountEntry, sessionToken, storeSessionToken,
} from './api'
export { apiConfigured, getSavedAccounts, removeSavedAccount }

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
      const token = sessionToken()
      currentUser = (await apiRequest('/api/auth/me')).user || null
      if (currentUser) saveAccountEntry(currentUser, token)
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

export async function checkUsernameAvailability(username) {
  return apiRequest(`/api/auth/username-available?username=${encodeURIComponent(username || '')}`)
}

export async function createUserWithEmailAndPassword(_auth, email, password, displayName, options = {}) {
  const result = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      email,
      password,
      displayName,
      ...(options.username ? { username: options.username } : {}),
      rememberMe: options.rememberMe !== false,
      consentVersion: options.consentVersion || '2026-12',
    },
  })
  currentUser = result.user
  storeSessionToken(result.token, options.rememberMe !== false)
  if (options.rememberMe !== false) saveAccountEntry(result.user, result.token)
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
  if (options.rememberMe !== false) saveAccountEntry(result.user, result.token)
  notify()
  return { user: currentUser }
}

export async function switchToSavedAccount(account) {
  if (!account?.uid || !account?.token) throw new Error('Invalid saved account.')
  const previousToken = sessionToken()
  storeSessionToken(account.token, true)
  try {
    const res = await apiRequest('/api/auth/me')
    if (!res.user) throw new Error('Session expired.')
    currentUser = res.user
    saveAccountEntry(res.user, account.token)
    notify()
    return res.user
  } catch (error) {
    removeSavedAccount(account.uid)
    storeSessionToken(previousToken, Boolean(previousToken))
    throw error
  }
}

export async function signOut() {
  const activeUid = currentUser?.uid
  try {
    if (apiConfigured && sessionToken()) {
      await apiRequest('/api/auth/logout', { method: 'POST', body: {} })
    }
  } finally {
    if (activeUid) removeSavedAccount(activeUid)
    currentUser = null
    storeSessionToken('')
    notify()
  }
}

export async function updateProfile(user, profile) {
  const result = await apiRequest('/api/auth/profile', { method: 'PATCH', body: profile })
  currentUser = result.user || { ...user, ...profile }
  const token = sessionToken()
  if (token && currentUser) saveAccountEntry(currentUser, token)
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
  const activeUid = currentUser?.uid
  const result = await apiRequest('/api/auth/account', { method: 'DELETE', body: { password } })
  if (activeUid) removeSavedAccount(activeUid)
  currentUser = null
  storeSessionToken('')
  notify()
  return result
}

export function setCurrentUser(user) {
  currentUser = user
  notify()
}
