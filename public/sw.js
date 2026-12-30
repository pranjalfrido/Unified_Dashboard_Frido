// Frido Navigator service worker (installed app + browser). Deliberately minimal:
// - pages: always from the network; the offline page only when the network fails
// - /assets/* (hashed, never change): cached after the first load so the app opens fast
// - API calls, data JSON and Supabase: never touched, so numbers are always live
// To switch it off for everyone, replace this file with one that calls self.registration.unregister().
// VERSION is replaced at build time with the git commit SHA (vite.config.js sw-version-stamp plugin).
// Every Vercel deploy gets a new value → old caches are wiped → all users get fresh code automatically.
const VERSION = 'v5'
const SHELL = `shell-${VERSION}`
const ASSETS = `assets-${VERSION}`
const OFFLINE = '/offline.html'
const MAX_ASSETS = 80

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(caches.open(SHELL).then(c => c.addAll([OFFLINE, '/icon-192.png'])))
})

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

// Forcing every open tab to c.navigate(c.url) here used to cause a reload storm on iPhone: Safari can
// re-run activate (re-detecting an "update") on a normal page load, each time force-reloading the tab,
// which re-registers the SW and can re-trigger activate again - an infinite refresh loop landing back
// on /login. Clearing old caches and claiming clients is enough; silentUpdate.js already reloads the
// page itself, but only at a safe moment (a page switch, or 5+ minutes in the background).
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== ASSETS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()))
})

async function trim(cache) {
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - MAX_ASSETS; i++) await cache.delete(keys[i])
}

// ── Push notifications ────────────────────────────────────────────────────────
self.addEventListener('push', e => {
  if (!e.data) return
  let payload
  try { payload = e.data.json() } catch { payload = { title: 'Frido Navigator', body: e.data.text() } }
  const title = payload.title || 'Frido Navigator'
  const options = {
    body: payload.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.tag || 'frido-alert',
    data: { url: payload.url || '/?alerts=1', singleAlert: payload.singleAlert === true },
    requireInteraction: false,
  }
  e.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const data = e.notification.data || {}
  // url is set to a specific page when there is exactly one alert; otherwise '/?alerts=1'
  const target = data.url || '/?alerts=1'
  const isSingleAlert = data.singleAlert === true

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      const existing = clients.find(c => new URL(c.url).origin === self.location.origin && 'focus' in c)
      if (existing) {
        // postMessage first so the app can react, then focus.
        // For single alert: navigate to specific page. For multiple: open alerts panel.
        existing.postMessage(isSingleAlert ? { type: 'PUSH_NAV', url: target } : { type: 'OPEN_ALERTS' })
        // Also set the URL so if the app reloads it opens in the right state.
        existing.postMessage({ type: 'PUSH_URL', url: target })
        return existing.focus()
      }
      // No open tab — open a new one with the target URL so ?alerts=1 is picked up on load.
      return self.clients.openWindow(target)
    })
  )
})

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)))
    return
  }

  // The offline page's own icon must load while offline too.
  if (url.pathname === '/icon-192.png') {
    e.respondWith(fetch(req).catch(() => caches.match(req)))
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.open(ASSETS).then(async cache => {
      const hit = await cache.match(req)
      if (hit) return hit
      const res = await fetch(req)
      // A missing asset is rewritten to index.html with a 200 - never cache that as a script.
      if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) {
        cache.put(req, res.clone()).then(() => trim(cache))
      }
      return res
    }))
  }
})
