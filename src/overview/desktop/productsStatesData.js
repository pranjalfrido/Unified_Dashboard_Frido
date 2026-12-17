// Pure data for the desktop Products + States row.
// Basis: gross revenue INCLUDING GST (same as the Gross tile), so the rows plus the "not mapped" line add up to the tile.
import { DESKTOP_METRIC_TARGETS } from '../../config/metricTargets.js'

export const TOP_N = 10
const PLACEHOLDER = s => !s || s === '—' || s === 'Others'

export const returnStatus = v => {
  const t = DESKTOP_METRIC_TARGETS.returnPct // 19.5 / 22 (approved 12 Dec 2026; was the old 8 / 15)
  if (!t || v == null || !isFinite(v)) return null
  return v > t.red ? 'bad' : v > t.amber ? 'warn' : 'good'
}

// One row per Category::SubCategory. The category of a SKU is the one that carries most of its revenue (as on the existing page).
// Rows with no sub-category / "Others" are not listed; they fall into `unmapped` together with revenue outside skuRows,
// so listed + unmapped == totalRev.
export function productRows({ skuRows = [], subCatMap = {}, subCatPrevMap = {}, totalRev = 0 }) {
  const bySku = {}
  skuRows.forEach(r => {
    const k = r.sku || 'Unknown'
    const e = bySku[k] || (bySku[k] = { category: r.category, subCategory: r.subCategory, top: -Infinity })
    if ((r.rev || 0) > e.top) { e.category = r.category; e.subCategory = r.subCategory; e.top = r.rev || 0 }
  })
  const g = {}
  skuRows.forEach(r => {
    const e = bySku[r.sku || 'Unknown']
    const cat = e.category || '—', sub = e.subCategory || '—'
    const key = `${cat}::${sub}`
    const x = g[key] || (g[key] = { key, name: sub, category: cat, value: 0, units: 0, orders: 0 })
    x.value += r.rev || 0; x.units += r.units || 0; x.orders += r.orders || 0
  })
  const all = Object.values(g)
  const listed = all.filter(r => !PLACEHOLDER(r.name) && !PLACEHOLDER(r.category)).map(r => {
    const sm = subCatMap[r.key], prev = subCatPrevMap[r.key]
    const lost = sm && sm.rev ? (sm.cancelRev || 0) + (sm.rtoRev || 0) + (sm.cirRev || 0) + (sm.returnRev || 0) : null
    return {
      ...r, share: totalRev > 0 ? r.value / totalRev * 100 : 0,
      delta: prev > 0 ? (r.value - prev) / prev * 100 : null,
      returnPct: lost != null ? lost / sm.rev * 100 : null,
      netRev: lost != null ? (sm.excRev || 0) * Math.max(0, 1 - lost / sm.rev) : null,
    }
  }).sort((a, b) => b.value - a.value)
  const sum = listed.reduce((s, r) => s + r.value, 0)
  const unmapped = totalRev - sum
  return { rows: listed, sum, unmapped: Math.abs(unmapped) >= 1 ? unmapped : 0, unmappedShare: totalRev > 0 ? unmapped / totalRev * 100 : 0, total: totalRev, count: listed.length }
}

const title = s => (s ? s.toLowerCase().replace(/(^|[\s&(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s)
// States: stateMap is keyed by upper-case state name. Not every sale has a state (offline / B2B / international), so
// the gap to the Gross tile is returned as `unattributed` and shown as its own line.
export function stateRows({ stateMap = {}, statePrevMap = {}, totalRev = 0 }) {
  const rows = Object.entries(stateMap).filter(([, v]) => (v?.rev || 0) > 0).map(([k, v]) => {
    const prev = statePrevMap[k]
    return { key: k, name: title(k), value: v.rev, orders: v.orders || 0, share: totalRev > 0 ? v.rev / totalRev * 100 : 0, delta: prev > 0 ? (v.rev - prev) / prev * 100 : null }
  }).sort((a, b) => b.value - a.value)
  const sum = rows.reduce((s, r) => s + r.value, 0)
  const un = totalRev - sum
  return { rows, sum, unattributed: Math.abs(un) >= 1 ? un : 0, unattributedShare: totalRev > 0 ? un / totalRev * 100 : 0, total: totalRev, count: rows.length }
}

// Growth view of the States card: the same rows, ranked by the rupee change against the previous period (largest move up or down first,
// so "where are we losing" and "where are we growing" are both at the top). A state with no previous revenue counts its whole revenue as change.
export function stateGrowthRows(s, statePrevMap = {}) {
  return s.rows.map(r => ({ ...r, change: r.value - (statePrevMap[r.key] > 0 ? statePrevMap[r.key] : 0) })).sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
}
