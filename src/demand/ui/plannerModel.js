import { STATUS_ORDER } from '../rules.js'
import { skuLabel } from '../format.js'
import * as demand from '../index.js'
import { matchSearch, searchActive } from '../search.js'
import { productRunOut } from '../product.js'

export { skuLabel }
const num = v => (v == null || !Number.isFinite(Number(v)) ? 0 : Number(v))

// Plain-word definitions for the Class and Lifecycle headers and the legend line (same numbers as the rules in src/demand/rules.js).
export const LEGEND_TEXT = {
  class: 'ABC = share of last 12-month sales: A = top 80%, B = next 15%, C = last 5%. XYZ = how steady weekly sales are: X steady, Y variable, Z erratic.',
  lifecycle: 'New = first sale under 90 days ago. Growing / Declining = sales up / down 20% or more vs last year. Seasonal = big swing between months. Fallen star = A or B item, in stock, selling 40% or more below normal. Dormant = no sale for 90+ days. Otherwise Stable.',
  line: 'Class: A/B/C = sales rank (A top 80%, B next 15%, C last 5%); X/Y/Z = steady / variable / erratic. Lifecycle: New under 90 days; Growing or Declining = 20%+ change vs last year; Fallen star = 40%+ below normal; Dormant = no sale in 90 days.',
}

// Planner columns. Money columns (cost) are removed from the list, not just blanked, for users without cost access.
export const PLANNER_COLS = [
  ['product', 320], ['status', 96], ['gap', 80], ['gapLoss', 108], ['qty', 120], ['cost', 124], ['orderBy', 150], ['cover', 116],
  ['src', 76], ['class', 64], ['lifecycle', 100], ['now', 66], ['normal', 72], ['best', 66], ['forecast', 80], ['rate', 190], ['doi', 108],
]
export const COST_COLS = new Set(['cost'])
export const plannerCols = cost => PLANNER_COLS.filter(([id]) => cost || !COST_COLS.has(id))

// Name shown for a row: SKU rows = "SKU code · sub-category" (never the item-master name); product rows = product name.
export const rowName = r => skuLabel(r)
export const productName = p => p?.name || ''

// Order-qty breakdown. Uses orderBreakdown() from the maths if it exists, else works it out from the plan row.
export function breakdownOf(r) {
  if (typeof demand.orderBreakdown === 'function') return demand.orderBreakdown(r)
  const rate = num(r.rate), target = num(r.targetDoi), safety = num(r.safetyUnits)
  const rateTimesDays = Math.max(0, rate * target - safety)
  const backlog = num(r.backlog), stock = num(r.stock), putaway = num(r.putaway), inbound = r.poSuspect ? 0 : num(r.openPo)
  const raw = num(r.orderQtyRaw)
  const lines = [
    { label: `Rate ${Math.round(rate * 10) / 10}/day × ${Math.round(target)} days`, value: rateTimesDays, sign: 1 },
    { label: 'Safety stock', value: safety, sign: 1 },
    { label: 'Backlog (already sold, not shipped)', value: backlog, sign: 1 },
    { label: 'Stock on hand', value: stock + putaway, sign: -1 },
    { label: 'Inbound (open POs)', value: inbound, sign: -1 },
    { label: 'Suspect PO (not counted)', value: 0, sign: -1 },
  ]
  return { rate, targetDoi: target, rateTimesDays, safetyUnits: safety, backlog, stock, putaway, inbound, suspectPo: 0, raw, carton: r.carton ?? null, qty: num(r.orderQty), lines }
}

// SKUs that run out before the inbound arrives. Uses stockoutBeforeInbound() if it exists, else plan rows with a gap.
export function stockoutRows(rows, skuIdx) {
  if (typeof demand.stockoutBeforeInbound === 'function') return demand.stockoutBeforeInbound(rows)
  return rows.filter(r => !r.notForSale && num(r.gapDays) > 0).map(r => ({
    sku: r.sku, product: r.product, subCategory: r.subCategory, label: skuLabel(r), stockoutDate: r.runsOutDate, inboundEta: skuIdx?.get(r.sku)?.openPoEta ?? null,
    gapDays: r.gapDays, lostRupees: r.gapLoss, poSuspect: r.poSuspect, poAssumed: r.poAssumed, poChip: r.poChip, poLeftOut: r.poLeftOut,
  })).sort((a, b) => num(b.lostRupees) - num(a.lostRupees))
}

// Supply vs demand: one row per SKU with plain naming and reason text.
export function reasonText(kind, s) {
  if (kind === 'supply' || kind === 'both') {
    const days = s && s.oosDays90 != null ? Math.round(s.oosDays90) : null
    const base = days > 0 ? `Out of stock ${days} of ${s?.knownDays90 > 0 ? Math.round(s.knownDays90) : 90} days` : (num(s?.stock) <= 0 ? 'Out of stock now' : 'Stock is low')
    return kind === 'both' ? `${base}; also slow` : base
  }
  return 'In stock but slow'
}
export function supplyDemandRows(list, kind, plan, skuIdx) {
  return list.map(r => {
    const pr = plan?.bySku?.[r.sku] || r, s = skuIdx?.get(r.sku)
    const oos = s && s.oosDays90 != null ? s.oosDays90 : (s && s.inStockDays90 != null && s.stockKnownDays90 == null ? Math.max(0, 90 - s.inStockDays90) : null)
    return { ...r, label: skuLabel({ sku: r.sku, subCategory: pr.subCategory }), oosDays90: oos, knownDays90: s?.stockKnownDays90, reason: reasonText(kind, { oosDays90: oos, knownDays90: s?.stockKnownDays90, stock: r.stock }), lost: kind === 'demand' ? r.gapRs : r.salesAtRisk30 }
  })
}
// Pure helpers for the Order planner table.
export function effQty(r, edits) { return edits?.[r.sku]?.qty != null ? edits[r.sku].qty : r.orderQty }
// r30 (O2): ONE "Order by" for a product on Planner AND Critical: the earliest order-by date among the variants that have an order; none ordering -> null (shown as a dash).
export function productOrderBy(rows, edits) {
  const ord = (rows || []).filter(r => effQty(r, edits) > 0 && r.orderBy)
  return { date: ord.map(r => r.orderBy).sort()[0] || null, overdue: ord.some(r => r.overdue) }
}
// r29: per-row edits for the laptop planning chip. Custom rates are already counted from the rate choice (they live in choice.custom AND in
// controls.overrides as method 'custom'), and a reset custom rate leaves an empty {} behind: count only overrides with a real non-custom value.
const CUSTOM_KEYS = new Set(['customRate', 'customTotal'])
export function countRateEdits(controls) {
  const real = o => !!o && Object.entries(o).some(([k, v]) => v != null && !CUSTOM_KEYS.has(k) && !(k === 'method' && v === 'custom'))
  return Object.values(controls?.overrides || {}).filter(real).length + Object.values(controls?.productOverrides || {}).filter(real).length
}
// r29: typed order qty -> whole units. '' = clear the edit (null); '1,200' / '1 200' = 1200; anything else (letters, negative) = undefined (keep the current value).
export function parseQtyInput(v) {
  const t = String(v ?? '').replace(/[,\s_]/g, '')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined
}
export function effCost(r, edits) { const q = effQty(r, edits); return r.unitCost != null ? q * r.unitCost : (q === 0 ? 0 : null) }

// Builds the flat row list (product / variant / warehouse) the table renders.
export function flatItems(prods, expanded, skuIdx) {
  const out = []
  for (const p of prods) {
    out.push({ t: 'p', p, k: `p:${p.key}` })
    if (!expanded.has(p.key)) continue
    for (const r of p.rows) {
      out.push({ t: 'v', p, r, k: `v:${r.sku}` })
      if (expanded.has(r.sku)) {
        const wh = skuIdx.get(r.sku)?.stockByWh || {}
        for (const [w, q] of Object.entries(wh)) out.push({ t: 'w', p, r, w, q, k: `w:${r.sku}:${w}` })
      }
    }
  }
  return out
}


// Cover for a group of rows (product line): never negative; backlog days shown separately when open orders exceed stock.
export function groupCover(rows) {
  const avail = rows.reduce((a, r) => a + (r.available || 0), 0), rt = rows.reduce((a, r) => a + (r.rate || 0), 0)
  const backlog = Math.max(0, ...rows.map(r => r.backlogDays || 0))
  // r9: one run-out calculation everywhere (product.js productRunOut) — same as the product page, status line and Critical tab.
  const ro = rows.length && rows.every(r => r.stock !== undefined) ? productRunOut(rows) : null
  const cover = ro ? ro.coverDays : rows.length === 1 && rows[0].coverDays !== undefined ? rows[0].coverDays : (rt > 0 ? Math.max(0, avail / rt) : null)
  return { cover, backlog }
}

// Sort items for the planner. key: gapLoss (default) | gapDays | qty | cost | name | status
export function sortProducts(prods, key = 'gapLoss', dir = -1, edits = {}) {
  const so = s => { const i = STATUS_ORDER.indexOf(s); return i < 0 ? 99 : i }
  const val = {
    gapLoss: p => p.gapLoss || 0, gapDays: p => p.gapDays || 0,
    qty: p => p.rows.reduce((a, r) => a + effQty(r, edits), 0), cost: p => p.rows.reduce((a, r) => a + (effCost(r, edits) || 0), 0),
    name: p => p.name || '', status: p => so(p.status),
  }[key] || (p => p.gapLoss || 0)
  const tie = (a, b) => so(a.status) - so(b.status) || (b.salesAtRisk30 || 0) - (a.salesAtRisk30 || 0) || (b.normalDemand || 0) - (a.normalDemand || 0)
  return [...prods].sort((a, b) => {
    const x = val(a), y = val(b)
    const c = typeof x === 'string' ? x.localeCompare(y) * dir : (x - y) * dir
    return c || tie(a, b)
  })
}

export const CAL_TITLE = 'Latest safe date to place each PO (run-out date − lead time − safety days), by week'
export const CAL_INFO = 'For each item with something to order, this is the last day you can place the PO and still get stock before it runs out: run-out date minus lead time minus safety days. Items are grouped by the week of that date. Overdue = that date has already passed. Colour shows where it comes from: Import, Domestic or In-house. Click a bar to see the items.'

// Table search helper: keeps the items whose fields (SKU code, product / sub-category, category, variant SKUs) match every typed word.
export const searchFilter = (list, q, fields) => (searchActive(q) ? list.filter(x => matchSearch(q, ...fields(x))) : list)
// Fields to match for a product row: product name, category, and every variant's SKU code / sub-category.
export const productFields = p => [p.name, p.category, p.rows.map(r => r.sku), p.rows.map(r => r.subCategory), p.rows.map(r => r.category)]
// Fields for a SKU-level row; the plan row (if known) supplies sub-category and category.
export const skuFields = (r, plan) => { const pr = plan?.bySku?.[r.sku] || r; return [r.sku, r.label, pr.subCategory || r.subCategory, pr.category || r.category, r.name] }
