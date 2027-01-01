const PREF_KEY = 'socialpulse.deviceNotifications'
let swRegistrationPromise = null

export function isDeviceNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function getDeviceNotificationPermission() {
  if (!isDeviceNotificationSupported()) return 'unsupported'
  return window.Notification.permission || 'default'
}

export function isDeviceNotificationEnabled() {
  try {
    return window.localStorage.getItem(PREF_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setDeviceNotificationEnabled(enabled) {
  try {
    window.localStorage.setItem(PREF_KEY, enabled ? 'on' : 'off')
  } catch { /* ignore storage errors */ }
}

export function registerNotificationServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null)
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => null)
  }
  return swRegistrationPromise
}

export async function requestDeviceNotificationPermission() {
  if (!isDeviceNotificationSupported()) {
    return { granted: false, permission: 'unsupported' }
  }
  let permission = window.Notification.permission
  if (permission === 'default') {
    permission = await window.Notification.requestPermission()
  }
  const granted = permission === 'granted'
  if (granted) {
    setDeviceNotificationEnabled(true)
    registerNotificationServiceWorker()
  }
  return { granted, permission }
}

export function notificationTargetUrl(n) {
  if (!n) return '/notifications'
  const type = String(n.type || '').toLowerCase()
  const targetType = String(n.targetType || '').toLowerCase()
  if (targetType === 'conversation' || type === 'message' || type === 'dm' || type === 'call' || type === 'missed_call') {
    return '/messages'
  }
  if (targetType === 'post' || type === 'like' || type === 'reaction' || type === 'comment' || type === 'reply') {
    return '/feed'
  }
  if (type === 'friend_request' || type === 'follow_request') {
    return '/friends'
  }
  if (targetType === 'user' || type === 'friend_accepted' || type === 'follow') {
    const uid = n.targetId || n.actorId
    return uid ? `/profile/${uid}` : '/friends'
  }
  return '/notifications'
}

export async function showDeviceNotification({
  id,
  title = 'SocialPulse',
  body = '',
  tag,
  url,
  notification = null,
  requireInteraction = false,
  onClick,
  force = false,
}) {
  if (!isDeviceNotificationSupported()) return false
  if (window.Notification.permission !== 'granted') return false
  if (!force && !isDeviceNotificationEnabled()) return false

  const targetUrl = url || notificationTargetUrl(notification)
  const options = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: tag || id || `sp-${Date.now()}`,
    renotify: true,
    requireInteraction,
    data: { url: targetUrl, notification },
  }

  try {
    const reg = await registerNotificationServiceWorker()
    if (reg?.showNotification) {
      await reg.showNotification(title, options)
      return true
    }
  } catch { /* fall through to window.Notification */ }

  try {
    const instance = new window.Notification(title, options)
    instance.onclick = () => {
      try { window.focus() } catch { /* ignore */ }
      instance.close()
      onClick?.(notification, targetUrl)
    }
    return true
  } catch {
    return false
  }
}

export async function sendTestDeviceNotification() {
  return showDeviceNotification({
    id: `test-${Date.now()}`,
    title: 'SocialPulse alerts are active!',
    body: 'You will receive device notifications for likes, comments, messages, friend requests, and calls.',
    url: '/notifications',
    force: true,
  })
}
