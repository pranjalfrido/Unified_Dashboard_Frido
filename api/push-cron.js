/* global process */
// Vercel Cron handler for scheduled push notifications.
// Called every minute by Vercel Cron; checks push_config to decide whether
// to send the morning, afternoon or evening slot. Dedup via push_send_log
// prevents double-sends within a 10-minute window. Schedule: "* * * * *"
//
// Security: only CRON_SECRET may call this route directly.
// Admin triggers call runSend() directly (no HTTP hop needed).
import { createClient } from '@supabase/supabase-js'
import * as webpush from 'web-push'
import { computePhase1StaticAlerts } from '../src/alerts/phase1Rules.js'
import { computePhase2Alerts } from '../src/alerts/phase2Rules.js'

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

// Fetch static alert JSON files via the site's own CDN with the cron secret header.
// This matches how api/alerts.js reads them — does not bundle public/ into the function.
async function readStatic(name, req) {
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host
  const secret = process.env.CRON_SECRET
  if (!host || !secret) throw new Error(`${name}: host or CRON_SECRET not set`)
  const proto = req?.headers?.['x-forwarded-proto'] || 'https'
  const r = await fetch(`${proto}://${host}/${name}`, { headers: { 'x-cron-secret': secret } })
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`)
  const json = await r.json()
  // Check staleness
  const generatedAt = json?.generatedAt
  if (generatedAt) {
    const ageMs = Date.now() - new Date(generatedAt).getTime()
    const maxMs = name.includes('phase2') ? 30 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
    if (ageMs > maxMs) throw new Error(`${name}: data is stale (${Math.round(ageMs / 60000)} min old, max ${maxMs / 60000} min)`)
  }
  return json
}

// Pref key → alert category
const PREF_CATEGORY = { logistics: 'logistics', sales_returns: 'sales_returns', inventory: 'inventory' }

function isUrgent(alert) {
  return alert.type === 'red'
}

// Build the bundled notification payload for a slot + array of alerts
function buildPayload(slot, alerts) {
  const urgent = alerts.filter(isUrgent)
  const all = alerts

  const slotLabel = slot === 'morning' ? 'Morning brief' : slot === 'afternoon' ? 'Urgent check' : 'Evening update'

  if (all.length === 1) {
    const a = all[0]
    const catLabel = { logistics: 'Logistics', inventory: 'Inventory', sales_returns: 'Sales', ads: 'Ads', customer: 'Customer' }[a.category] || a.category
    const severity = a.type === 'red' ? 'Urgent' : 'Alert'
    return {
      title: `${severity} · ${catLabel}`,
      body: a.title,
      tag: `frido-${slot}`,
      url: a.nav ? `/?page=${a.nav.page}${a.nav.sub ? `&sub=${a.nav.sub}` : ''}` : '/?alerts=1',
      singleAlert: true,
    }
  }

  // Multiple alerts: group summary
  const urgentCount = urgent.length
  const summaryParts = all.slice(0, 3).map(a => a.title)
  const extra = all.length > 3 ? ` +${all.length - 3} more` : ''
  const urgentNote = urgentCount > 0 ? ` (${urgentCount} urgent)` : ''
  return {
    title: `Frido · ${slotLabel}`,
    body: `${all.length} things need attention${urgentNote}: ${summaryParts.join(', ')}${extra}`,
    tag: `frido-${slot}`,
    url: '/?alerts=1',
  }
}

// Returns true if time (HH:MM) is within ±5 minutes of target (HH:MM)
function withinWindow(time, target) {
  const [th, tm] = time.split(':').map(Number)
  const [gh, gm] = target.split(':').map(Number)
  const diff = Math.abs((th * 60 + tm) - (gh * 60 + gm))
  return diff <= 5
}

export async function runSend(slot, dryRun = false, req = null) {
  const admin = getAdmin()
  setupVapid()

  // ── 1. Load static alert data ─────────────────────────────────────────────
  let alertsData, phase2Data
  try {
    alertsData = await readStatic('alerts-data.json', req)
  } catch (err) {
    console.error('push-cron: alerts-data load failed:', err.message)
    return { sent: 0, skipped: 0, dryRun, error: err.message }
  }

  try {
    phase2Data = await readStatic('alerts-phase2.json', req)
  } catch (err) {
    // Phase 2 stale/missing is a soft error — still send Phase 1 alerts
    console.error('push-cron: alerts-phase2 load failed (continuing with phase1 only):', err.message)
    phase2Data = null
  }

  const invSummary = alertsData?.inventory?.summary || alertsData?.summary || null

  // Phase 1 static alerts (from alerts-data.json)
  // Stock data freshness for the brief: data-status.json (a few KB) has the inventory file's stock load time + flag.
  let invMeta = null
  try {
    const st = await readStatic('data-status.json', req)
    const inv = st?.files?.['inv-data-7d.json'] || {}
    invMeta = { lastSnapshotUpdated: inv.lastSnapshotUpdated || null, stockFreshness: st?.flags?.inventoryStock || null }
  } catch (err) {
    console.error('push-cron: data-status load failed (no stock-freshness line):', err.message)
  }
  const phase1Alerts = computePhase1StaticAlerts(alertsData, invSummary, invMeta)

  // ── 2. Get active subscriptions + prefs + permissions ─────────────────────
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')

  if (!subs?.length) return { sent: 0, skipped: 0, dryRun }

  const userIds = [...new Set(subs.map(s => s.user_id))]

  // Test-only mode: only send to specified user IDs
  const testUserIds = process.env.PUSH_TEST_USER_IDS
    ? process.env.PUSH_TEST_USER_IDS.split(',').map(s => s.trim()).filter(Boolean)
    : null
  const targetUserIds = testUserIds ? userIds.filter(id => testUserIds.includes(id)) : userIds

  const [{ data: prefs }, { data: profiles }, { data: permRows }] = await Promise.all([
    admin.from('notification_prefs').select('*').in('user_id', targetUserIds),
    admin.from('user_profiles').select('user_id, is_admin, is_active').in('user_id', targetUserIds),
    admin.from('user_permissions').select('user_id, tab').in('user_id', targetUserIds),
  ])

  const prefsMap = {}
  for (const p of prefs || []) prefsMap[p.user_id] = p

  const profileMap = {}
  for (const p of profiles || []) profileMap[p.user_id] = p

  const tabsMap = {}
  for (const r of permRows || []) {
    if (!tabsMap[r.user_id]) tabsMap[r.user_id] = []
    tabsMap[r.user_id].push(r.tab)
  }

  function canSee(userId, requiredPermission) {
    if (!requiredPermission) return true
    if (profileMap[userId]?.is_admin) return true
    const tabs = tabsMap[userId] || []
    if (!tabs.length) return false   // no permissions = see nothing
    const reqs = Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission]
    return reqs.some(req => {
      if (req.endsWith('*')) { const p = req.slice(0, -1); return tabs.some(t => t === p || t.startsWith(p + ':')) }
      return tabs.includes(req) || tabs.some(t => t === req.split(':')[0])
    })
  }

  // ── 3. Check dedup: who already got this slot today ───────────────────────
  const { date: todayIST } = nowIST()
  const { data: sentToday } = await admin
    .from('push_send_log')
    .select('user_id, slot, alert_keys')
    .eq('slot', slot)
    .eq('sent_date', todayIST)

  const alreadySentUsers = new Set((sentToday || []).map(r => r.user_id))

  // For afternoon slot: also load what was sent in morning to avoid re-sending same alerts
  let morningAlertsByUser = {}
  if (slot === 'afternoon' || slot === 'evening') {
    const morningSlot = slot === 'afternoon' ? 'morning' : null
    const eveningPrevSlots = slot === 'evening' ? ['morning', 'afternoon'] : []
    const checkSlots = morningSlot ? [morningSlot] : eveningPrevSlots
    if (checkSlots.length) {
      const { data: prevSent } = await admin
        .from('push_send_log')
        .select('user_id, slot, alert_keys')
        .in('slot', checkSlots)
        .eq('sent_date', todayIST)
      for (const r of prevSent || []) {
        if (!morningAlertsByUser[r.user_id]) morningAlertsByUser[r.user_id] = new Set()
        for (const k of (r.alert_keys || [])) morningAlertsByUser[r.user_id].add(k)
      }
    }
  }

  // ── 4. Send to each user ──────────────────────────────────────────────────
  let sent = 0, skipped = 0
  const todayDate = todayIST

  for (const userId of targetUserIds) {
    if (alreadySentUsers.has(userId)) { skipped++; continue }

    if (profileMap[userId]?.is_active === false) { skipped++; continue }

    const pref = prefsMap[userId] || {}
    if (pref.enabled === false) { skipped++; continue }
    if (pref[slot] === false) { skipped++; continue }

    // Build Phase 2 viewer for this user
    const isAdmin = !!profileMap[userId]?.is_admin
    const tabs = tabsMap[userId] || []
    const viewer = {
      isAdmin,
      can: k => isAdmin || tabs.includes(k), // exact keys, like the bell (a prefix match let 'inventory:sales' see 'inventory' alerts)
    }
    const { spikes: p2Spikes } = computePhase2Alerts(phase2Data, viewer)

    // Merge phase1 + phase2 spikes
    const allAlerts = [...phase1Alerts, ...p2Spikes]

    // Filter by tab permission and category pref
    let userAlerts = allAlerts.filter(a => {
      if (!canSee(userId, a.requiredPermission)) return false
      for (const [prefKey, cat] of Object.entries(PREF_CATEGORY)) {
        if (a.category === cat && pref[prefKey] === false) return false
      }
      return true
    })

    // Afternoon: only urgent alerts not already sent today
    if (slot === 'afternoon') {
      const prevKeys = morningAlertsByUser[userId] || new Set()
      userAlerts = userAlerts.filter(a => isUrgent(a) && !prevKeys.has(a.key))
    }

    // Evening: skip alerts already sent today
    if (slot === 'evening') {
      const prevKeys = morningAlertsByUser[userId] || new Set()
      userAlerts = userAlerts.filter(a => !prevKeys.has(a.key))
    }

    if (!userAlerts.length) { skipped++; continue }

    // Sort: red first, then amber
    userAlerts.sort((a, b) => (a.type === b.type ? 0 : a.type === 'red' ? -1 : 1))

    const userSubs = subs.filter(s => s.user_id === userId)
    const payload = buildPayload(slot, userAlerts)
    const pushPayload = JSON.stringify({ ...payload, icon: '/icon-192.png' })

    if (!dryRun) {
      let deviceSucceeded = 0
      for (const sub of userSubs) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            pushPayload,
            { urgency: slot === 'afternoon' ? 'high' : 'normal', TTL: 3 * 60 * 60 }
          )
          deviceSucceeded++
          await admin.from('push_subscriptions')
            .update({ last_success_at: new Date().toISOString() })
            .eq('id', sub.id)
        } catch (err) {
          // Never log endpoint, keys or alert text
          if (err.statusCode === 404 || err.statusCode === 410) {
            await admin.from('push_subscriptions').delete().eq('id', sub.id)
          }
        }
      }

      // Only record send log if at least one device succeeded
      if (deviceSucceeded > 0) {
        const sentAlertKeys = userAlerts.map(a => a.key)
        await admin.from('push_send_log').upsert(
          { user_id: userId, slot, sent_date: todayDate, alert_keys: sentAlertKeys },
          { onConflict: 'user_id,slot,sent_date' }
        )
        sent++
      } else {
        skipped++
      }
    } else {
      sent++
    }
  }

  return {
    sent,
    skipped,
    dryRun,
    alertCount: phase1Alerts.length,
    slot,
    date: todayDate,
    testMode: !!testUserIds,
  }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')

  // Only CRON_SECRET may call this route directly
  const authHeader = req.headers?.authorization || ''
  const cronSecret = process.env.CRON_SECRET
  const isCron = cronSecret && authHeader === `Bearer ${cronSecret}`

  if (!isCron) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const admin = getAdmin()
    const { data: config } = await admin.from('push_config').select('*').eq('id', 1).single()

    if (config?.paused) {
      return res.status(200).json({ ok: true, skipped: 'paused' })
    }

    const { time: nowTime } = nowIST()

    // Match within a ±5-minute window; send log deduplicates same-slot re-runs
    const morningTime = config?.morning_time || '10:00'
    const afternoonTime = config?.afternoon_time || '14:00'
    const eveningTime = config?.evening_time || '18:00'

    const slot = withinWindow(nowTime, morningTime) ? 'morning'
      : withinWindow(nowTime, afternoonTime) ? 'afternoon'
      : withinWindow(nowTime, eveningTime) ? 'evening'
      : null

    if (!slot) {
      return res.status(200).json({ ok: true, skipped: 'not send time', time: nowTime })
    }

    const result = await runSend(slot, false, req)
    return res.status(200).json({ ok: true, ...result })
  } catch (err) {
    // Never log user data — just the error message
    console.error('push-cron error:', err.message)
    return res.status(500).json({ error: err.message })
  }
}
