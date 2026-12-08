/* global process */
// Web push API: subscribe, unsubscribe, get/save preferences, send test notification.
// Every action verifies the Supabase token; user_id always comes from the token, never the body.
// Uses the web-push npm package (VAPID). Install: npm install web-push
import * as webpush from 'web-push'
import { getAdminClient, requireActiveUser } from './_auth.js'

// Known browser push service hostnames (allowlist for endpoint validation).
const PUSH_HOSTS = [
  'fcm.googleapis.com',       // Chrome / Android
  'updates.push.services.mozilla.com', // Firefox
  'push.apple.com',           // Safari on iOS 16.4+ / macOS
  'notify.windows.com',       // Edge
  'push.services.mozilla.com',
  'updates-push.services.mozilla.com',
]

function isValidEndpoint(endpoint) {
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:') return false
    return PUSH_HOSTS.some(h => url.hostname === h || url.hostname.endsWith('.' + h))
  } catch { return false }
}

function setupVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const email = process.env.VAPID_EMAIL || 'mailto:data.team@myfrido.com'
  if (!pub || !priv) throw new Error('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY env vars are required')
  webpush.setVapidDetails(email, pub, priv)
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')

  const admin = getAdminClient()
  const auth = await requireActiveUser(req, admin)
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error })
  const userId = auth.user.id

  const action = req.method === 'GET' ? 'status' : (req.body?.action || '')

  // ── GET /api/push → subscription status + prefs ───────────────────────────
  if (action === 'status') {
    const [subRes, prefRes] = await Promise.all([
      admin.from('push_subscriptions').select('id, endpoint, created_at').eq('user_id', userId),
      admin.from('notification_prefs').select('*').eq('user_id', userId).maybeSingle(),
    ])
    const defaultPrefs = { enabled: true, morning: true, afternoon: true, evening: true, logistics: true, sales_returns: true, inventory: true, targets: false }
    return res.status(200).json({
      subscriptions: subRes.data || [],
      prefs: prefRes.data ? { ...defaultPrefs, ...prefRes.data } : defaultPrefs,
      vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
    })
  }

  // ── POST subscribe ─────────────────────────────────────────────────────────
  if (action === 'subscribe') {
    const { endpoint, p256dh, auth: authKey, userAgent } = req.body || {}
    if (!endpoint || !p256dh || !authKey) return res.status(400).json({ error: 'endpoint, p256dh and auth are required' })
    if (!isValidEndpoint(endpoint)) return res.status(400).json({ error: 'Endpoint not from a known push service' })

    // If endpoint already belongs to another user, move it to the current user.
    const { data: existing } = await admin.from('push_subscriptions').select('id, user_id').eq('endpoint', endpoint).maybeSingle()
    if (existing && existing.user_id !== userId) {
      await admin.from('push_subscriptions').update({ user_id: userId, p256dh, auth: authKey, user_agent: userAgent || null }).eq('id', existing.id)
    } else {
      await admin.from('push_subscriptions').upsert({ user_id: userId, endpoint, p256dh, auth: authKey, user_agent: userAgent || null }, { onConflict: 'endpoint' })
    }

    // Ensure prefs row exists.
    await admin.from('notification_prefs').upsert({ user_id: userId, updated_at: new Date().toISOString() }, { onConflict: 'user_id', ignoreDuplicates: true })
    return res.status(200).json({ ok: true })
  }

  // ── POST unsubscribe ───────────────────────────────────────────────────────
  if (action === 'unsubscribe') {
    const { endpoint } = req.body || {}
    if (endpoint) {
      await admin.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', endpoint)
    } else {
      // No endpoint → unsubscribe all devices for this user.
      await admin.from('push_subscriptions').delete().eq('user_id', userId)
    }
    return res.status(200).json({ ok: true })
  }

  // ── POST save-prefs ────────────────────────────────────────────────────────
  if (action === 'save-prefs') {
    const { enabled, morning, afternoon, evening, logistics, sales_returns, inventory, targets } = req.body || {}
    const prefs = {}
    if (enabled !== undefined) prefs.enabled = !!enabled
    if (morning !== undefined) prefs.morning = !!morning
    if (afternoon !== undefined) prefs.afternoon = !!afternoon
    if (evening !== undefined) prefs.evening = !!evening
    if (logistics !== undefined) prefs.logistics = !!logistics
    if (sales_returns !== undefined) prefs.sales_returns = !!sales_returns
    if (inventory !== undefined) prefs.inventory = !!inventory
    if (targets !== undefined) prefs.targets = !!targets
    prefs.updated_at = new Date().toISOString()
    await admin.from('notification_prefs').upsert({ user_id: userId, ...prefs }, { onConflict: 'user_id' })
    return res.status(200).json({ ok: true })
  }

  // ── POST test ──────────────────────────────────────────────────────────────
  if (action === 'test') {
    const { endpoint } = req.body || {}
    const query = admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', userId)
    if (endpoint) query.eq('endpoint', endpoint)
    const { data: subs } = await query.limit(1)
    if (!subs?.length) return res.status(404).json({ error: 'No subscription found for this device' })
    try {
      setupVapid()
      const sub = subs[0]
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: 'Frido Navigator', body: 'Push notifications are working!', icon: '/icon-192.png', tag: 'test' }),
        { urgency: 'normal' }
      )
      await admin.from('push_subscriptions').update({ last_success_at: new Date().toISOString() }).eq('endpoint', sub.endpoint)
      return res.status(200).json({ ok: true })
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await admin.from('push_subscriptions').delete().eq('endpoint', subs[0].endpoint)
        return res.status(410).json({ error: 'Subscription expired — please re-subscribe' })
      }
      return res.status(500).json({ error: 'Failed to send test notification' })
    }
  }

  return res.status(400).json({ error: 'Unknown action' })
}
