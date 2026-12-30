// Pure helpers for the incremental stock-run history of scripts/generate-demand-plan.mjs (no I/O, no BigQuery).
// A "run" row is what SQL_RUNS returns: { k, run_start, run_end, first_snap } (ISO dates, one row per uninterrupted in-stock run of a SKU).
// Base file = the same information up to a cutoff day B (end of a full month), stored compactly:
//   { cutoff: 'YYYY-MM-DD', skus: { [k]: { f: first_snap, r: [[start, end], ...] } } }
// Nightly only the days after B are queried; the two parts are merged back into the row shape the generator already reads.
const DAY = 86400000
const T = s => Date.parse(s + 'T00:00:00Z')
const iso = t => new Date(t).toISOString().slice(0, 10)

export const addDays = (d, n) => iso(T(d) + n * DAY)
export const monthEnd = ym => iso(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0))   // 'YYYY-MM' -> last day

// Rows -> compact base clipped to `cutoff`: runs starting after it are dropped, a run crossing it ends on it.
// Touching runs (next starts the day after the previous ends) are joined: the day flags are unchanged.
export function rowsToBase(rows, cutoff) {
  const skus = {}
  for (const r of rows) {
    const s = skus[r.k] || (skus[r.k] = { f: r.first_snap, r: [] })
    if (r.first_snap && (!s.f || r.first_snap < s.f)) s.f = r.first_snap
    if (r.run_start > cutoff) continue
    s.r.push([r.run_start, r.run_end > cutoff ? cutoff : r.run_end])
  }
  for (const k of Object.keys(skus)) {
    const a = skus[k].r.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)), out = []
    for (const [s, e] of a) {
      const l = out[out.length - 1]
      if (l && s <= addDays(l[1], 1)) { if (e > l[1]) l[1] = e } else out.push([s, e])
    }
    skus[k].r = out
  }
  return { cutoff, skus }
}
export const baseToRows = base => {
  const rows = []
  for (const [k, v] of Object.entries(base?.skus || {})) for (const [s, e] of v.r) rows.push({ k, run_start: s, run_end: e, first_snap: v.f })
  return rows
}
// Base (<= cutoff) + recent rows (days after the cutoff) -> rows as the full query would have returned them (first_snap = the SKU's earliest).
export function mergeRuns(base, recent) {
  const rows = [...baseToRows(base), ...recent]
  const f = new Map(Object.entries(base?.skus || {}).filter(([, v]) => v.f).map(([k, v]) => [k, v.f]))   // also SKUs whose runs all start after the cutoff
  for (const r of rows) { const c = f.get(r.k); if (r.first_snap && (!c || r.first_snap < c)) f.set(r.k, r.first_snap) }
  return rows.map(r => ({ ...r, first_snap: f.get(r.k) ?? r.first_snap }))
}
// New cutoff: the end of the last complete month before the as-of month; the base is only moved when it is more than `maxAgeDays` old.
export function nextCutoff(asOf, cutoff, maxAgeDays = 35) {
  if ((T(asOf) - T(cutoff)) / DAY <= maxAgeDays) return cutoff
  const y = +asOf.slice(0, 4), m = +asOf.slice(5, 7)
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
  const c = monthEnd(prev)
  return c > cutoff ? c : cutoff
}
// Day flags of one SKU (index = days since d0): the generator's in-stock array.
export function flagsOf(rows, k, d0, nDays) {
  const a = new Uint8Array(nDays), z = Date.parse(d0 + 'T00:00:00Z')
  for (const r of rows) {
    if (r.k !== k) continue
    const s = Math.max(0, Math.round((T(r.run_start) - z) / DAY)), e = Math.min(nDays - 1, Math.round((T(r.run_end) - z) / DAY))
    for (let i = s; i <= e; i++) a[i] = 1
  }
  return a
}
