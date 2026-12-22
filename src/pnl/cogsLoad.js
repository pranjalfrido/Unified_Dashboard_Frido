import { authFetch } from '../authFetch.js'
import { cogsMonthlyMapOf } from './pnlUtils.js'

// /api/cogs-monthly loader shared by every P&L view (and the hidden previous-period instances).
// - One promise per calendar month, kept for the session: a month already asked for (or being asked for) is never asked again,
//   and a range that touches months not seen yet asks only for those.
// - One retry after COGS_RETRY_MS if a request fails or comes back with no rows (every month has a row for every SKU, so an
//   empty answer is a failure too). Still failing: the page falls back exactly as before (empty map = ASP estimate) and the
//   month is marked failed FOR THAT RANGE. A failed month is asked again when the range changes, or after Refresh
//   (resetCogsFailures) — not on every tab change.
const cogsRetry = { ms: globalThis.__COGS_RETRY_MS ?? 2000 } // scripts/test-cogs-retry.mjs sets __COGS_RETRY_MS = 0
const monthCache = new Map() // 'YYYY-MM-01' -> { p: Promise<{ rows } | { failed: true }>, failedFor: rangeKey | null }

export const monthsOfRange = (startDate, endDate) => {
  const out = []
  const s = String(startDate).slice(0, 7), e = String(endDate).slice(0, 7)
  let [y, m] = s.split('-').map(Number)
  const [ey, em] = e.split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++ } }
  return out
}

async function fetchCogsRows(startMonth, endMonth) {
  const r = await authFetch('/api/cogs-monthly', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ startMonth, endMonth }) })
  if (!r.ok) throw new Error(`cogs-monthly ${r.status}`)
  const d = await r.json()
  if (!Array.isArray(d.rows) || d.rows.length === 0) throw new Error('cogs-monthly returned no rows')
  return d.rows
}
async function fetchWithRetry(startMonth, endMonth) {
  try { return { rows: await fetchCogsRows(startMonth, endMonth) } } catch { /* retry once */ }
  await new Promise(res => setTimeout(res, cogsRetry.ms))
  try { return { rows: await fetchCogsRows(startMonth, endMonth) } } catch { return { failed: true } }
}

// Resolves { map, failed } for the months [startDate .. endDate] touch.
export async function loadCogsMonthly(startDate, endDate) {
  const months = monthsOfRange(startDate, endDate)
  const rangeKey = `${months[0]}|${months[months.length - 1]}`
  const missing = months.filter(m => { const e = monthCache.get(m); return !e || (e.failedFor != null && e.failedFor !== rangeKey) })
  if (missing.length) {
    const p = fetchWithRetry(missing[0], missing[missing.length - 1])
    for (const m of missing) {
      const ent = { p: p.then(r => (r.failed ? r : { rows: r.rows.filter(x => String(x.month).slice(0, 7) === m.slice(0, 7)) })), failedFor: null }
      monthCache.set(m, ent)
      ent.p.then(r => { if (r.failed && monthCache.get(m) === ent) ent.failedFor = rangeKey })
    }
  }
  const parts = await Promise.all(months.map(m => monthCache.get(m).p))
  if (parts.some(x => x.failed)) return { map: {}, failed: true }
  return { map: cogsMonthlyMapOf(parts.flatMap(x => x.rows)), failed: false }
}

// Refresh: forget failed months so the next load asks again.
export function resetCogsFailures() { for (const [m, e] of [...monthCache.entries()]) if (e.failedFor != null) monthCache.delete(m) }
export const __cogsCacheSize = () => monthCache.size
