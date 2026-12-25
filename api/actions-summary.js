/* global process */
import { getAdminClient } from './_auth.js'
import { visibleActions, makeCan } from '../src/actions/actionModel.js'
import { overlayStatus, STATUS_FILE } from '../src/dataStatus.js'

// Overview "Top actions" from every page's hourly cache. The file the hourly job writes (public/actions-summary.json, built by
// scripts/generate-actions-summary.mjs) holds every page's cards, so it is NOT served to the browser (admin only in api/_permissionMap.js,
// like alerts-data.json). This route reads it on the server and returns only the cards the signed-in person may see:
// a card with a `perm` is kept when the person holds one of those keys (admins: all), a card WITHOUT one is kept for admins only (fail closed).
// No session: 401. Same session and access check as api/alerts.js.

const FILE = 'actions-summary.json'

// Read from the site's own CDN with the cron secret (middleware lets that through). NOT from disk: a file read from public/ makes
// Vercel's tracer bundle the whole public/ folder into this function (see api/alerts.js).
async function readStatic(name, req) {
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host
  const secret = process.env.CRON_SECRET
  if (!host || !secret) throw new Error('actions summary input not available')
  const proto = req.headers?.['x-forwarded-proto'] || 'https'
  const r = await fetch(`${proto}://${host}/${name}`, { headers: { 'x-cron-secret': secret } })
  if (!r.ok) throw new Error(`${name} ${r.status}`)
  const j = await r.json()
  try {
    const sr = await fetch(`${proto}://${host}/${STATUS_FILE}`, { headers: { 'x-cron-secret': secret } })
    if (sr.ok) return overlayStatus(await sr.json(), name, j)
  } catch { /* no status file: the file's own stamps */ }
  return j
}

// The summary with only the cards `can` allows. Cards of a page the person cannot open never leave the server; `coverage` is kept (page names + reasons only).
export function filterSummary(summary, can) {
  if (!summary || !Array.isArray(summary.actions)) return null
  return { ...summary, actions: visibleActions(summary.actions, can) }
}

export default async function handler(req, res, deps = {}) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const admin = deps.admin || getAdminClient()
  const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  const { data: u, error: ue } = await admin.auth.getUser(token)
  if (ue || !u?.user) return res.status(401).json({ error: 'Invalid session' })
  const { data: prof, error: pe } = await admin.from('user_profiles').select('is_admin, is_active').eq('user_id', u.user.id).maybeSingle()
  if (pe) return res.status(500).json({ error: 'Could not check access' })
  if (!prof?.is_active) return res.status(403).json({ error: 'Access revoked' })
  const isAdmin = prof.is_admin === true
  let tabs = []
  if (!isAdmin) {
    const { data: rows, error: te } = await admin.from('user_permissions').select('tab').eq('user_id', u.user.id)
    if (te) return res.status(500).json({ error: 'Could not check access' })
    tabs = (rows || []).map(r => r.tab)
  }
  const can = makeCan({ isAdmin, tabs })
  try {
    const read = deps.readStatic || (n => readStatic(n, req))
    const out = filterSummary(await read(FILE), can)
    if (!out) return res.status(503).json({ error: 'Top actions are not available right now' })
    return res.status(200).json(out)
  } catch {
    return res.status(503).json({ error: 'Top actions are not available right now' })
  }
}
