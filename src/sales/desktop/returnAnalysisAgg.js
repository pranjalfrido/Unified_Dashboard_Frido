import { reasonsFor } from '../returnAnalysisData.js'
import { OWNER_OF, ALIASES, OWNERS } from '../../config/returnReasonOwners.js'

// Return analysis (desktop): client-side aggregation of what /api/return-analysis already returns. No new numbers come from the server.
// Definitions: Total return % = Cancel % + RTO % + CIR %. Exchange is shown on its own and is NOT part of the total.
// Retained revenue = Gross - Cancel - RTO - CIR value. Retained % = 100 - Total return %.

const sfx = basis => (basis === 'qty' ? 'PctQty' : 'Pct')

// One table row (product / sku / payment type / month) with the derived columns, on a revenue or qty basis.
export function enrich(r, basis = 'revenue') {
  const s = sfx(basis)
  const lost = (r.cancelRev || 0) + (r.rtoRev || 0) + (r.cirRev || 0)
  const total = r[`totalReturn${s}`]
  return { ...r, cancel: r[`cancel${s}`], rto: r[`rto${s}`], cir: r[`cir${s}`], exch: r[`exchange${s}`], total, lost, retained: (r.revenue || 0) - lost, retainedPct: total == null ? null : 100 - total }
}

// Totals row: sums for revenue / qty / ₹, each rate weighted by the rows' revenue (or qty), so it matches the headline.
export function totalsOf(rows, basis = 'revenue') {
  const w = basis === 'qty' ? 'qty' : 'revenue'
  const e = rows.map(r => enrich(r, basis))
  const den = e.reduce((s, r) => s + (r[w] || 0), 0)
  const wp = k => (den > 0 ? e.reduce((s, r) => s + (r[w] || 0) * (r[k] || 0), 0) / den : 0)
  const revenue = e.reduce((s, r) => s + (r.revenue || 0), 0)
  const lost = e.reduce((s, r) => s + r.lost, 0)
  const total = wp('total')
  return { revenue, qty: e.reduce((s, r) => s + (r.qty || 0), 0), orders: e.reduce((s, r) => s + (r.orders || 0), 0), lost, retained: revenue - lost, cancel: wp('cancel'), rto: wp('rto'), cir: wp('cir'), exch: wp('exch'), total, retainedPct: 100 - total }
}

// ── headline ──
export function headlineNumbers(k, qty = null) {
  const orders = k.orders != null ? k.orders : null
  const ordersChg = k.orders != null && k.prevOrders > 0 ? (k.orders - k.prevOrders) / k.prevOrders * 100 : null
  const lost = (k.cancelRev || 0) + (k.rtoRev || 0) + (k.cirRev || 0)
  const gross = k.totalRevenue || 0
  const retained = gross - lost
  const prevGross = k.prevTotalRevenue || 0
  const prevRetained = prevGross > 0 && k.prevReturnPct != null ? prevGross * (1 - k.prevReturnPct / 100) : null
  const per100 = { cancel: k.cancelPct, rto: k.rtoPct, cir: k.cirPct, retained: 100 - k.returnPct }
  return {
    gross, lost, retained, retainedPct: gross > 0 ? retained / gross * 100 : null, qty, orders, ordersChg, per100,
    retainedChg: prevRetained > 0 ? (retained - prevRetained) / prevRetained * 100 : null,
  }
}

const iso = d => d.toISOString().slice(0, 10)
const utc = s => new Date(`${s}T00:00:00Z`)
// The period of the same length that ends the day before `start`.
export function prevRange(start, end) {
  if (!start || !end) return null
  const n = Math.round((utc(end) - utc(start)) / 86400000) + 1
  const pe = utc(start); pe.setUTCDate(pe.getUTCDate() - 1)
  const ps = new Date(pe); ps.setUTCDate(ps.getUTCDate() - (n - 1))
  return { start: iso(ps), end: iso(pe) }
}

// Days up to this date (inclusive) have had ~2 weeks to receive their returns ("settled").
export function settledCutoff(todayIso, cutoffDays) {
  const d = utc(todayIso); d.setUTCDate(d.getUTCDate() - cutoffDays); return iso(d)
}

// Daily rows → daily / weekly / monthly points. Rates are re-derived from summed ₹ (revenue-weighted), so a week or month equals what the tables show.
export function groupTrend(daily, groupBy, cutoff) {
  const key = d => {
    if (groupBy === 'daily') return d
    if (groupBy === 'monthly') return d.slice(0, 7)
    const x = utc(d); const dow = x.getUTCDay(); x.setUTCDate(x.getUTCDate() - (dow === 0 ? 6 : dow - 1)); return iso(x)
  }
  const m = new Map()
  ;[...daily].sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
    const k = key(r.date)
    const g = m.get(k) || { date: groupBy === 'monthly' ? `${k}-01` : k, revenue: 0, qty: 0, cancelRev: 0, rtoRev: 0, cirRev: 0, last: r.date }
    g.revenue += r.revenue || 0; g.qty += r.qty || 0; g.cancelRev += r.cancelRev || 0; g.rtoRev += r.rtoRev || 0; g.cirRev += r.cirRev || 0; g.last = r.date
    m.set(k, g)
  })
  return [...m.values()].map(g => {
    const p = v => (g.revenue > 0 ? v / g.revenue * 100 : 0)
    const cancel = p(g.cancelRev), rto = p(g.rtoRev), cir = p(g.cirRev)
    return { ...g, cancel, rto, cir, total: cancel + rto + cir, settled: cutoff ? g.last <= cutoff : true }
  })
}

// ── reasons ──
const nk = s => String(s ?? '').trim().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').toLowerCase()
const ALIAS = Object.fromEntries(Object.entries(ALIASES).map(([a, b]) => [nk(a), b]))
const OWNER = Object.fromEntries(Object.entries(OWNER_OF).map(([a, b]) => [nk(a), b]))
// The reason the data holds → one canonical spelling (aliases merged).
export const canonReason = s => ALIAS[nk(s)] || String(s ?? 'Unknown').trim() || 'Unknown'
export const ownerOf = reason => OWNER[nk(canonReason(reason))] || null
// Display: "Size/ Product" → "Size / Product".
export const reasonLabel = s => canonReason(s).replace(/\s*\/\s*/g, ' / ')

// reasons (reasonsFor output rows) → one row per canonical reason, biggest first, with owner and the raw rows kept for the expand.
export function groupReasons(list) {
  const m = {}
  list.forEach(r => {
    const c = canonReason(r.reason)
    const g = m[c] || (m[c] = { reason: c, owner: ownerOf(c), count: 0, revenueImpact: 0, subs: [] })
    g.count += r.count; g.revenueImpact += r.revenueImpact || 0; g.subs.push(r)
  })
  return Object.values(m).sort((a, b) => b.count - a.count)
}

export function ownerTotals(groups) {
  const total = groups.reduce((s, g) => s + g.count, 0)
  const out = Object.keys(OWNERS).map(o => {
    const gs = groups.filter(g => g.owner === o)
    const count = gs.reduce((s, g) => s + g.count, 0)
    return { owner: o, count, revenueImpact: gs.reduce((s, g) => s + g.revenueImpact, 0), share: total ? count / total * 100 : 0 }
  })
  return { total, owners: out }
}

// Reason × category from reasonsBySubCategory (sub-category → category through the product table). Cells = share of that category's reasons.
// Largest-remainder rounding: counts -> whole-number percentages that add to exactly 100 (all zeros stay 0 when the total is 0).
export function pctColumn(counts) {
  const tot = counts.reduce((a, b) => a + (b || 0), 0)
  if (!(tot > 0)) return counts.map(() => 0)
  const raw = counts.map(n => (n || 0) / tot * 100)
  const out = raw.map(Math.floor)
  let left = 100 - out.reduce((a, b) => a + b, 0)
  raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => { out[i] += 1 })
  return out
}

// Heat-map cell colour for a share (0-100): green overlay strength and the text colour with the better contrast against that shade
// (dark text on light shades, white only on the darkest).
export function heatInk(share) {
  const a = Math.min(0.9, 0.08 + share / 100 * 1.5)
  const bg = [31, 90, 61].map(v => v * a + 255 * (1 - a))
  const lum = rgb => { const f = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2] }
  const L = lum(bg), cr = o => (Math.max(L, o) + 0.05) / (Math.min(L, o) + 0.05)
  const white = cr(1), dark = cr(lum([24, 34, 29]))
  return { bg: `rgba(31,90,61,${a.toFixed(2)})`, color: white > dark ? '#fff' : '#18221d' }
}

export function reasonByCategory(bySub, kind, catOfSub, maxCats = 6) {
  const cat = {}, tot = {}, own = {}
  bySub.filter(r => kind === 'all' || r.kind === kind).forEach(r => {
    const c = catOfSub[r.subCategory] || 'Other', re = canonReason(r.reason)
    cat[c] = cat[c] || {}; cat[c][re] = (cat[c][re] || 0) + r.count
    tot[c] = (tot[c] || 0) + r.count
    const o = ownerOf(re)
    if (o) { own[c] = own[c] || {}; own[c][o] = (own[c][o] || 0) + r.count }
  })
  const cats = Object.keys(tot).sort((a, b) => tot[b] - tot[a]).slice(0, maxCats)
  const rs = {}
  cats.forEach(c => Object.entries(cat[c]).forEach(([re, n]) => { rs[re] = (rs[re] || 0) + n }))
  const reasons = Object.keys(rs).sort((a, b) => rs[b] - rs[a])
  const share = (c, re) => (tot[c] ? (cat[c][re] || 0) / tot[c] * 100 : 0)
  // whole-number % per cell that adds to exactly 100 down each column (largest remainder), for display
  const col = {}
  cats.forEach(c => { col[c] = pctColumn(reasons.map(re => cat[c][re] || 0)) })
  const pct = (c, re) => (col[c] ? col[c][reasons.indexOf(re)] : 0)
  return { cats, reasons, share, pct, totals: tot, ownerShare: (c, o) => (tot[c] ? ((own[c] || {})[o] || 0) / tot[c] * 100 : 0) }
}

// 2-3 plain sentences from the grid (ignores categories with fewer than minN reason rows).
export function reasonTakeaways(grid, minN = 100) {
  const cats = grid.cats.filter(c => grid.totals[c] >= minN)
  const out = []
  let best = null
  cats.forEach(c => grid.reasons.forEach(re => { const s = grid.share(c, re); if (!best || s > best.s) best = { c, re, s } }))
  if (best) {
    const o = ownerOf(best.re)
    out.push({ head: `${best.c}:`, text: `${best.s.toFixed(0)}% of its returns are "${reasonLabel(best.re)}"${o === 'Product' ? ': a product fix, not a customer one.' : o === 'Customer' ? ': better size guides and listings would help.' : o === 'Warehouse' ? ': check picking and packing.' : '.'}` })
  }
  let wh = null
  cats.forEach(c => { const s = grid.ownerShare(c, 'Warehouse'); if (!wh || s > wh.s) wh = { c, s } })
  if (wh && wh.s > 0) out.push({ head: `${wh.c}:`, text: `${wh.s.toFixed(0)}% of its returns are warehouse faults (wrong item sent or missing): the biggest of any category, check picking.` })
  let cu = null
  cats.forEach(c => { if (best && c === best.c) return; const s = grid.ownerShare(c, 'Customer'); if (!cu || s > cu.s) cu = { c, s } })
  if (cu && cu.s > 0) out.push({ head: `${cu.c}:`, text: `${cu.s.toFixed(0)}% of its returns are ordered-wrong (size, product, colour): clearer size guides would help.` })
  return out
}

// ── Where to act first ──
const MAIN_TYPES = [['cancelRev', 'Cancel'], ['rtoRev', 'RTO'], ['cirRev', 'CIR']]
export function actFirstRows({ topProducts = [], types = [], bySub = [] }) {
  const catG = {}, catL = {}
  topProducts.forEach(r => { catG[r.category] = (catG[r.category] || 0) + (r.grossRev || 0); catL[r.category] = (catL[r.category] || 0) + (r.returnRevLost || 0) })
  const typeOf = {}
  types.forEach(r => { typeOf[`${r.category}::${r.subCategory}`] = r })
  const topReason = {}
  bySub.filter(r => r.kind === 'cir').forEach(r => { const t = topReason[r.subCategory] || (topReason[r.subCategory] = {}); const c = canonReason(r.reason); t[c] = (t[c] || 0) + r.count })
  return topProducts.map(r => {
    const t = typeOf[`${r.category}::${r.subCategory}`]
    let main = null
    if (t) { const best = MAIN_TYPES.map(([k, l]) => [l, t[k] || 0]).sort((a, b) => b[1] - a[1])[0]; main = best[1] > 0 ? best[0] : null }
    const tr = topReason[r.subCategory]
    const reason = tr ? Object.entries(tr).sort((a, b) => b[1] - a[1])[0][0] : null
    const catAvg = catG[r.category] > 0 ? catL[r.category] / catG[r.category] * 100 : null
    return { ...r, catAvg, gap: catAvg != null && r.returnPct != null ? r.returnPct - catAvg : null, main, reason, owner: reason ? ownerOf(reason) : null }
  })
}

// ── payment type / cancellation takeaways ──
export function paymentTakeaways(rows, basis = 'revenue') {
  const e = rows.map(r => enrich(r, basis)).filter(r => r.paymentType)
  const tot = e.reduce((s, r) => s + (r.revenue || 0), 0)
  const big = e.filter(r => tot > 0 && r.revenue / tot >= 0.02)
  const out = []
  if (big.length >= 2) {
    const lo = [...big].sort((a, b) => a.retainedPct - b.retainedPct)[0], hi = [...big].sort((a, b) => b.retainedPct - a.retainedPct)[0]
    const part = [['Cancel', lo.cancel], ['RTO', lo.rto], ['CIR', lo.cir]].sort((a, b) => b[1] - a[1])[0]
    out.push({ head: `${lo.paymentType} keeps ₹${lo.retainedPct.toFixed(1)} of every ₹100`, text: `vs ₹${hi.retainedPct.toFixed(1)} for ${hi.paymentType}. ${part[0]} at ${part[1].toFixed(1)}% is the biggest gap.` })
  }
  if (big.length >= 1) {
    const c = [...big].sort((a, b) => b.cancel - a.cancel)[0]
    out.push({ head: `${c.paymentType} cancels ${c.cancel.toFixed(1)}%`, text: 'the highest of any payment type.' })
  }
  return out
}

export const BUCKETS = ['0-1', '2-4', '5-7', '8-10', '10+']
export function cancelShares(rows, subs = []) {
  const t = Object.fromEntries([...BUCKETS, 'Unknown'].map(b => [b, 0]))
  ;(rows || []).forEach(r => { if (subs.length === 0 || subs.includes(r.subCategory)) t[r.bucket] = (t[r.bucket] || 0) + r.cancelCount })
  const total = BUCKETS.reduce((s, b) => s + t[b], 0) // buckets with a known cancel date; 'Unknown' (no cancel date) is left out of the shares
  const pct = n => (total ? n / total * 100 : null)
  const all = total + t.Unknown
  return { total, unknown: t.Unknown, unknownPct: all ? t.Unknown / all * 100 : null, within1: pct(t['0-1']), after5: pct(t['5-7'] + t['8-10'] + t['10+']) }
}

// Previous period's trend lined up with this period's points by position (day 1 with day 1, week 1 with week 1 ...).
// Returns one value per current point, or null where the previous period has no point (null when there is no previous data at all).
export function alignPrev(rows, prevDaily, groupBy) {
  if (!prevDaily || !prevDaily.length) return null
  const prev = groupTrend(prevDaily, groupBy, null)
  return rows.map((_, i) => (prev[i] ? prev[i].total : null))
}

// Reasons table "vs prev": change in a reason's share of all reason orders, in points (now minus previous). Returns { reason: pts } or null.
export function reasonShareChange(groups, prevGroups) {
  const tot = g => g.reduce((s, x) => s + x.count, 0)
  const a = tot(groups), b = tot(prevGroups || [])
  if (!a || !b) return null
  const prevShare = {}
  prevGroups.forEach(g => { prevShare[g.reason] = g.count / b * 100 })
  const out = {}
  groups.forEach(g => { out[g.reason] = g.count / a * 100 - (prevShare[g.reason] || 0) })
  return out
}

// ── "Why customers return": several products at once (the searchable multi-select) ──
// products: array of sub-category names; empty = all products. Same merge rule as reasonsFor (same reason + sub-reason added together).
export function pickBySub(bySub = [], products = []) {
  if (!products || !products.length) return bySub
  const set = new Set(products)
  return bySub.filter(r => set.has(r.subCategory))
}
export function reasonsForProducts(kind, cir = [], exchange = [], bySub = [], products = []) {
  if (!products || !products.length) return reasonsFor(kind, cir, exchange, bySub, '')
  const src = pickBySub(bySub, products).filter(r => kind === 'all' || r.kind === kind)
  const m = new Map()
  src.forEach(r => {
    const k = `${r.reason}|||${r.subReason}`
    const g = m.get(k)
    if (g) { g.count += r.count; g.revenueImpact += r.revenueImpact || 0 } else m.set(k, { ...r })
  })
  return [...m.values()]
}
