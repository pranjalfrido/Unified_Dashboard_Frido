/* global process */
// Admin-only push notification management API.
// Actions: stats, subscribers, trigger, preview-alerts, save-config, unsubscribe-device
import { getAdminClient, requireActiveAdmin } from './_auth.js'
import { computePhase1StaticAlerts } from '../src/alerts/phase1Rules.js'
import { runSend } from './push-cron.js'
import * as webpush from 'web-push'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))

function setupVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const email = process.env.VAPID_EMAIL || 'mailto:data.team@myfrido.com'
  if (!pub || !priv) throw new Error('VAPID keys not configured')
  webpush.setVapidDetails(email, pub, priv)
}

// Local candidates per file. The paths are written as string literals ON PURPOSE: Vercel's
// file tracer (nft) turns a join(__dirname, '..', 'public', <variable>) into "include the
// whole public/ folder" (~250 MB of cache JSON), which pushed this function over the 250 MB
// limit. With literals only the two files below are bundled. Do not make these dynamic.
const LOCAL_JSON = {
  'alerts-data.json': () => [
    join(__dirname, '..', 'public', 'alerts-data.json'),
    join(__dirname, '..', 'alerts-data.json'),
    join(process.cwd(), 'public', 'alerts-data.json'),
    join(process.cwd(), 'alerts-data.json'),
  ],
  'inv-data.json': () => [
    join(__dirname, '..', 'public', 'inv-data.json'),
    join(__dirname, '..', 'inv-data.json'),
    join(process.cwd(), 'public', 'inv-data.json'),
    join(process.cwd(), 'inv-data.json'),
  ],
}

async function loadJson(rel) {
  const candidates = LOCAL_JSON[rel] ? LOCAL_JSON[rel]() : []
  for (const p of candidates) {
    try { return JSON.parse(readFileSync(p, 'utf-8')) } catch { /* try next */ }
  }
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
  if (domain) {
    try {
      const r = await fetch(`https://${domain}/${rel}`)
      if (r.ok) return await r.json()
    } catch { /* ignore */ }
  }
  return null
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')
  const admin = getAdminClient()
  const auth = await requireActiveAdmin(req, admin)
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error })

  const action = req.method === 'GET' ? (req.query?.action || 'stats') : (req.body?.action || '')

  // ── GET stats ─────────────────────────────────────────────────────────────
  if (action === 'stats') {
    const [subRes, logRes, configRes] = await Promise.all([
      admin.from('push_subscriptions').select('id, user_id, user_agent, last_success_at, created_at'),
      admin.from('push_send_log').select('*').order('created_at', { ascending: false }).limit(10),
      admin.from('push_config').select('*').maybeSingle(),
    ])

    const subs = subRes.data || []
    const logs = logRes.data || []
    const config = configRes.data || { morning_time: '10:00', afternoon_time: '14:00', evening_time: '18:00', paused: false }

    // Today's sends (IST)
    const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    const todayLogs = logs.filter(l => l.sent_date === istDate)

    return res.status(200).json({
      totalDevices: subs.length,
      uniqueUsers: new Set(subs.map(s => s.user_id)).size,
      todayMorning: todayLogs.find(l => l.slot === 'morning') || null,
      todayAfternoon: todayLogs.find(l => l.slot === 'afternoon') || null,
      todayEvening: todayLogs.find(l => l.slot === 'evening') || null,
      recentLogs: logs.slice(0, 5),
      config,
    })
  }

  // ── GET subscribers ───────────────────────────────────────────────────────
  if (action === 'subscribers') {
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('id, user_id, user_agent, last_success_at, created_at')
      .order('created_at', { ascending: false })

    const userIds = [...new Set((subs || []).map(s => s.user_id))]

    const [{ data: profiles }, { data: prefRows }, { data: permRows }, { data: configRow }] = await Promise.all([
      userIds.length ? admin.from('user_profiles').select('user_id, email, full_name, is_admin').in('user_id', userIds) : { data: [] },
      userIds.length ? admin.from('notification_prefs').select('*').in('user_id', userIds) : { data: [] },
      userIds.length ? admin.from('user_permissions').select('user_id, tab').in('user_id', userIds) : { data: [] },
      admin.from('push_config').select('morning_time, evening_time').maybeSingle(),
    ])

    const profileMap = {}, prefsMap = {}, tabsMap = {}
    for (const p of profiles || []) profileMap[p.user_id] = p
    for (const p of prefRows || []) prefsMap[p.user_id] = p
    for (const r of permRows || []) { if (!tabsMap[r.user_id]) tabsMap[r.user_id] = []; tabsMap[r.user_id].push(r.tab) }

    const globalMorning = configRow?.morning_time || '10:00'
    const globalAfternoon = configRow?.afternoon_time || '14:00'
    const globalEvening = configRow?.evening_time || '18:00'

    // Group devices by user
    const byUser = {}
    for (const s of subs || []) {
      if (!byUser[s.user_id]) byUser[s.user_id] = []
      byUser[s.user_id].push(s)
    }

    const users = Object.entries(byUser).map(([userId, devices]) => {
      const profile = profileMap[userId] || {}
      const pref = prefsMap[userId] || {}
      const tabs = tabsMap[userId] || []
      const isAdmin = profile.is_admin === true

      // Which slots will this user receive?
      const slots = []
      if (pref.enabled !== false) {
        if (pref.morning !== false) slots.push(`Morning ${globalMorning} IST`)
        if (pref.afternoon !== false) slots.push(`Urgent check ${globalAfternoon} IST`)
        if (pref.evening !== false) slots.push(`Evening ${globalEvening} IST`)
      }

      // Which alert categories will they receive? (pref toggle + tab permission)
      const categories = []
      const canTab = t => isAdmin || tabs.some(tab => tab === t || tab.startsWith(t + ':'))
      if (pref.enabled !== false) {
        if (pref.logistics !== false && canTab('logistics')) categories.push('Logistics')
        if (pref.sales_returns !== false && canTab('sales')) categories.push('Sales & returns')
        if (pref.inventory !== false && canTab('inventory')) categories.push('Inventory')
      }

      return {
        userId,
        email: profile.email || null,
        name: profile.full_name || null,
        isAdmin,
        deviceCount: devices.length,
        lastSuccess: devices.map(d => d.last_success_at).filter(Boolean).sort().pop() || null,
        subscribedAt: devices.map(d => d.created_at).sort()[0] || null,
        enabled: pref.enabled !== false,
        slots,
        categories,
        devices: devices.map(d => ({ id: d.id, userAgent: d.user_agent, lastSuccess: d.last_success_at })),
      }
    })

    return res.status(200).json({ subscribers: users })
  }

  // ── GET preview-alerts — what would go out right now ──────────────────────
  if (action === 'preview-alerts') {
    const alertsData = await loadJson('alerts-data.json')
    const invData = await loadJson('inv-data.json')
    if (!alertsData || !invData) return res.status(200).json({ alerts: [], error: 'Alert data not available' })

    const alerts = computePhase1StaticAlerts(alertsData, invData?.summary)
    const generatedAt = alertsData?.generatedAt || null
    const ageMinutes = generatedAt ? Math.round((Date.now() - new Date(generatedAt)) / 60000) : null

    return res.status(200).json({ alerts, generatedAt, ageMinutes })
  }

  // ── POST save-config ──────────────────────────────────────────────────────
  if (action === 'save-config') {
    const { morning_time, afternoon_time, evening_time, paused } = req.body || {}
    const update = { updated_at: new Date().toISOString() }
    if (morning_time !== undefined) update.morning_time = morning_time
    if (afternoon_time !== undefined) update.afternoon_time = afternoon_time
    if (evening_time !== undefined) update.evening_time = evening_time
    if (paused !== undefined) update.paused = !!paused

    await admin.from('push_config').upsert({ id: 1, ...update }, { onConflict: 'id' })
    return res.status(200).json({ ok: true })
  }

  // ── POST trigger — run send directly (no GitHub Actions needed) ──────────
  if (action === 'trigger') {
    const { slot, dry_run } = req.body || {}
    if (!['morning', 'afternoon', 'evening'].includes(slot)) return res.status(400).json({ error: 'slot must be morning, afternoon or evening' })
    try {
      // Pass req so runSend can read alert JSON files via the same x-cron-secret mechanism
      const result = await runSend(slot, dry_run === true || dry_run === 'true', req)
      return res.status(200).json({ ok: true, ...result })
    } catch (err) {
      console.error('trigger error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  // ── POST unsubscribe-device — admin removes a specific device ─────────────
  if (action === 'unsubscribe-device') {
    const { id } = req.body || {}
    if (!id) return res.status(400).json({ error: 'id required' })

    // Get endpoint first to also unsubscribe from push service
    const { data: sub } = await admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('id', id).maybeSingle()
    if (sub) {
      try {
        setupVapid()
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title: 'Frido Navigator', body: 'You have been unsubscribed from push notifications.', tag: 'unsub' })
        )
      } catch { /* endpoint may already be gone */ }
    }
    await admin.from('push_subscriptions').delete().eq('id', id)
    return res.status(200).json({ ok: true })
  }

  return res.status(400).json({ error: 'Unknown action' })
}
