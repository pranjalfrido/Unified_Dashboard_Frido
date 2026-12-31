// Inventory > Demand planning data. Served ONLY here (never from public/): the nightly build (scripts/generate-demand-plan.mjs)
// writes api/data/demand/summary.json.gz and api/data/demand/history/<slug>.json.gz. No live BigQuery on a request.
//   GET /api/demand-plan?part=summary                -> per-SKU summary (cost / CM fields removed for everyone; CM1 % + margin-badge thresholds per access)
//   GET /api/demand-plan?part=history&product=<slug> -> weekly history of one product
// No session: 401. Signed in without inventory:demand or inventory:demand:marketing (admins always): 403. Marketing-only people get the same
// summary + history, read-only, with the same stripping: no cost / CM figure for anyone, CM1 % only with P&L / Inventory cost access.
import { readFileSync, existsSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAdminClient } from './_auth.js'
import { demandAccess, trimSummary, trimHistory } from '../src/demand/access.js'

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'data', 'demand')
const cache = new Map()
const readGz = rel => {
  if (cache.has(rel)) return cache.get(rel)
  const f = join(DIR, rel)
  if (!existsSync(f)) return null
  const v = JSON.parse(gunzipSync(readFileSync(f)).toString('utf8'))
  cache.set(rel, v)
  return v
}
const slugOk = s => /^[a-z0-9][a-z0-9_-]{0,120}$/.test(s)

export default async function handler(req, res, deps = {}) {
  res.setHeader('Cache-Control', 'private, no-store')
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
  const acc = demandAccess({ isAdmin, tabs })
  if (!acc.page && !acc.marketing.view) return res.status(403).json({ error: 'No access to demand planning' })
  const q = req.query || {}
  const part = String(q.part || req.body?.part || 'summary')
  const load = deps.load || readGz
  try {
    if (part === 'summary') {
      const s = load('summary.json.gz')
      if (!s) return res.status(503).json({ error: 'Demand plan is not built yet' })
      return res.status(200).json(trimSummary(s, acc))
    }
    if (part === 'history') {
      const slug = String(q.product || req.body?.product || '')
      if (!slugOk(slug)) return res.status(400).json({ error: 'Bad product' })
      const h = load(`history/${slug}.json.gz`)
      if (!h) return res.status(404).json({ error: 'No history for this product' })
      return res.status(200).json(trimHistory(h, acc))
    }
    return res.status(400).json({ error: 'Unknown part' })
  } catch {
    return res.status(503).json({ error: 'Demand plan is not available right now' })
  }
}
