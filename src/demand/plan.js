// Order maths (DEMAND_PLAN §5). Pure and memoised per (sku object, effective controls). Every input is editable via controls.
import { RULES, STATUS_ORDER } from './rules.js'
import { resolveSkuRate, skuShare } from './rateChoice.js'

// ── dates (UTC, 'YYYY-MM-DD') ──
export const toDateStr = d => (typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10))
export const addDays = (s, n) => new Date(Date.parse(toDateStr(s)) + Math.round(n) * 864e5).toISOString().slice(0, 10)
export const daysBetween = (a, b) => Math.round((Date.parse(toDateStr(b)) - Date.parse(toDateStr(a))) / 864e5)

// ── controls ──
export function defaultControls() {
  return {
    method: 'forecast', customRate: null, mult: 1, bw: 30, xs: false,   // r30: mult = the global "× Forecast" multiplier (method 'custom'); customRate stays for per-SKU typed rates
    doiRule: 'auto', fixedDoi: 60,
    safetyRule: 'statistical', fixedSafetyDays: 14,
    review: { ...RULES.reviewDays }, floorDays: { ...RULES.floorDays }, defaultLt: { ...RULES.defaultLeadTime }, z: { ...RULES.z },
    ltExtraDays: 0,
    overrides: {}, productOverrides: {},
  }
}
const clean = patch => Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
export const withGlobal = (c, patch) => ({ ...c, ...patch })
export const withSkuOverride = (c, sku, patch) => {
  const next = { ...(c.overrides?.[sku] || {}), ...patch }
  for (const k of Object.keys(next)) if (next[k] === null && k !== 'customRate') delete next[k]
  return { ...c, overrides: { ...(c.overrides || {}), [sku]: next } }
}
export const clearSkuOverride = (c, sku) => { const o = { ...(c.overrides || {}) }; delete o[sku]; return { ...c, overrides: o } }
export const withProductOverride = (c, key, patch) => ({ ...c, productOverrides: { ...(c.productOverrides || {}), [key]: { ...(c.productOverrides?.[key] || {}), ...clean(patch) } } })
export const effectiveControls = (c, sku) => ({ ...c, ...(c.productOverrides?.[sku.product] || {}), ...(c.overrides?.[sku.sku] || {}) })

const globalHashCache = new WeakMap()
function globalHash(c) {
  let h = globalHashCache.get(c)
  if (!h) { const g = { ...c }; delete g.overrides; delete g.productOverrides; delete g.marketing; h = JSON.stringify(g); globalHashCache.set(c, h) }
  return h
}
export const controlsHash = c => `${globalHash(c)}|${JSON.stringify(c.productOverrides || {})}|${JSON.stringify(c.overrides || {})}|${JSON.stringify(c.marketing || {})}`

// ── marketing push (Marketing plan tab) ──
// controls.marketing = { month: 'YYYY-MM' (or { key }), entries: { [sku]: { push, adSpend, uplift } } }. Handled like `overrides`: not in the global hash,
// but the SKU's own entry (and month) is part of its memo key, so planAll(..., { prev, changed }) still works (put the SKU in `changed`).
// A SKU with entries[sku].push === true and no buyer override of method/customRate is planned at
//    rate = (rate under the chosen method, normally the forecast rate) x (season index of the plan month / season index of today's month) x uplift
// uplift = entry.uplift (marketing's expected) || sku.push.x || summary.pushBySubCategory[sub-category].x || 1.5 (default, estimated).
export const DEFAULT_PUSH_X = 1.5
export const PUSH_EST_CAP = 2.5       // an estimated (sub-category) uplift is never above this; a SKU's own measured uplift keeps its value (up to 5x)
export const monthKeyOf = m => (m && typeof m === 'object' ? m.key : m) || null
export const seasonAtMonth = (summary, category, monthIdx1to12) => {
  const v = summary?.seasonality?.[category]?.[monthIdx1to12 - 1]
  return Number.isFinite(v) && v > 0 ? v : 1
}
const pooledEntry = (summary, sku) => {
  const m = summary?.pushBySubCategory
  const e = m?.[`${sku.category}::${sku.subCategory}`] ?? m?.[sku.subCategory] ?? m?.[sku.product]
  return e && typeof e === 'object' ? e : null
}
const subPush = (summary, sku) => {
  const m = summary?.pushBySubCategory
  const e = m?.[`${sku.category}::${sku.subCategory}`] ?? m?.[sku.subCategory] ?? m?.[sku.product]
  const x = typeof e === 'number' ? e : e?.x
  return Number.isFinite(x) && x > 0 ? x : null
}
// r9 (item 7): a MEASURED past push (sku.lastPush.x: the sales of the SKU's last ad push window vs the 28 in-stock days before it) beats every estimate.
// A measured lift at or below NO_LIFT_X (1.1x) means "last push didn't lift sales": no push is suggested and no extra revenue is counted.
export const NO_LIFT_X = 1.1
// r10: a push still running (ended < 30 days before asOf: lastPush.running) is not measured yet; the previous measured push (lastPush.prev) is used if there is one, else null (estimate).
export const pushRunning = sku => sku?.lastPush?.running === true
export const lastPushX = sku => { const lp = sku?.lastPush; const x = lp ? Number(lp.running ? lp.prev?.x : lp.x) : NaN; return Number.isFinite(x) && x > 0 ? x : null }
export const lastPushNoLift = sku => { const x = lastPushX(sku); return x != null && x <= NO_LIFT_X }
// -> { x, from: 'entry'|'lastpush'|'sku'|'subcategory'|'default' }
export function resolveUplift(sku, summary, entryUplift = null) {
  const o = num(entryUplift)
  if (o != null && o > 0) return { x: o, from: 'entry' }
  const lp = lastPushX(sku)
  if (lp != null) return { x: lp, from: 'lastpush' }
  const p = sku?.push
  const pool = pooledEntry(summary, sku)
  const own = p && p.from === 'sku' && !(pool && p.daysOn === pool.daysOn && p.daysOff === pool.daysOff)
  if (p && Number.isFinite(p.x) && p.x > 0 && p.from !== 'default') return !own ? { x: Math.min(p.x, PUSH_EST_CAP), from: 'subcategory' } : { x: p.x, from: 'sku' }
  const s = subPush(summary, sku)
  if (s != null) return { x: Math.min(s, PUSH_EST_CAP), from: 'subcategory' }
  return { x: DEFAULT_PUSH_X, from: 'default' }
}
// A push never lowers sales: the uplift USED (projection and planning rate) is at least 1. A measured x below 1 means ads showed no response.
export const usedUplift = x => Math.max(1, x)
const buyerOverridden = (controls, sku) => {
  const o = { ...(controls.productOverrides?.[sku.product] || {}), ...(controls.overrides?.[sku.sku] || {}) }
  return (o.method != null && o.method !== '') || o.customRate != null
}
// What marketing does to one SKU's planning rate: null when not pushed.
function marketingFor(sku, controls, today, summary) {
  const mk = controls.marketing, entry = mk?.entries?.[sku.sku]
  if (!entry || entry.push !== true || sku.notForSale) return null
  const key = monthKeyOf(mk.month)
  const mm = /^(\d{4})-(\d{2})$/.exec(key || '')
  if (!mm) return null
  const u = resolveUplift(sku, summary, entry.uplift)
  u.x = usedUplift(u.x)
  const season = seasonAtMonth(summary, sku.category, +mm[2]) / seasonAtMonth(summary, sku.category, +today.slice(5, 7))
  return { x: u.x, from: u.from, season, overridden: buyerOverridden(controls, sku), key: `${key}:${u.x}:${season.toFixed(4)}` }
}

const srcKey = s => (s === 'Import' || s === 'In-house' ? s : 'Domestic')
const finite = x => Number.isFinite(x)
const num = x => (x === null || x === undefined || x === '' ? null : Number.isFinite(Number(x)) ? Number(x) : null)

// halfZ (r17): the planning rate is already a Best (peak) rate, so the statistical part uses half the service-level z (the floor days stay).
export const BEST_Z_FACTOR = 0.5
export function safetyStock({ rate, sigma, lt, abc, source, rule = 'statistical', fixedDays = 14, zTable = RULES.z, floorTable = RULES.floorDays, overrideDays = null, halfZ = false }) {
  if (overrideDays != null) return { units: overrideDays * rate, days: overrideDays, floorApplied: false }
  if (rule === 'fixed') return { units: fixedDays * rate, days: fixedDays, floorApplied: false }
  const stat = (zTable[abc] ?? zTable.C) * (halfZ ? BEST_Z_FACTOR : 1) * (sigma || 0) * Math.sqrt(Math.max(0, lt))
  const floor = (floorTable[srcKey(source)] ?? 7) * rate
  const units = Math.max(stat, floor)
  return { units, days: rate > 0 ? units / rate : 0, floorApplied: floor >= stat, halfZ: !!halfZ }
}

// ONE run-out calculation (r9, 31 Dec 2026), used for the run-out date, the Cover figure, the stock-out gap and the status line, per SKU and pooled per product:
//   runOutDays = max(0, stock + putaway - backlog) / planning rate      (Infinity when the rate is 0)
// stock + putaway = what can be shipped soon; backlog = orders already taken that will ship first. Open POs are NOT in it (they are inbound: the gap logic adds them).
// Product level = sum of the variants' max(0, stock + putaway - backlog) / sum of their planning rates (one variant's shortage is not paid for by another's stock).
export const runOutDays = (stock, putaway, backlog, rate) => (rate > 0 ? Math.max(0, (stock || 0) + (putaway || 0) - (backlog || 0)) / rate : Infinity)

// r30 (item 4): ONE gap definition, used by Planner, Critical, the expedite note, the drawer and the phone:
//   gap = days out of stock until the NEXT stock arrives = max(0, min(first open-PO ETA, a new order placed today arrives after lt days) - days of stock).
// etaDays = days from today to the first valid open-PO ETA (null: no PO; a PO without a date is taken to land at lt, the documented fallback); a past ETA counts as today.
export function gapToNextStock({ runOutDays: d0, etaDays = null, lt = 0 }) {
  if (!Number.isFinite(d0)) return 0
  const next = Math.min(etaDays == null ? Infinity : Math.max(0, etaDays), Math.max(0, lt))
  return Math.max(0, next - d0)
}
// r30 (item 1): days without stock inside the next `horizon` days when an open PO counts only from its ETA (lines: [{ etaDays, qty }]), not from now.
// Walks the timeline: stock lasts d0 days; each PO line lands on its day (a past ETA = today) and adds qty / rate days of cover; every stretch with no cover is out of stock.
export function outDaysWithin(horizon, { runOutDays: d0, lines = [], rate }) {
  if (!(rate > 0) || !Number.isFinite(d0) || !(horizon > 0)) return 0
  let t = Math.max(0, d0), out = 0
  for (const l of [...lines].sort((a, b) => a.etaDays - b.etaDays)) {
    const e = Math.max(0, l.etaDays)
    if (e > t) { out += Math.max(0, Math.min(e, horizon) - Math.min(t, horizon)); t = e }
    t += Math.max(0, l.qty) / rate
  }
  return out + Math.max(0, horizon - Math.min(t, horizon))
}
// open PO arrivals for the timeline: the counted lines with their own ETAs; when the lines do not add up to the open PO, or there are none, the whole open PO lands on the first ETA.
export function poArrivals(sku, today, lt) {
  const openPo = sku.openPo || 0
  if (!(openPo > 0)) return []
  const ls = (sku.openPoLines || []).filter(l => l.counted !== false && +l.pending > 0)
  const tot = ls.reduce((a, l) => a + +l.pending, 0)
  if (ls.length && Math.abs(tot - openPo) <= Math.max(1, openPo * 0.01)) return ls.map(l => ({ etaDays: l.eta ? daysBetween(today, l.eta) : Math.round(lt), qty: +l.pending }))
  return [{ etaDays: sku.openPoEta ? daysBetween(today, sku.openPoEta) : Math.round(lt), qty: openPo }]
}
// r30 (item 9): counted open PO lines whose ETA is already past (still pending).
export function poEtaPassedInfo(sku, today) {
  const ls = (sku.openPoLines || []).filter(l => l.counted !== false && +l.pending > 0 && l.eta && String(l.eta).slice(0, 10) < today)
  if (!ls.length) return { n: 0, units: 0, oldest: null, latest: null }
  const etas = ls.map(l => String(l.eta).slice(0, 10)).sort()
  return { n: ls.length, units: ls.reduce((a, l) => a + +l.pending, 0), oldest: etas[0], latest: etas[etas.length - 1] }
}
// r30 (item 2): a Best plan whose window started more than 90 days ago, or whose rate is above 2x Forecast, is from an old / ad-driven peak. Warning only, never a cap.
export const BEST_OLD_DAYS = 90, BEST_HIGH_X = 2
export function bestWarningOf(sku, rr, today) {
  if (!rr || rr.type !== 'best') return null
  const w = rr.window, fcR = sku?.rates?.forecast
  const ageDays = w?.start ? daysBetween(w.start, today) : null
  const ratio = fcR > 0 ? rr.rate / fcR : null
  const old = ageDays != null && ageDays > BEST_OLD_DAYS, high = ratio != null && ratio > BEST_HIGH_X
  if (!old && !high) return null
  const bw = w ? sku?.best?.[`w${w.size}`] : null
  const adSpend = bw && bw.start === w.start && bw.end === w.end && Number.isFinite(Number(bw.adSpend)) ? Number(bw.adSpend) : null
  return { start: w?.start ?? null, end: w?.end ?? null, ageDays, ratio, old, high, adSpend, rate: rr.rate, forecast: fcR ?? null }
}

// r13: which open PO to expedite. Counted lines only (suspect lines are not in the open PO), earliest ETA first, then the largest pending.
export function expeditePo(sku) {
  const ls = (sku.openPoLines || []).filter(l => l.counted !== false && +l.pending > 0 && l.po)
  if (!ls.length) return null
  const best = [...ls].sort((x, y) => (x.eta ? 0 : 1) - (y.eta ? 0 : 1) || String(x.eta || '').localeCompare(String(y.eta || '')) || (+y.pending) - (+x.pending))[0]
  return { po: best.po, eta: best.eta || null, pending: +best.pending }
}

export function statusOf(c, rules = RULES) {
  if (c.notForSale) return 'Not for sale'
  if (c.rate <= 0) return c.stock + c.putaway > 0 ? 'Overstock' : 'OK'
  if (c.inboundGapDays > 0) return 'Critical'   // r12: stock runs out BEFORE the inbound PO arrives
  if ((c.abc === 'A' || c.abc === 'B') && c.availableDays < c.lt) return 'Critical'
  const gap = c.gapDays ?? (Number.isFinite(c.availableDays) ? Math.max(0, c.lt - c.availableDays) : 0)
  if (c.orderQty > 0 && gap > 0) return 'Overdue'
  if (c.orderQty > 0 && c.daysToOrderBy <= (rules.orderNowDays ?? 7)) return 'Order now'
  if (c.orderQty > 0 && c.daysToOrderBy <= rules.orderSoonDays) return 'Order soon'
  const limit = c.source === 'Import' ? rules.overstockDays.Import : rules.overstockDays.other
  if (c.coverDays > limit) return 'Overstock'
  if (c.lifecycle === 'Fallen star' || c.coverDays < rules.watchCoverLtMult * c.lt) return 'Watch'
  return 'OK'
}

// r24 chip rule (r23 trim, 30-day test dropped). A SKU with a live PO line that was left out (poLeftOut) gets the red chip only when that line could
//  change a decision: (a) the SKU has an order at the active plan (orderQty > 0), or (b) it is Critical / Watch (the same SKU-level buckets as the
//  Critical & watch tab: Critical, Overdue, Order now, Order soon, Watch). Every other left-out line stays in the buyer export and as a note on the product page.
//  poLeftOutPieces / poLeftOutDays (left-out pieces = larger of cartons x pack and typed pieces; days against max(Normal, Forecast)) are kept as information only.
export const CHIP_STATUSES = ['Critical', 'Overdue', 'Order now', 'Order soon', 'Watch']
export function leftOutInfo(sku) {
  const lines = (sku.poAssumedLines || []).filter(l => l && !l.counted)
  const n = lines.length || (sku.poLeftOut || sku.poAssumed ? 1 : 0)
  const pieces = lines.reduce((a, l) => a + Math.max((num(l.cartons) ?? 0) * (num(l.pack) ?? 0), num(l.typed) ?? 0), 0)
  const dem = Math.max(num(sku.rates?.normal) ?? 0, num(sku.rates?.forecast) ?? 0)
  return { poLeftOut: !!(sku.poLeftOut ?? sku.poAssumed), poLeftOutN: n, poLeftOutPieces: pieces, poLeftOutDays: dem > 0 ? pieces / dem : pieces > 0 ? Infinity : 0 }
}
export function chipDecision(r) {
  return r.orderQty > 0 || CHIP_STATUSES.includes(r.status)
}

const memo = new WeakMap()
export function planSku(sku, controls, today, summary = null) {
  const t = toDateStr(today)
  const mk = marketingFor(sku, controls, t, summary)
  const key = `${t}|${globalHash(controls)}|${JSON.stringify(controls.productOverrides?.[sku.product])}|${JSON.stringify(controls.overrides?.[sku.sku])}${mk ? `|mk${mk.overridden ? 'o' : ''}${mk.key}` : ''}`
  let m = memo.get(sku)
  if (!m) { m = new Map(); memo.set(sku, m) }
  const hit = m.get(key)
  if (hit) return hit
  const row = compute(sku, controls, t, mk, summary)
  if (m.size > 20) m.clear()
  m.set(key, row)
  return row
}

function compute(sku, controls, today, mk = null, summary = null) {
  const e = effectiveControls(controls, sku)
  const flags = []
  const srcMissing = !sku.source
  const source = sku.source || 'Domestic'
  if (srcMissing) flags.push('Source unknown: Domestic defaults used')
  const sk = srcKey(source)

  let lt = num(e.lt) ?? num(sku.lt)
  const ltFlagged = num(e.lt) == null && (num(sku.lt) == null || sku.ltFrom === 'default')
  if (lt == null) lt = (controls.defaultLt?.[sk] ?? RULES.defaultLeadTime[sk])
  if (ltFlagged) flags.push('Lead time from source default')
  lt += num(controls.ltExtraDays) || 0
  const review = num(typeof e.review === 'object' ? null : e.review) ?? (controls.review?.[sk] ?? RULES.reviewDays[sk])

  const method = e.method || 'forecast'
  const pushApplied = !!mk && !mk.overridden
  // r15: ONE resolver (rateChoice.js). SKU custom > product custom total (spread by share) > legacy global custom rate.
  const rr = resolveSkuRate(sku, { method: controls.method, window: controls.bw, excludeSale: controls.xs }, { summary, share: e.customTotal != null ? skuShare(summary, sku) : 1, mult: num(controls.mult) ?? 1 },
    { method, window: controls.bw, excludeSale: controls.xs, customRate: controls.overrides?.[sku.sku]?.customRate ?? (e.customTotal == null ? controls.productOverrides?.[sku.product]?.customRate ?? null : null), customTotal: e.customTotal })
  const rate = rr.rate * (pushApplied ? mk.season * mk.x : 1)
  const abc = sku.abc || 'C'
  const ss = safetyStock({ rate, sigma: sku.sigma, lt, abc, source, rule: e.safetyRule, fixedDays: num(e.fixedSafetyDays) ?? 14, zTable: controls.z, floorTable: controls.floorDays, overrideDays: num(e.safetyDays), halfZ: rr.type === 'best' })
  const targetOverride = num(e.targetDoi) ?? (e.doiRule === 'fixed' ? num(e.fixedDoi) : null)
  const targetDoi = targetOverride ?? lt + review + ss.days

  const stock = sku.stock || 0, putaway = sku.putaway || 0, openPo = sku.openPo || 0, backlog = sku.backlog || 0
  const poSuspect = !!sku.openPoSuspect
  if (poSuspect) flags.push('po-suspect')
  const available = stock + putaway + openPo - backlog
  const orderQtyRaw = Math.max(0, rate * targetDoi - available)
  const carton = num(e.carton) ?? num(sku.carton)
  if (orderQtyRaw > 0 && !carton) flags.push('Carton size unknown')
  const orderQty = orderQtyRaw > 0 ? (carton > 1 ? Math.ceil(orderQtyRaw / carton - 1e-9) * carton : Math.ceil(orderQtyRaw - 1e-9)) : 0
  const unitCost = sku.unitCost ?? null
  if (orderQty > 0 && sku.unitCost === null) flags.push('Unit cost missing')   // the payload no longer carries unit cost (undefined): no flag
  const orderCost = unitCost != null ? orderQty * unitCost : null

  const availableDays = rate > 0 ? Math.max(0, available / rate) : Infinity
  const stockoutDays = runOutDays(stock, putaway, backlog, rate)   // one run-out calculation: run-out date, Cover and gap all use it
  const coverDays = rate > 0 ? stockoutDays : stock + putaway > 0 ? Infinity : 0
  const backlogDays = rate > 0 && backlog > stock ? backlog / rate : 0
  const daysToOrderBy = finite(availableDays) ? Math.floor(availableDays - lt - ss.days) : Infinity
  const fc = rate   // r15: lost sales / gap loss follow the page-wide rate choice (= Forecast at the default)
  const asp = sku.asp ?? sku.priceNow ?? 0
  // Stock-out gap if a new order is placed TODAY (arrives today + lt). With a valid open PO that has an ETA, the stock may also run dry before
  // the first inbound (earlier of ETA and today + lt).
  const d0 = stockoutDays
  const etaDays = openPo > 0 && sku.openPoEta ? daysBetween(today, sku.openPoEta) : null
  const gapBefore = etaDays != null && finite(d0) ? Math.max(0, Math.min(Math.max(0, etaDays), lt) - d0) : 0
  const gap = rate > 0 ? gapToNextStock({ runOutDays: d0, etaDays: openPo > 0 ? (sku.openPoEta ? etaDays : Math.round(lt)) : null, lt }) : 0   // r30: one definition (see gapToNextStock)
  // r30: 30-day exposure: open PO counts only from its ETA (not from now); horizon = the days before a new order could land, at most 30
  const gap30 = rate > 0 ? outDaysWithin(Math.min(lt, RULES.salesAtRiskHorizonDays), { runOutDays: d0, lines: poArrivals(sku, today, lt), rate }) : 0
  const etaPassed = poEtaPassedInfo(sku, today)
  const bestWarn = bestWarningOf(sku, rr, today)
  if (openPo > 0 && !sku.openPoEta) flags.push('Open PO counted without arrival date')
  // r12: stock runs out before the inbound arrives -> Critical, with the gap in days (inbound ETA - run-out date). Needs a planning rate and a valid open PO.
  // No ETA on the PO: assume it arrives at today + the SKU's lead time (documented fallback), so the SKU is not hidden from Critical.
  const inboundEtaDays = openPo > 0 && rate > 0 ? (sku.openPoEta ? Math.max(0, daysBetween(today, sku.openPoEta)) : Math.round(lt)) : null
  const inboundGapDays = inboundEtaDays != null && finite(stockoutDays) ? Math.max(0, inboundEtaDays - Math.floor(stockoutDays)) : 0
  // r13: units this SKU is short before its inbound lands = rate x days until the ETA - sellable stock (only when it runs out first)
  const shortUntilInbound = inboundGapDays > 0 ? Math.max(0, rate * inboundEtaDays - Math.max(0, stock + putaway - backlog)) : 0
  if ((sku.soldWhileOos90 || 0) > 0) flags.push('Includes inferred pre-orders')
  // r13/r15: Critical because the inbound arrives late: the action is to expedite the PO the rule used (and, if orderQty > 0, ALSO order now: arrives ~ today + lead time).
  // PO chosen = the counted open PO line with the earliest ETA (the one behind openPoEta); ties (or no ETA at all) -> the largest pending qty.
  const expedite = inboundGapDays > 0 ? (expeditePo(sku) || { po: null, eta: null, pending: 0 }) : null   // r15: also when the SKU gets an order (both actions are shown)

  const row = {
    sku: sku.sku, product: sku.product, name: sku.name, category: sku.category, subCategory: sku.subCategory, source, vendor: sku.vendor ?? null,
    size: sku.size ?? null, colour: sku.colour ?? null,
    abc, xyz: sku.xyz, lifecycle: sku.lifecycle, why: sku.why ?? null, notForSale: !!sku.notForSale,
    method, rate, baseRate: rr.rate, rateType: rr.type, rateWindow: rr.window, rateCustom: rr.custom, rateEst: rr.estFromProduct, lt, ltFlagged, review, safetyUnits: ss.units, safetyHalfZ: !!ss.halfZ && e.safetyRule !== 'fixed' && num(e.safetyDays) == null, safetyDays: ss.days, safetyFloorApplied: ss.floorApplied, targetDoi, targetOverridden: targetOverride != null,
    stock, putaway, openPo, backlog, available, availableDays: finite(availableDays) ? availableDays : null, coverDays: finite(coverDays) ? coverDays : null,
    orderQtyRaw, orderQty, carton: carton ?? null, orderCost,
    daysToStockout: finite(stockoutDays) ? stockoutDays : null,
    runsOutDate: finite(stockoutDays) ? addDays(today, Math.floor(stockoutDays)) : null,
    daysToOrderBy: finite(daysToOrderBy) ? daysToOrderBy : null,
    orderBy: finite(daysToOrderBy) ? addDays(today, daysToOrderBy) : null,
    overdue: gap > 0 && orderQty > 0,
    gapDays: gap, salesAtRisk: fc * gap * asp, salesAtRisk30: fc * gap30 * asp,
    unitCost, asp, forecastRate: fc,
    gapLoss: fc * gap * asp, lostInGapUnits: fc * gap, backlogDays, poSuspect, openPoSuspectQty: num(sku.openPoSuspectQty) ?? 0, poAssumed: !!sku.poAssumed, poConverted: num(sku.poConverted) ?? 0, ...leftOutInfo(sku),
    shortUntilInbound, expedite, orderArrives: addDays(today, Math.round(lt)), blockedStock: num(sku.blockedStock) ?? 0,
    inboundGapDays, inboundEtaAssumed: inboundEtaDays != null && !sku.openPoEta, inboundEtaUsed: inboundEtaDays != null ? addDays(today, inboundEtaDays) : null,
    poEtaPassedN: etaPassed.n, poEtaPassedUnits: etaPassed.units, poEtaPassedOldest: etaPassed.oldest, bestWarning: bestWarn,
    gapBeforeInbound: gapBefore, inboundEta: openPo > 0 ? sku.openPoEta ?? null : null, gapBeforeLoss: fc * gapBefore * asp,
    costKnown: unitCost != null, costEstimate: sku.costEstimate === true, costNote: sku.costNote ?? null, sizeKnown: sku.sizeKnown ?? null,
    marketingPush: !!mk, marketingApplied: pushApplied, marketingX: mk ? mk.x : null, marketingFrom: mk ? mk.from : null, marketingOverridden: !!mk && mk.overridden,
    flags,
  }
  row.status = statusOf({
    notForSale: row.notForSale, rate, stock, putaway, abc, availableDays, lt, gapDays: gap, inboundGapDays, orderQty, daysToOrderBy, source, coverDays, lifecycle: row.lifecycle,
  })
  // r23: the red "PO line left out" chip only when the left-out line could change a decision (see chipDecision)
  row.poChip = row.poLeftOut && chipDecision(row)
  return row
}

// ── order qty breakdown (for the "how is this number made" popover) ──
// Mirrors compute(): raw = max(0, rate x targetDoi - (stock + putaway + validOpenPo - backlog)); qty = raw rounded UP to whole cartons.
// targetDoi = lead time + review days + safety days, so rate x targetDoi = rate x (lt + review) + safety units (unless the target is overridden:
// then it is rate x target days with no separate safety line). A suspect open PO is never counted, so it shows as an ignored line.
// Signed lines: +value adds to the order, -value reduces it. raw === sum of the signed lines whenever raw > 0.
export function orderBreakdown(row) {
  if (!row) return null
  const rate = row.rate || 0, overridden = !!row.targetOverridden
  const rateTimesDays = rate * (row.targetDoi || 0)
  const base = overridden ? rateTimesDays : rate * ((row.lt || 0) + (row.review || 0))
  const safetyUnits = overridden ? 0 : row.safetyUnits || 0
  const suspect = row.openPoSuspectQty || 0
  const lines = [
    { key: 'demand', label: overridden ? `Rate x ${Math.round(row.targetDoi)} target days` : `Rate x ${Math.round((row.lt || 0) + (row.review || 0))} days (lead time + review)`, value: base, sign: '+' },
    ...(overridden ? [] : [{ key: 'safety', label: row.safetyHalfZ ? 'Safety stock (half z, planning at Best)' : 'Safety stock', value: safetyUnits, sign: '+', halfZ: !!row.safetyHalfZ }]),
    { key: 'backlog', label: 'Backlog (orders waiting)', value: row.backlog || 0, sign: '+' },
    { key: 'stock', label: 'Stock on hand', value: row.stock || 0, sign: '-' },
    { key: 'putaway', label: 'In putaway', value: row.putaway || 0, sign: '-' },
    { key: 'inbound', label: 'Inbound (valid open PO)', value: row.openPo || 0, sign: '-' },
    { key: 'suspect', label: 'Suspect PO (not counted)', value: 0, sign: '-', ignoredQty: suspect },
  ]
  const unclamped = lines.reduce((a, l) => a + (l.sign === '+' ? l.value : -l.value), 0)
  return {
    rate, targetDoi: row.targetDoi, targetOverridden: overridden, days: { lt: row.lt, review: row.review, safety: row.safetyDays },
    rateTimesDays, safetyUnits, backlog: row.backlog || 0, stock: row.stock || 0, putaway: row.putaway || 0, inbound: row.openPo || 0, suspectPo: suspect,
    raw: row.orderQtyRaw, rawUnclamped: unclamped, carton: row.carton ?? null, qty: row.orderQty, lines,
  }
}

// ── display helpers ──
// Days of cover for display: above a year it reads "1 yr+" (the real number stays in CSV exports only).
export const COVER_CAP_DAYS = 365
export const coverDaysText = n => (n == null || !Number.isFinite(Number(n)) ? '–' : Number(n) > COVER_CAP_DAYS ? '1 yr+' : `${Math.round(Math.max(0, Number(n)))} d`)
export const coverText = r => (r?.coverDays == null ? ((r?.stock || 0) + (r?.putaway || 0) > 0 ? '∞' : '–') : !Number.isFinite(r.coverDays) ? '1 yr+' : coverDaysText(r.coverDays))
export const backlogText = r => (r?.backlogDays > 0 ? `backlog ${Math.round(r.backlogDays)} d` : '')
export const costLabel = r => (r?.unitCost == null ? 'no cost' : r.costEstimate ? 'estimate' : '')
export const daysText = n => (n == null || !Number.isFinite(n) ? '–' : n > 365 ? '1 yr+' : `${Math.round(n)} days`)
// Default sort for Order planner and Critical: ₹ lost in the gap, then status priority, then 30-day sales at risk.
export function sortByGapLoss(rows) {
  const so = s => { const i = STATUS_ORDER.indexOf(s); return i < 0 ? 99 : i }
  return [...rows].sort((a, b) => (b.gapLoss || 0) - (a.gapLoss || 0) || so(a.status) - so(b.status) || (b.salesAtRisk30 || 0) - (a.salesAtRisk30 || 0))
}

export function planAll(summary, controls, today, opts = {}) {
  const t = toDateStr(today)
  const skus = summary?.skus || []
  const { prev, changed } = opts
  const gh = globalHash(controls)
  const reuse = prev && changed && prev.globalHash === gh && prev.today === t && prev.rows.length === skus.length
  const rows = new Array(skus.length)
  const bySku = {}
  for (let i = 0; i < skus.length; i++) {
    const s = skus[i]
    rows[i] = reuse && !changed.has(s.sku) ? prev.rows[i] : planSku(s, controls, t, summary)
    bySku[s.sku] = rows[i]
  }
  return { rows, bySku, controlsHash: controlsHash(controls), globalHash: gh, today: t }
}
