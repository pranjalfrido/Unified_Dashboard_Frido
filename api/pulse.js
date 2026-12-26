/* global process */
import { createClient } from '@supabase/supabase-js'
import { validateMessages } from './_pulseFiles.js'

function getAdminClient() {
  const url = process.env.SUPABASE_PROJECT_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_SECRET_KEY')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

// A 👍/👎 request body, trimmed to safe sizes; null when the rating or question is missing.
export function feedbackBody(b) {
  const rating = b?.rating === 'up' || b?.rating === 'down' ? b.rating : null
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
  const question = str(b?.question, 500)
  if (!rating || !question) return null
  const ms = Number(b?.ms)
  return { rating, question, answer: str(b?.answer, 4000), note: str(b?.note, 300), path: str(b?.path, 40) || 'ask', ...(Number.isFinite(ms) && ms > 0 ? { ms: Math.round(ms) } : {}) }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { messages, callerToken, stream, recentFollowUps } = req.body || {}
  // the previous answer's suggested questions (so NavAI never suggests the same one twice in a row): ≤ 6 short strings
  const recent = Array.isArray(recentFollowUps) ? recentFollowUps.filter(x => typeof x === 'string').map(x => x.slice(0, 120)).slice(0, 6) : []

  // 👍/👎 on an answer (action: 'feedback'): same login and NavAI access checks, then forwarded to the connector's
  // /feedback, which logs it with the question and answer. No new Vercel function (plan limit).
  const isFeedback = req.body?.action === 'feedback'
  const fb = isFeedback ? feedbackBody(req.body) : null

  if (!callerToken) return res.status(401).json({ error: 'Not logged in.' })
  if (isFeedback && !fb) return res.status(400).json({ error: 'rating (up/down) and question required' })
  if (!isFeedback && (!Array.isArray(messages) || messages.length === 0)) return res.status(400).json({ error: 'messages array required' })

  // Verify Supabase session and check user is active
  let admin
  try { admin = getAdminClient() } catch {
    return res.status(503).json({ error: 'Auth service unavailable.' })
  }

  const { data: userData, error: userErr } = await admin.auth.getUser(callerToken)
  if (userErr || !userData?.user) return res.status(401).json({ error: 'Session expired. Please log in again.' })

  const { data: profile, error: profileErr } = await admin
    .from('user_profiles')
    .select('is_active, is_admin')
    .eq('user_id', userData.user.id)
    .single()

  if (profileErr || !profile?.is_active) return res.status(403).json({ error: 'Your account has been deactivated. Contact your admin.' })

  // Pulse access, the same rule as App.jsx, read from the database (never from the request): the two
  // owners, or anyone granted the 'ask' tab. Being an admin alone doesn't grant it.
  const PULSE_WHITELIST = ['pranjal.t@myfrido.com', 'suraj.s@myfrido.com']
  if (!PULSE_WHITELIST.includes((userData.user.email || '').toLowerCase())) {
    const { data: grant, error: grantErr } = await admin
      .from('user_permissions')
      .select('tab')
      .eq('user_id', userData.user.id)
      .eq('tab', 'ask')
      .limit(1)
    if (grantErr) return res.status(503).json({ error: 'Auth service unavailable.' })
    if (!grant?.length) return res.status(403).json({ error: "You don't have access to NavAI" })
  }

  // The asking user's own page access, read from the database (never from the request body): the connector answers
  // only from areas this person can open on the dashboard. Admins see every page; others only their granted tabs.
  const { data: tabRows, error: tabsErr } = await admin.from('user_permissions').select('tab').eq('user_id', userData.user.id)
  if (tabsErr) return res.status(503).json({ error: 'Auth service unavailable.' })
  const access = { isAdmin: profile.is_admin === true, tabs: (tabRows || []).map(r => r.tab) }

  if (isFeedback) {
    const url = process.env.CONNECTOR_URL, key = process.env.CONNECTOR_API_KEY
    if (!url || !key) return res.status(503).json({ error: 'Data connector not configured.' })
    try {
      const up = await fetch(`${url}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({ ...fb, role: access.isAdmin ? 'admin' : 'user', channel: 'ask' }),
      })
      if (!up.ok) return res.status(502).json({ error: 'Could not save feedback.' })
      return res.status(200).json({ ok: true })
    } catch {
      return res.status(502).json({ error: 'Could not save feedback.' })
    }
  }

  // Files attached to the question (images, PDF, Excel/CSV and Word converted to text): re-checked here, never trusted from
  // the browser. Needs the 'ask:files' tab (admins have it). Nothing about a file is logged or stored.
  const checked = validateMessages(messages, access)
  if (!checked.ok) return res.status(checked.status).json({ error: checked.error })

  // Forward to connector — credentials stay server-side
  const connectorUrl = process.env.CONNECTOR_URL
  const connectorKey = process.env.CONNECTOR_API_KEY
  if (!connectorUrl || !connectorKey) return res.status(503).json({ error: 'Data connector not configured.' })

  try {
    const upstream = await fetch(`${connectorUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': connectorKey,
      },
      body: JSON.stringify({ messages: checked.messages, access, ...(stream === true ? { stream: true } : {}), ...(recent.length ? { recentFollowUps: recent } : {}) }),
    })

    // Streaming status lines (NavAI Phase 2): an NDJSON reply from the connector is passed through line by line, after one
    // "Checking your access" line (auth and permissions are already done above, with their real HTTP statuses). An old
    // connector, or one with NAVAI_STREAM off, answers with JSON and is handled exactly as before.
    if (stream === true && /application\/x-ndjson/.test(upstream.headers.get('content-type') || '') && upstream.body) {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Accel-Buffering', 'no')
      res.write(`${JSON.stringify({ type: 'status', id: 'access', text: 'Checking your access', state: 'done', ms: 0 })}\n`)
      const reader = upstream.body.getReader()
      // the browser left (tab closed, new question): stop reading the connector's reply
      // (res, not req: req 'close' fires as soon as the request body has been read)
      res.on?.('close', () => { if (!res.writableEnded) reader.cancel().catch(() => {}) })
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          res.write(value)
        }
      } catch {
        // headers are already sent, so a dropped connector becomes an error line the page shows as a sentence
        if (!res.writableEnded) res.write(`\n${JSON.stringify({ type: 'error', status: 502, error: 'Could not reach data connector. Please try again.' })}\n`)
      }
      return res.end()
    }

    const data = await upstream.json().catch(() => ({}))

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: data.error || `Connector error ${upstream.status}` })
    }

    return res.status(200).json(data)
  } catch {
    return res.status(502).json({ error: 'Could not reach data connector. Please try again.' })
  }
}
