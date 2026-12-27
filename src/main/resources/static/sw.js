/* SocialPulse Service Worker — handles device notification clicks & future Web Push. */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const payload = event.notification.data || {}
  const targetUrl = payload.url || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus()
          client.postMessage({ type: 'socialpulse:open-notification', notification: payload.notification || null, url: targetUrl })
          return
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'SocialPulse', body: event.data ? event.data.text() : 'You have a new notification.' }
  }
  const title = data.title || 'SocialPulse'
  const options = {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: data.tag || data.id || `sp-${Date.now()}`,
    renotify: true,
    data: { url: data.url || '/notifications', notification: data.notification || null },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})
