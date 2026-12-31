// Net revenue targets (api/data/targets/net_revenue_2027.json). Served ONLY here, never from public/.
// No session: 401. Signed in but without Targets access (overview:targets, with the Overview Sales section; admins always): 403.
// The same check as the page and the card (src/targets/targetAccess.js). Month → ₹ only; channel targets are split in the app.
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAdminClient } from './_auth.js'
import { targetAccess } from '../src/targets/targetAccess.js'

const FILE = join(dirname(fileURLToPath(import.meta.url)), 'data', 'targets', 'net_revenue_2027.json')
let _file
export const loadTargetsFile = () => (_file ||= JSON.parse(readFileSync(FILE, 'utf8')))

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
  const acc = targetAccess({ isAdmin, tabs })
  if (!acc.targets) return res.status(403).json({ error: 'No access to targets' })
  try {
    const f = (deps.load || loadTargetsFile)()
    return res.status(200).json({ unit: f.unit, fy: f.fy, notes: f.notes, months: f.months, channelTargets: f.channelTargets || {} })
  } catch {
    return res.status(503).json({ error: 'Targets are not available right now' })
  }
}
