/* global process */
// Offline sales CM2/CM3/EBITDA cost mapping — reads public.offline_sales_cost_mapping (Supabase).
// Called by PnLPage when activeTab === 'offline'; returns team-level costs grouped by P&L level
// (cm2 / cm3 / ebitda) so the frontend can compute CM2 = CM1 − cm2Costs, CM3 = CM2 − cm3Costs,
// EBITDA = CM3 − ebitdaCosts, filtered by the selected sub-channel (all / b2b / Stockist).
//
// Team → sub-channel mapping:  Savio → B2B,  Ravi + Sayball → Stockist
// Rows where applicable_in = 'NaN' or null are historic incomplete entries and are skipped.
// total_cost may be an Indian-format string like "26,19,609" — stripped of commas before parsing.

import pkg from 'pg'
const { Pool } = pkg

let pool
function getPool() {
  if (!pool) {
    const connStr = process.env.SUPABASE_URL
    if (!connStr) throw new Error('SUPABASE_URL not configured')
    pool = new Pool({
      connectionString: connStr,
      ssl: { rejectUnauthorized: false },
      max: 4,
      connectionTimeoutMillis: 20_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 30_000,
    })
    pool.on('error', e => console.error('[offline-costs pool]', e.message))
  }
  return pool
}

// Parse Indian-formatted numbers: "26,19,609" → 2619609, "1376963.17" → 1376963.17, null → 0
function parseCost(v) {
  if (v == null || v === 'NaN' || v === '') return 0
  const n = parseFloat(String(v).replace(/,/g, ''))
  return Number.isFinite(n) ? n : 0
}

// Cache per month-range: costs rarely change mid-day
const TTL_MS = 30 * 60 * 1000
const cache = new Map()

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })

  const t0 = Date.now()
  const log = (lvl, status, extra = {}) =>
    console[lvl](JSON.stringify({ route: 'offline-costs', status, ms: Date.now() - t0, ...extra }))

  const { startMonth, endMonth } = req.body || {}
  if (!startMonth || !endMonth) {
    log('warn', 400, { reason: 'startMonth / endMonth missing' })
    return res.status(400).json({ error: 'startMonth and endMonth required' })
  }

  const ck = `${startMonth}|${endMonth}`
  const hit = cache.get(ck)
  if (hit && Date.now() - hit.at < TTL_MS) return res.status(200).json(hit.body)

  try {
    const db = await getPool().connect()
    let rows
    try {
      // Filter: applicable_in must be one of cm2/cm3/ebitda (skip 'NaN'/null historic rows).
      // month_year is stored as a timestamp string like "2026-11-26 00:00:00"; extract year-month
      // by casting and comparing so we can filter by the selected date range.
      const result = await db.query(`
        SELECT team, cost_type, total_cost, applicable_in,
               TO_CHAR(month_year::timestamp, 'YYYY-MM') AS month
          FROM public.offline_sales_cost_mapping
         WHERE applicable_in IN ('cm2', 'cm3', 'ebitda')
           AND month_year::timestamp >= $1::timestamp
           AND month_year::timestamp <  ($2::timestamp + INTERVAL '1 month')
         ORDER BY month, team, applicable_in, cost_type
      `, [startMonth, endMonth])
      rows = result.rows
    } finally {
      db.release()
    }

    // Build: { savio: { cm2: 0, cm3: 0, ebitda: 0 }, ravi: {...}, sayball: {...} }
    const teams = { savio: { cm2: 0, cm3: 0, ebitda: 0 }, ravi: { cm2: 0, cm3: 0, ebitda: 0 }, sayball: { cm2: 0, cm3: 0, ebitda: 0 } }
    // Also track cost_type detail for the breakdown display
    const detail = { savio: [], ravi: [], sayball: [] }

    for (const r of rows) {
      const team = r.team?.toLowerCase()
      if (!teams[team]) continue
      const cost = parseCost(r.total_cost)
      const level = r.applicable_in // 'cm2' | 'cm3' | 'ebitda'
      teams[team][level] = (teams[team][level] || 0) + cost
      detail[team].push({ cost_type: r.cost_type, level, cost, month: r.month })
    }

    const noData = rows.length === 0
    const body = { teams, detail, noData }
    if (cache.size > 50) cache.clear()
    cache.set(ck, { at: Date.now(), body })
    log('info', 200, { rows: rows.length, noData })
    return res.status(200).json(body)
  } catch (e) {
    if (hit) {
      log('error', 200, { stale: true, error: e.message })
      res.setHeader('X-Offline-Costs-Stale', '1')
      return res.status(200).json(hit.body)
    }
    log('error', 500, { error: e.message })
    return res.status(500).json({ error: e.message })
  }
}
