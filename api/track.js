import { getAdminClient, requireActiveUser } from './_auth.js'
import { pageLabel } from './presence.js'

// Usage analytics: which account used which tab/button/filter (docs: scripts/sql/user-events.sql).
// Covers both curated events (tab, export, action — clean labels fired explicitly by the frontend)
// and auto-captured ones (click, filter — free-text labels pulled from whatever element was clicked,
// see src/track.js's document-level listener), so "label" is deliberately permissive here: any
// printable text up to 120 chars, not a strict charset. Only type and page are tightly checked.
//   POST { action: 'log', events: [{ type, label, page, meta }, ...] }  any signed-in active user,
//     up to 40 events per call (client batches locally and flushes every ~8s, or on tab hide).
//   GET  ?action=summary                                                admin, or anyone granted the
//     'usage-analytics' permission key (Profile > Team members): per-user rollup (event counts by
//     label) for the last 30 days, plus the most recent 500 raw events.
const MAX_EVENTS = 40
const TYPE_RE = /^[a-z_]{1,24}$/
// Printable text, no control characters; length is the real guard (applied via slice below).
// eslint-disable-next-line no-control-regex -- deliberately excluding control chars
const LABEL_RE = /^[^\x00-\x1f\x7f]{1,120}$/

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'POST') {
    const admin = getAdminClient()
    const who = await requireActiveUser(req, admin)
    if (!who.ok) return res.status(who.status).json({ error: who.error })
    const { action, events } = req.body || {}
    if (action !== 'log') return res.status(400).json({ error: 'Unknown action' })
    if (!Array.isArray(events) || !events.length) return res.status(204).end()

    const rows = events.slice(0, MAX_EVENTS)
      .filter(e => e && TYPE_RE.test(e.type || '') && typeof e.label === 'string' && LABEL_RE.test(e.label))
      .map(e => ({
        user_id: who.user.id,
        event_type: e.type,
        label: String(e.label).slice(0, 120),
        page: typeof e.page === 'string' && /^\/[a-z0-9/_-]{0,80}$/i.test(e.page) ? e.page : '',
        meta: e.meta && typeof e.meta === 'object' ? e.meta : {},
      }))
    if (!rows.length) return res.status(204).end()
    const { error } = await admin.from('user_events').insert(rows)
    if (error) return res.status(500).json({ error: error.message })
    return res.status(204).end()
  }

  if (req.method === 'GET') {
    const admin = getAdminClient()
    const who = await requireActiveUser(req, admin)
    if (!who.ok) return res.status(who.status).json({ error: who.error })
    if (req.query?.action !== 'summary') return res.status(400).json({ error: 'Unknown action' })

    const { data: profile, error: profileErr } = await admin.from('user_profiles').select('is_admin').eq('user_id', who.user.id).maybeSingle()
    if (profileErr) return res.status(500).json({ error: profileErr.message })
    if (!profile?.is_admin) {
      const { data: grants, error: grantErr } = await admin.from('user_permissions').select('tab').eq('user_id', who.user.id).eq('tab', 'usage-analytics')
      if (grantErr) return res.status(500).json({ error: grantErr.message })
      if (!grants?.length) return res.status(403).json({ error: "You don't have access to Usage Analytics." })
    }

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const [{ data: rows, error }, { data: people, error: pErr }] = await Promise.all([
      admin.from('user_events').select('user_id, event_type, label, page, at').gte('at', since).order('at', { ascending: false }).limit(20000),
      admin.from('user_profiles').select('user_id, name, email'),
    ])
    if (error || pErr) return res.status(500).json({ error: (error || pErr).message })
    const who2 = Object.fromEntries((people || []).map(p => [p.user_id, p]))

    // Per-user rollup: event counts by label, last activity.
    const byUser = {}
    for (const r of rows || []) {
      const u = (byUser[r.user_id] ||= { userId: r.user_id, name: who2[r.user_id]?.name || who2[r.user_id]?.email || 'Unknown', labels: {}, pages: {}, lastEvent: r.at, count: 0 })
      u.count++
      u.labels[r.label] = (u.labels[r.label] || 0) + 1
      if (r.page) u.pages[r.page] = (u.pages[r.page] || 0) + 1
      if (r.at > u.lastEvent) u.lastEvent = r.at
    }
    const summary = Object.values(byUser)
      .map(u => ({
        ...u,
        topLabels: Object.entries(u.labels).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, n]) => ({ label, count: n })),
        topPages: Object.entries(u.pages).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([page, n]) => ({ page, label: pageLabel(page), count: n })),
      }))
      .sort((a, b) => new Date(b.lastEvent) - new Date(a.lastEvent))

    const recent = (rows || []).slice(0, 500).map(r => ({ userId: r.user_id, name: who2[r.user_id]?.name || who2[r.user_id]?.email || 'Unknown', type: r.event_type, label: r.label, page: r.page, pageLabel: r.page ? pageLabel(r.page) : '', at: r.at }))

    return res.status(200).json({ summary, recent, since })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
