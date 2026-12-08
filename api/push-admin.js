// Admin-only push notification management API.
// Actions: stats, subscribers, trigger, preview-alerts, save-config, unsubscribe-device
import { getAdminClient, requireActiveAdmin } from './_auth.js'
import { computePhase1StaticAlerts } from '../src/alerts/phase1Rules.js'
import { readFileSync } from 'fs'
import { join } from 'path'
import * as webpush from 'web-push'

function setupVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const email = process.env.VAPID_EMAIL || 'mailto:data.team@myfrido.com'
  if (!pub || !priv) throw new Error('VAPID keys not configured')
  webpush.setVapidDetails(email, pub, priv)
}

function loadJson(rel) {
  try {
    const raw = readFileSync(join(process.cwd(), rel), 'utf-8')
    return JSON.parse(raw)
  } catch { return null }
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
    const config = configRes.data || { morning_time: '10:00', evening_time: '18:00', paused: false }

    // Today's sends (IST)
    const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    const todayLogs = logs.filter(l => l.sent_date === istDate)

    return res.status(200).json({
      totalDevices: subs.length,
      uniqueUsers: new Set(subs.map(s => s.user_id)).size,
      todayMorning: todayLogs.find(l => l.slot === 'morning') || null,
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

    // Get user emails
    const userIds = [...new Set((subs || []).map(s => s.user_id))]
    const profileMap = {}
    if (userIds.length) {
      const { data: profiles } = await admin
        .from('user_profiles')
        .select('user_id, email, full_name')
        .in('user_id', userIds)
      for (const p of profiles || []) profileMap[p.user_id] = p
    }

    return res.status(200).json({
      subscribers: (subs || []).map(s => ({
        id: s.id,
        user_id: s.user_id,
        email: profileMap[s.user_id]?.email || null,
        name: profileMap[s.user_id]?.full_name || null,
        userAgent: s.user_agent,
        lastSuccess: s.last_success_at,
        createdAt: s.created_at,
      }))
    })
  }

  // ── GET preview-alerts — what would go out right now ──────────────────────
  if (action === 'preview-alerts') {
    const alertsData = loadJson('public/alerts-data.json')
    const invData = loadJson('public/inv-data.json')
    if (!alertsData || !invData) return res.status(200).json({ alerts: [], error: 'Alert data not available' })

    const alerts = computePhase1StaticAlerts(alertsData, invData?.summary)
    const generatedAt = alertsData?.generatedAt || null
    const ageMinutes = generatedAt ? Math.round((Date.now() - new Date(generatedAt)) / 60000) : null

    return res.status(200).json({ alerts, generatedAt, ageMinutes })
  }

  // ── POST save-config ──────────────────────────────────────────────────────
  if (action === 'save-config') {
    const { morning_time, evening_time, paused } = req.body || {}
    const update = { updated_at: new Date().toISOString() }
    if (morning_time !== undefined) update.morning_time = morning_time
    if (evening_time !== undefined) update.evening_time = evening_time
    if (paused !== undefined) update.paused = !!paused

    await admin.from('push_config').upsert({ id: 1, ...update }, { onConflict: 'id' })
    return res.status(200).json({ ok: true })
  }

  // ── POST trigger — dispatch GitHub Actions workflow ───────────────────────
  if (action === 'trigger') {
    const { slot, dry_run } = req.body || {}
    if (slot !== 'morning' && slot !== 'evening') return res.status(400).json({ error: 'slot must be morning or evening' })

    const token = process.env.GITHUB_PAT
    if (!token) return res.status(500).json({ error: 'GITHUB_PAT not configured' })

    const ghRes = await fetch(
      'https://api.github.com/repos/pranjalfrido/Unified_Dashboard_Frido/actions/workflows/send-push.yml/dispatches',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ ref: 'main', inputs: { slot, dry_run: dry_run ? 'true' : 'false' } }),
      }
    )

    if (ghRes.status === 204) return res.status(200).json({ ok: true, slot, dry_run: !!dry_run })
    const text = await ghRes.text().catch(() => '')
    return res.status(502).json({ error: `GitHub returned ${ghRes.status}`, detail: text.slice(0, 200) })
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
