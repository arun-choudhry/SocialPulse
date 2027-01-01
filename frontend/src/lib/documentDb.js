import { apiRequest } from './api'

export const db = {}

class TimestampValue {
  constructor(milliseconds) { this.milliseconds = Number(milliseconds) }
  toDate() { return new Date(this.milliseconds) }
  toJSON() { return { __socialPulseTimestamp: this.milliseconds } }
}

export const Timestamp = {
  now: () => new TimestampValue(Date.now()),
  fromMillis: (milliseconds) => new TimestampValue(milliseconds),
}

export const serverTimestamp = () => ({ __socialPulseServerTimestamp: true })

function pathOf(reference) {
  if (!reference || typeof reference.path !== 'string') throw new Error('Invalid SocialPulse data reference.')
  return reference.path
}

export function collection(_db, ...segments) {
  return { type: 'collection', path: segments.map(String).join('/') }
}

export function doc(_db, ...segments) {
  return { type: 'document', path: segments.map(String).join('/') }
}

export const where = (field, op, value) => ({ kind: 'where', field, op, value })
export const orderBy = (field, direction = 'asc') => ({ kind: 'orderBy', field, direction })
export const limit = (count) => ({ kind: 'limit', count })
export const startAfter = (cursor) => ({ kind: 'startAfter', cursor })
export const startAt = (value) => ({ kind: 'startAt', value })
export const endAt = (value) => ({ kind: 'endAt', value })

export function query(reference, ...constraints) {
  return { type: 'query', path: pathOf(reference), constraints: [...(reference.constraints || []), ...constraints] }
}

function queryValue(value) {
  if (value instanceof TimestampValue) return value.milliseconds
  if (Array.isArray(value)) return value.map(queryValue)
  return value
}

function queryPayload(reference) {
  const constraints = reference.constraints || []
  const ordering = constraints.find((item) => item.kind === 'orderBy')
  const max = constraints.find((item) => item.kind === 'limit')
  const normalized = []
  for (const item of constraints) {
    if (item.kind === 'where') normalized.push({ op: item.op, field: item.field, value: queryValue(item.value) })
    if (item.kind === 'startAfter' && ordering) {
      const cursor = item.cursor
      if (cursor && typeof cursor.data === 'function') {
        const data = cursor.data()
        normalized.push({ op: 'startAfter', field: ordering.field, value: queryValue(data?.[ordering.field]), cursorId: cursor.id })
      } else {
        normalized.push({ op: 'startAfter', field: ordering?.field || '__documentId', value: queryValue(cursor) })
      }
    }
    if ((item.kind === 'startAt' || item.kind === 'endAt') && ordering) {
      normalized.push({ op: item.kind, field: ordering.field, value: queryValue(item.value) })
    }
  }
  return {
    collectionPath: pathOf(reference),
    query: {
      constraints: normalized,
      orderField: ordering?.field || null,
      orderDirection: ordering?.direction || 'asc',
      limit: max?.count || 100,
    },
  }
}

function documentSnapshot(document) {
  return {
    id: document.id,
    ref: { type: 'document', path: document.path },
    exists: () => true,
    data: () => document.data,
  }
}

function querySnapshot(documents, prior = new Map()) {
  const docs = documents.map(documentSnapshot)
  const current = new Map(docs.map((item) => [item.id, JSON.stringify(item.data())]))
  const changes = []
  for (const item of docs) {
    const previous = prior.get(item.id)
    if (previous === undefined) changes.push({ type: 'added', doc: item })
    else if (previous !== JSON.stringify(item.data())) changes.push({ type: 'modified', doc: item })
  }
  for (const id of prior.keys()) if (!current.has(id)) changes.push({ type: 'removed', doc: { id } })
  return { docs, size: docs.length, empty: docs.length === 0, docChanges: () => changes, current }
}

export async function getDocs(reference) {
  const response = await apiRequest('/api/data/query', { method: 'POST', body: queryPayload(reference) })
  const snapshot = querySnapshot(response.docs || [])
  return { ...snapshot, docChanges: () => snapshot.docs.map((item) => ({ type: 'added', doc: item })) }
}

export async function batchHydratePosts(postIds) {
  if (!postIds?.length) return {}
  const response = await apiRequest('/api/data/batch-hydrate', { method: 'POST', body: { postIds } })
  return response.engagement || {}
}

export async function getDoc(reference) {
  const response = await apiRequest(`/api/data/doc?path=${encodeURIComponent(pathOf(reference))}`)
  const document = response.document
  if (!document?.exists) return { id: pathOf(reference).split('/').at(-1), exists: () => false, data: () => undefined }
  return documentSnapshot({ path: pathOf(reference), id: document.id, data: document.data })
}

export async function addDoc(reference, data) {
  const response = await apiRequest('/api/data/doc', { method: 'POST', body: { collectionPath: pathOf(reference), data } })
  return { id: response.document.id }
}

export async function setDoc(reference, data, options = {}) {
  await apiRequest('/api/data/doc', { method: 'PUT', body: { path: pathOf(reference), data, merge: Boolean(options.merge) } })
}

export async function updateDoc(reference, data) {
  await apiRequest('/api/data/doc', { method: 'PATCH', body: { path: pathOf(reference), data } })
}

export async function deleteDoc(reference) {
  await apiRequest(`/api/data/doc?path=${encodeURIComponent(pathOf(reference))}`, { method: 'DELETE' })
}

export async function getCountFromServer(reference) {
  const response = await apiRequest(`/api/data/count?collectionPath=${encodeURIComponent(pathOf(reference))}`)
  return { data: () => ({ count: Number(response.count) || 0 }) }
}

/**
 * Visibility-aware polling listener with exponential backoff on errors.
 * Pauses polling while the browser tab is hidden to conserve server and database quota.
 */
export function onSnapshot(reference, next, error) {
  let active = true
  let current = new Map()
  let first = true
  let loading = false
  let failures = 0
  let timer = null

  const isSignal = reference.path?.includes('/signals')
  const isMessage = reference.path?.includes('/messages')
  const convId = isSignal ? reference.path?.split('/')[1] : ''

  const getInterval = () => {
    const inCall = Boolean(window.__socialPulseCallActive)
    const activeConv = window.__socialPulseActiveCallConvId || ''
    const callConnected = Boolean(window.__socialPulseCallConnected)
    if (isSignal) {
      if (inCall && activeConv) {
        if (convId === activeConv) return callConnected ? 2500 : 400
        return 15000
      }
      return inCall ? 1500 : 3000
    }
    if (isMessage) return inCall ? 12000 : 3000
    return inCall ? 45000 : 12000
  }

  const scheduleNext = () => {
    if (!active) return
    const base = getInterval()
    const delay = failures > 0 ? Math.min(base * Math.pow(2, failures), 60000) : base
    timer = window.setTimeout(poll, delay)
  }

  const poll = async () => {
    if (!active || loading) return
    if (document.hidden && !first) {
      scheduleNext()
      return
    }
    loading = true
    try {
      const response = await apiRequest('/api/data/query', { method: 'POST', body: queryPayload(reference) })
      if (!active) return
      failures = 0
      const snapshot = querySnapshot(response.docs || [], current)
      current = snapshot.current
      if (first || snapshot.docChanges().length) next(snapshot)
      first = false
    } catch (err) {
      failures = Math.min(failures + 1, 5)
      if (active) error?.(err)
    } finally {
      loading = false
      scheduleNext()
    }
  }

  const onVisibility = () => {
    if (!document.hidden && active) {
      window.clearTimeout(timer)
      poll()
    }
  }
  const onCallWake = () => {
    if (isSignal && active) {
      window.clearTimeout(timer)
      poll()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('socialpulse:call-wake', onCallWake)
  poll()

  return () => {
    active = false
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('socialpulse:call-wake', onCallWake)
  }
}
