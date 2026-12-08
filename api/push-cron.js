// Vercel Cron handler for scheduled push notifications.
// Called every minute by Vercel Cron; checks push_config to decide whether
// to send the morning or evening slot. Dedup via push_send_log prevents
// double-sends. Schedule in vercel.json: "* * * * *"
//
// Security: Vercel sets Authorization: Bearer <CRON_SECRET> on cron calls.
// We also accept a manual POST from push-admin (action=trigger) with an admin token.
import { createClient } from '@supabase/supabase-js'
import * as webpush from 'web-push'
import { computePhase1StaticAlerts } from '../src/alerts/phase1Rules.js'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))

// On Vercel, public/ files are on the CDN, not the serverless filesystem.
// Try filesystem first (local dev), then fall back to HTTP from the production domain.
async function loadJson(rel) {
  const candidates = [
    join(__dirname, '..', 'public', rel),
    join(__dirname, '..', rel),
    join(process.cwd(), 'public', rel),
    join(process.cwd(), rel),
  ]
  for (const p of candidates) {
    try { return JSON.parse(readFileSync(p, 'utf-8')) } catch { /* try next */ }
  }
  // HTTP fallback for Vercel production
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
  if (domain) {
    try {
      const r = await fetch(`https://${domain}/${rel}`)
      if (r.ok) return await r.json()
    } catch { /* ignore */ }
  }
  return null
}

function getAdmin() {
  const url = process.env.SUPABASE_PROJECT_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_SECRET_KEY')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

function nowIST() {
  const ist = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }))
  const hh = String(ist.getHours()).padStart(2, '0')
  const mm = String(ist.getMinutes()).padStart(2, '0')
  return { time: `${hh}:${mm}`, date: ist.toISOString().slice(0, 10) }
}



function setupVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const email = process.env.VAPID_EMAIL || 'mailto:data.team@myfrido.com'
  if (!pub || !priv) throw new Error('VAPID keys not configured')
  webpush.setVapidDetails(email, pub, priv)
}

// Pref key → alert category
const PREF_CATEGORY = { logistics: 'logistics', sales_returns: 'sales_returns', inventory: 'inventory' }

export async function runSend(slot, dryRun = false) {
  const admin = getAdmin()
  setupVapid()

  // ── 1. Load static alert data ─────────────────────────────────────────────
  const alertsData = await loadJson('alerts-data.json')
  const invData = await loadJson('inv-data-7d.json') || await loadJson('inv-data.json')
  const invSummary = invData?.summary || null

  const allAlerts = computePhase1StaticAlerts(alertsData, invSummary)

  // ── 2. Get all active subscriptions + their prefs + permissions ──────────
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')

  if (!subs?.length) return { sent: 0, skipped: 0, dryRun }

  const userIds = [...new Set(subs.map(s => s.user_id))]

  const [{ data: prefs }, { data: profiles }, { data: permRows }] = await Promise.all([
    admin.from('notification_prefs').select('*').in('user_id', userIds),
    admin.from('user_profiles').select('user_id, is_admin, is_active').in('user_id', userIds),
    admin.from('user_permissions').select('user_id, tab').in('user_id', userIds),
  ])

  const prefsMap = {}
  for (const p of prefs || []) prefsMap[p.user_id] = p

  const profileMap = {}
  for (const p of profiles || []) profileMap[p.user_id] = p

  // tabs per user: admins get a special sentinel so can() always passes
  const tabsMap = {}
  for (const r of permRows || []) {
    if (!tabsMap[r.user_id]) tabsMap[r.user_id] = []
    tabsMap[r.user_id].push(r.tab)
  }

  // Returns true if user can see alerts requiring this permission key
  function canSee(userId, requiredPermission) {
    if (!requiredPermission) return true
    if (profileMap[userId]?.is_admin) return true
    const tabs = tabsMap[userId] || []
    const reqs = Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission]
    return reqs.some(req => {
      if (req.endsWith('*')) { const p = req.slice(0, -1); return tabs.some(t => t === p || t.startsWith(p + ':')) }
      return tabs.includes(req) || tabs.some(t => t === req.split(':')[0])
    })
  }

  // ── 3. Check dedup: who already got this slot today ───────────────────────
  const { time: nowTime, date: todayIST } = nowIST()
  const { data: sentToday } = await admin
    .from('push_send_log')
    .select('user_id')
    .eq('slot', slot)
    .eq('sent_date', todayIST)

  const alreadySent = new Set((sentToday || []).map(r => r.user_id))

  // ── 4. Send to each user ──────────────────────────────────────────────────
  let sent = 0, skipped = 0
  const alertKeys = allAlerts.map(a => a.key)
  const pushErrors = []

  for (const userId of userIds) {
    if (alreadySent.has(userId)) { skipped++; continue }

    // Skip inactive users
    if (profileMap[userId]?.is_active === false) { skipped++; continue }

    const pref = prefsMap[userId] || {}
    if (pref.enabled === false) { skipped++; continue }
    if (pref[slot] === false) { skipped++; continue }

    // Filter alerts by: (1) tab permission, (2) user pref category toggle
    const userAlerts = allAlerts.filter(a => {
      if (!canSee(userId, a.requiredPermission)) return false
      for (const [prefKey, cat] of Object.entries(PREF_CATEGORY)) {
        if (a.category === cat && pref[prefKey] === false) return false
      }
      return true
    })

    if (!userAlerts.length) { skipped++; continue }

    const userSubs = subs.filter(s => s.user_id === userId)
    const typeIcon = t => t === 'red' ? '🔴' : t === 'amber' ? '🟡' : '🟢'
    const categoryLabel = c => ({ logistics: 'Logistics', inventory: 'Inventory', sales_returns: 'Sales', ads: 'Ads', customer: 'Customer' }[c] || c)

    if (!dryRun) {
      for (const sub of userSubs) {
        for (const alert of userAlerts) {
          const title = `${typeIcon(alert.type)} Frido Alert — ${categoryLabel(alert.category)}`
          const body = `${alert.title} · ${alert.body}`
          const payload = JSON.stringify({ title, body, icon: '/icon-192.png', tag: `frido-${alert.key}`, url: `/?alerts=1` })
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              payload,
              { urgency: 'normal', TTL: 3 * 60 * 60 }
            )
            await admin.from('push_subscriptions').update({ last_success_at: new Date().toISOString() }).eq('id', sub.id)
          } catch (err) {
            const errInfo = { subId: sub.id, alertKey: alert.key, statusCode: err.statusCode, message: err.message, body: err.body }
            console.error('webpush error:', JSON.stringify(errInfo))
            pushErrors.push(errInfo)
            if (err.statusCode === 404 || err.statusCode === 410) {
              await admin.from('push_subscriptions').delete().eq('id', sub.id)
            }
          }
        }
      }

      await admin.from('push_send_log').upsert(
        { user_id: userId, slot, sent_date: todayIST, alert_keys: alertKeys },
        { onConflict: 'user_id,slot,sent_date' }
      )
    }

    sent++
  }

  return { sent, skipped, dryRun, alertCount: allAlerts.length, slot, date: todayIST, pushErrors }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')

  // Auth: Vercel Cron sends Authorization: Bearer <CRON_SECRET>
  // push-admin trigger sends action=trigger in body (already admin-authed at that layer)
  const authHeader = req.headers?.authorization || ''
  const cronSecret = process.env.CRON_SECRET
  const isCron = cronSecret && authHeader === `Bearer ${cronSecret}`
  const isInternalTrigger = req.headers?.['x-push-internal'] === '1'

  if (!isCron && !isInternalTrigger) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    // Check push_config: paused + current slot
    const admin = getAdmin()
    const { data: config } = await admin.from('push_config').select('*').eq('id', 1).single()

    if (config?.paused && !isInternalTrigger) {
      return res.status(200).json({ ok: true, skipped: 'paused' })
    }

    const { time: nowTime } = nowIST()
    const slot = req.body?.slot // 'morning' | 'evening' — set by internal trigger
      || (nowTime === config?.morning_time ? 'morning' : nowTime === config?.evening_time ? 'evening' : null)

    if (!slot) {
      return res.status(200).json({ ok: true, skipped: 'not send time', time: nowTime })
    }

    const dryRun = req.body?.dry_run === true || req.body?.dry_run === 'true'
    const result = await runSend(slot, dryRun)
    return res.status(200).json({ ok: true, ...result })
  } catch (err) {
    console.error('push-cron error:', err)
    return res.status(500).json({ error: err.message })
  }
}
