// Marketing plan (Inventory > Demand planning, tab 8). Pure functions: projection for a month, push uplift, stock support, lists, CSV, summary.
// See src/demand/README.md "Marketing plan" for shapes. No React, no fetch.
import { RULES } from './rules.js'
import { marginBadge } from './access.js'
import { addDays, toDateStr, resolveUplift, usedUplift, seasonAtMonth, DEFAULT_PUSH_X, NO_LIFT_X, lastPushNoLift, lastPushX, pushRunning } from './plan.js'
export const NO_LIFT_TEXT = "Last push didn't lift sales"
export const PUSH_RUNNING_TEXT = 'Push running — not measured yet'
export { NO_LIFT_X }
import { skuLabel, fixText, screenProductName } from './format.js'

export const MIN_RESPONSE_X = 1.15            // a SKU "responds to ads" when its measured uplift is at least this
export const UPLIFT_MIN = 1, UPLIFT_MAX = 10  // allowed expected uplift in CSV / input

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = n => String(n).padStart(2, '0')
const daysIn = (y, m1) => new Date(Date.UTC(y, m1, 0)).getUTCDate()
const num = x => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x))

// month object from a 'YYYY-MM' key
export function monthFromKey(key) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(key || ''))
  if (!m || +m[2] < 1 || +m[2] > 12) return null
  const y = +m[1], mo = +m[2], days = daysIn(y, mo)
  return { key: `${y}-${pad(mo)}`, label: `${MONTHS[mo - 1]} ${y}`, days, start: `${y}-${pad(mo)}-01`, end: `${y}-${pad(mo)}-${pad(days)}`, monthIdx: mo }
}
// Next `n` months starting NEXT month (first element = default selection).
export function monthOptions(today, n = 6) {
  const t = toDateStr(today)
  let y = +t.slice(0, 4), mo = +t.slice(5, 7)
  const out = []
  for (let i = 0; i < n; i++) { mo += 1; if (mo > 12) { mo = 1; y += 1 } out.push(monthFromKey(`${y}-${pad(mo)}`)) }
  return out
}
const asMonth = m => (m && typeof m === 'object' && m.start ? m : monthFromKey(m && typeof m === 'object' ? m.key : m))

// Seasonality index of the calendar month of `monthKey` ('YYYY-MM' or month object) for a category; 1 when unknown.
export function seasonFor(summary, category, monthKey) {
  const m = asMonth(monthKey)
  return m ? seasonAtMonth(summary, category, +m.key.slice(5, 7)) : 1
}

// Base = forecast rate x days in month x that month's seasonality. Push = base x uplift.
// uplift = opts.uplift (marketing's own expectation) || sku.push.x || summary.pushBySubCategory || 1.5 default. `estimated` = anything but the SKU's own measurement.
// r15: the base rate is the page's planning rate (the user's choice: Forecast by default, Now / Normal / Best 7-15-30 / Custom, SKU and product custom rates included), without the push uplift.
export function baseRateOf(sku, planRow) {
  const ok = v => typeof v === 'number' && Number.isFinite(v) && v >= 0
  if (ok(planRow?.baseRate)) return planRow.baseRate                       // plan row: rate before the marketing uplift
  if (ok(planRow?.rate) && !planRow?.marketingApplied) return planRow.rate  // not pushed: the plan rate IS the chosen rate
  return sku?.rates?.forecast ?? planRow?.forecastRate ?? 0
}
export function projectSku(sku, planRow, month, { uplift = null, summary = null } = {}) {
  const mo = asMonth(month)
  const rate = baseRateOf(sku, planRow)
  const base = Math.max(0, rate) * mo.days * seasonFor(summary, sku.category, mo)
  const u = resolveUplift(sku, summary, uplift)
  const noLift = u.from === 'lastpush' && u.x <= NO_LIFT_X   // measured last push did not lift sales: with-push = base
  const x = noLift ? 1 : usedUplift(u.x)
  const noResponse = u.from !== 'default' && u.from !== 'entry' && u.x < 1
  const push = base * x
  const asp = sku?.asp ?? planRow?.asp ?? 0
  return { base, push, baseRev: base * asp, pushRev: push * asp, x, measuredX: u.x, xFrom: u.from, estimated: u.from !== 'sku' && u.from !== 'lastpush', estimatedUplift: u.from === 'subcategory' || u.from === 'default', noResponse, noLift }
}

// Can stock support the push? RULE (exact):
//   supply = stock + putaway - backlog (not below 0) + inbound
//   inbound = open PO qty (valid POs only: a suspect PO is never counted) that arrives on or before the month's last day by its ETA
//             (an ETA in the past counts as arriving; a PO with NO ETA is NOT counted).
//   Stock sold between today and the month start is not subtracted (kept simple and shown as "stock + inbound").
//   'no'     : not for sale, or backlog >= stock, or supply < base units (cannot even cover normal demand)
//   'yes'    : supply >= push units
//   'partly' : base units <= supply < push units; runsOut = month start + supply / (push units per day)
//   For 'no' runsOut = month start + supply / (base units per day) (null when base is 0).
// Optional 5th arg { baseUnits } (otherwise derived as pushUnits / sku.push.x).
export function supportStatus(planRow, sku, month, projectedPushUnits, today, { baseUnits = null } = {}) {
  const mo = asMonth(month)
  const push = Math.max(0, projectedPushUnits || 0)
  const base = baseUnits != null ? baseUnits : push / (sku?.push?.x > 0 ? sku.push.x : DEFAULT_PUSH_X)
  const stock = (planRow?.stock ?? sku?.stock ?? 0) + (planRow?.putaway ?? sku?.putaway ?? 0)
  const backlog = planRow?.backlog ?? sku?.backlog ?? 0
  const suspect = !!(planRow?.poSuspect ?? sku?.openPoSuspect)
  const poQty = planRow?.openPo ?? sku?.openPo ?? 0
  const eta = planRow?.inboundEta ?? sku?.openPoEta ?? null
  const inbound = !suspect && poQty > 0 && eta && toDateStr(eta) <= mo.end ? poQty : 0
  const stockPlusInbound = Math.max(0, stock - backlog) + inbound
  const notForSale = !!(planRow?.notForSale ?? sku?.notForSale)
  const daily = x => (x > 0 ? x / mo.days : 0)
  const runDate = rate => (rate > 0 ? addDays(mo.start, Math.floor(stockPlusInbound / rate)) : null)
  let status
  if (notForSale || (backlog >= stock && backlog > 0) || stockPlusInbound < base - 1e-9) status = 'no'
  else if (stockPlusInbound >= push - 1e-9) status = 'yes'
  else status = 'partly'
  const runsOut = status === 'yes' ? null : runDate(daily(status === 'partly' ? push : base))
  return { status, runsOut, stockPlusInbound, inbound }
}

const entryOf = (entries, sku) => (entries && entries[sku]) || null
export const MIN_BASE_UNITS = 10   // a SKU selling fewer units than this in the month is never suggested for its ad response
export const MIN_EXCESS_STOCK = 50 // excess-stock clearing needs at least this many units on hand
const stillSells = sku => (sku?.rates?.forecast ?? 0) > 0 || Object.values(sku?.channels90 || {}).reduce((a, v) => a + (Number(v) || 0), 0) > 0
const isExcess = (row, sku) => !!sku?.slowDead || row.status === 'Overstock' ||
  (row.coverDays != null && row.coverDays > (row.source === 'Import' ? RULES.overstockDays.Import : RULES.overstockDays.other))

// One row per SKU for the month. list: 'suggest' | 'dont' | 'other' (see README for the rules). Margin is only used inside the list rule when the payload carries it; it is never put on the row.
export function marketingRows(summary, planRows, { month, today, entries = {} } = {}) {
  const mo = asMonth(month)
  const bySku = new Map((summary?.skus || []).map(s => [s.sku, s]))
  const out = []
  for (const r of planRows || []) {
    const sku = bySku.get(r.sku)
    if (!sku) continue
    const entry = entryOf(entries, r.sku)
    const p = projectSku(sku, r, mo, { uplift: entry?.uplift ?? null, summary })
    const sup = supportStatus(r, sku, mo, p.push, today, { baseUnits: p.base })
    const asp = sku.asp ?? r.asp ?? 0
    const marginBelowFloor = marginBadge(sku, sku.priceNow ?? sku.asp) === 'Below floor'   // server badge ladder: same for every user, no cost reaches the browser
    // measured response: the SKU's (or its sub-category's) own data, not the 1.5x default and not a typed expectation
    const own = resolveUplift(sku, summary, null)
    const measured = own.from === 'lastpush' || own.from === 'sku' || own.from === 'subcategory'
    const responds = measured && own.x >= MIN_RESPONSE_X
    const reasons = []
    const noLift = !r.notForSale && lastPushNoLift(sku)   // r9: the SKU's own measured last push lifted sales by 1.1x or less
    const noResp = measured && own.x < MIN_RESPONSE_X   // measured (last push / sku / sub-category) response below 1.15: never suggested, by any path
    let list = 'other'
    if (r.notForSale) reasons.push('Not for sale')
    else {
      const dont = []
      if (sup.status === 'no') dont.push(r.backlog >= r.stock && r.backlog > 0 ? 'Orders waiting are more than stock' : 'Stock plus inbound cannot cover even normal sales')
      if (r.gapDays > 0) dont.push('Runs out before new stock can arrive')
      if (r.poSuspect) dont.push('Open PO looks wrong (not counted)')
      if (r.status === 'Critical' || r.status === 'Overdue') dont.push(`Status is ${r.status}`)
      if (dont.length) { list = 'dont'; reasons.push(...dont) }
      else if (sup.status === 'yes' || sup.status === 'partly') {
        const marginOk = !marginBelowFloor
        if (noLift) { /* never suggested by any path: the reason is added below */ } else if (noResp) reasons.push(own.x < 1 ? 'Ads showed no response in the last 12 months' : `Ads lift sales only ${own.x.toFixed(1)}x`)
        else if (responds && marginOk && p.base >= MIN_BASE_UNITS) {
          list = 'suggest'
          reasons.push(sup.status === 'yes' ? 'Stock supports a push' : `Stock lasts about until ${sup.runsOut}`, `Ads lift sales ${own.x.toFixed(1)}x`)
        } else if (isExcess(r, sku) && sup.status === 'yes' && stillSells(sku) && p.base >= MIN_BASE_UNITS && (r.stock || 0) >= MIN_EXCESS_STOCK) { list = 'suggest'; reasons.push('Excess stock marketing could clear')
        } else {
          if (responds && marginOk && p.base < MIN_BASE_UNITS) reasons.push('Sells too few units a month to matter')
          else if (!responds) reasons.push(measured ? `Ads lift sales only ${own.x.toFixed(1)}x` : 'No clear ad response yet (estimated)')
          if (!marginOk) reasons.push('Margin is below target')
        }
      }
    }
    // ranking: extra units stock can really support, valued at selling price (revenue only, for everybody: no margin-weighted figure)
    if (noLift) reasons.push(NO_LIFT_TEXT)
    const supportedExtraUnits = noLift ? 0 : Math.max(0, Math.min(p.push, sup.stockPlusInbound) - p.base)
    const potentialRev = supportedExtraUnits * asp
    const atRisk = Math.max(r.gapLoss || 0, Math.max(0, p.base - sup.stockPlusInbound) * asp)
    out.push({
      supportedExtraUnits, potentialRev, potential: potentialRev, atRisk,
      sku: r.sku, product: r.product, productName: sku.name || r.name, subCategory: r.subCategory, category: r.category, source: r.source,
      label: skuLabel({ sku: r.sku, name: sku.name || r.name, subCategory: r.subCategory }),
      baseUnits: p.base, pushUnits: p.push, baseRev: p.baseRev, pushRev: p.pushRev, gainRev: p.pushRev - p.baseRev, x: p.x, measuredX: p.measuredX, noResponse: p.noResponse, xFrom: p.xFrom, estimated: p.estimated, estimatedUplift: p.estimatedUplift,
      stockPlusInbound: sup.stockPlusInbound, inbound: sup.inbound, support: { status: sup.status, runsOut: sup.runsOut },
      lastPushX: lastPushX(sku), lastPush: sku.lastPush ?? null, noLift, pushRunning: !r.notForSale && pushRunning(sku),
      list, reasons, entry, notForSale: !!r.notForSale,
    })
  }
  return out
}

// Rank a list for the top-N view. Pure; returns a new array.
//   suggest: ₹ revenue potential desc (same for every user), tie: gainRev desc. Not-for-sale rows are never ranked.
//   dont: ₹ at risk desc = max(₹ lost in the stock-out gap, units normal sales exceed stock + inbound by x price), tie: gainRev desc.
//   all (or anything else): current order kept.
export function rankRows(rows, list) {
  const a = (rows || []).slice()
  if (list === 'suggest') return a.filter(r => !r.notForSale).sort((x, y) => (y.potential || 0) - (x.potential || 0) || (y.gainRev || 0) - (x.gainRev || 0))
  if (list === 'dont') return a.sort((x, y) => (y.atRisk || 0) - (x.atRisk || 0) || (y.gainRev || 0) - (x.gainRev || 0))
  return a
}

export function filterMarketingRows(rows, { list = 'all', category, subCategory, q } = {}) {
  const needle = String(q || '').trim().toLowerCase()
  return (rows || []).filter(r =>
    (!list || list === 'all' || r.list === list) &&
    (!category || category === 'all' || r.category === category) &&
    (!subCategory || subCategory === 'all' || r.subCategory === subCategory) &&
    (!needle || `${r.sku} ${r.productName} ${r.subCategory} ${r.label}`.toLowerCase().includes(needle)))
}

// Summary tile: "Marketing plan: N SKUs pushed next month, X need more stock".
export function marketingSummary(summary, planRows, { month, entries = {}, today } = {}) {
  const rows = marketingRows(summary, planRows, { month, today, entries }).filter(r => r.entry?.push === true && !r.notForSale)
  const partly = rows.filter(r => r.support.status === 'partly').length
  const no = rows.filter(r => r.support.status === 'no').length
  return { pushed: rows.length, needMoreStock: partly + no, partly, no, pushUnits: rows.reduce((a, r) => a + r.pushUnits, 0) }
}

// ── CSV ──
const splitCsv = text => {
  const rows = []
  let row = [], cur = '', q = false, any = false
  const s = String(text || '').replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c
    } else if (c === '"') { q = true; any = true }
    else if (c === ',') { row.push(cur); cur = ''; any = true }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      if (any || cur !== '') { row.push(cur); rows.push({ line: rows.length ? null : 1, cells: row }) }
      else rows.push({ blank: true, cells: [] })
      row = []; cur = ''; any = false
    } else { cur += c; any = true }
  }
  if (any || cur !== '') { row.push(cur); rows.push({ cells: row }) }
  return rows.map((r, i) => ({ line: i + 1, cells: r.cells, blank: !!r.blank }))
}
const parsePush = v => {
  const s = String(v ?? '').trim().toLowerCase()
  if (['yes', 'y', 'true', '1', 'push'].includes(s)) return true
  if (['no', 'n', 'false', '0', 'no push', 'no-push', 'nopush'].includes(s)) return false
  return null
}

// CSV columns: SKU, month, push, ad_spend, uplift (+ optional note). Rows for another month are skipped with a warning; every other problem is an error
// and that row is not imported. Returns { entries: { [sku]: { push, adSpend, uplift, note } }, report: { rows, ok, skipped, errors:[{line,field,message}], warnings:[{line,field,message}] } }
export function parseMarketingCsv(text, { summary, month } = {}) {
  const mo = asMonth(month)
  const known = new Map()
  for (const s of summary?.skus || []) { known.set(s.sku, s); if (!known.has(String(s.sku).toUpperCase())) known.set(String(s.sku).toUpperCase(), s) }
  const report = { rows: 0, ok: 0, skipped: 0, errors: [], warnings: [] }
  const entries = {}
  const all = splitCsv(text).filter(r => !r.blank)
  if (!all.length) { report.errors.push({ line: 1, field: 'file', message: 'The file is empty' }); return { entries, report } }
  const head = all[0].cells.map(h => h.trim().toLowerCase().replace(/[\s-]+/g, '_'))
  const col = n => head.indexOf(n)
  const ci = { sku: col('sku'), month: col('month'), push: col('push'), ad: col('ad_spend'), up: col('uplift'), note: col('note') }
  for (const [k, label] of [['sku', 'SKU'], ['month', 'month'], ['push', 'push']]) if (ci[k] < 0) report.errors.push({ line: 1, field: label, message: `Missing column "${label}". Expected: SKU, month, push, ad_spend, uplift` })
  if (report.errors.length) return { entries, report }
  const seen = new Map()
  for (const r of all.slice(1)) {
    const get = i => (i >= 0 ? String(r.cells[i] ?? '').trim() : '')
    report.rows++
    const errs = []
    const rawSku = get(ci.sku), rawMonth = get(ci.month)
    const sku = known.get(rawSku) || known.get(rawSku.toUpperCase())
    if (!rawSku) errs.push({ line: r.line, field: 'SKU', message: 'SKU is empty' })
    else if (!sku) errs.push({ line: r.line, field: 'SKU', message: `SKU "${rawSku}" is not in the plan` })
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)) errs.push({ line: r.line, field: 'month', message: `Month "${rawMonth}" must look like 2027-01` })
    else if (mo && rawMonth !== mo.key) {
      if (!errs.length) { report.skipped++; report.warnings.push({ line: r.line, field: 'month', message: `Row for ${rawMonth} skipped (planning ${mo.key})` }); continue }
    }
    const push = parsePush(get(ci.push))
    if (push === null) errs.push({ line: r.line, field: 'push', message: `Push "${get(ci.push)}" must be yes or no` })
    let adSpend = null, uplift = null
    const adRaw = get(ci.ad).replace(/[₹,\s]/g, '')
    if (adRaw !== '') { adSpend = num(adRaw); if (adSpend == null || adSpend < 0) errs.push({ line: r.line, field: 'ad_spend', message: `Ad spend "${get(ci.ad)}" must be a number, 0 or more` }) }
    const upRaw = get(ci.up).replace(/[x×\s]/gi, '')
    if (upRaw !== '') { uplift = num(upRaw); if (uplift == null || uplift < UPLIFT_MIN || uplift > UPLIFT_MAX) errs.push({ line: r.line, field: 'uplift', message: `Uplift "${get(ci.up)}" must be between ${UPLIFT_MIN} and ${UPLIFT_MAX}` }) }
    if (sku && push === true && sku.notForSale) errs.push({ line: r.line, field: 'push', message: `${sku.sku} is not for sale, so it cannot be pushed` })
    if (errs.length) { report.errors.push(...errs); continue }
    if (seen.has(sku.sku)) report.warnings.push({ line: r.line, field: 'SKU', message: `${sku.sku} appears again (line ${seen.get(sku.sku)}): the last row is used` })
    seen.set(sku.sku, r.line)
    entries[sku.sku] = { push, adSpend, uplift, note: get(ci.note) }
    report.ok = Object.keys(entries).length
  }
  return { entries, report }
}

const safe = v => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s }
const q = v => { const s = safe(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
// CSV of the plan: no rupee, cost or margin columns.
export function exportMarketingCsv(rows, month) {
  const key = asMonth(month)?.key || ''
  const head = ['sku', 'product', 'sku_name', 'month', 'base_units', 'push_units', 'push', 'ad_spend', 'uplift', 'support', 'stock_plus_inbound', 'last_push_lift', 'note']
  const lines = [head.join(',')]
  for (const r of rows || []) {
    const lm = r.lastPush?.running ? r.lastPush.prev : r.lastPush   // r10: a running push is not measured; show the previous measured one
    const lp = lm && lm.x != null && Number.isFinite(Number(lm.x)) ? Math.round(Number(lm.x) * 100) / 100 : ''
    lines.push([r.sku, screenProductName(r), fixText(r.productName), key, Math.round(r.baseUnits), Math.round(r.pushUnits), r.entry?.push ? 'yes' : 'no', r.entry?.adSpend ?? '', r.entry?.uplift ?? '', r.support?.status ?? '', Math.round(r.stockPlusInbound), lp, r.pushRunning ? PUSH_RUNNING_TEXT : r.noLift ? NO_LIFT_TEXT : ''].map(q).join(','))
  }
  return lines.join('\n') + '\n'
}

// ── product level (product = sub-category) ──
// "Last push lift": "×1.8 (Oct 2026)" or "No push yet".
export function lastPushText(lp0) {
  const lastPush = lp0?.running ? (lp0.prev ? { ...lp0.prev } : null) : lp0   // r10: running push = not measured; show the previous measured push, if any
  if (!lastPush || lastPush.x == null || !Number.isFinite(Number(lastPush.x))) return lp0?.running ? '–' : 'No push yet'
  const x = `×${(Math.round(Number(lastPush.x) * 10) / 10).toLocaleString('en-IN')}`
  const m = /^(\d{4})-(\d{2})/.exec(String(lastPush.end || lastPush.start || ''))
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${x} (${MONTHS[+m[2] - 1]} ${m[1]})` : x
}
// Push state of a product from its variants' entries: 'push' (all on) | 'no' (all off) | 'mixed' | null (nothing set). Not-for-sale variants are ignored.
export function productPushState(variants, entries = {}) {
  const v = (variants || []).filter(r => !r.notForSale)
  if (!v.length) return null
  const on = v.filter(r => entries[r.sku]?.push === true).length, off = v.filter(r => entries[r.sku]?.push === false).length
  if (on === v.length) return 'push'
  if (off === v.length) return 'no'
  return on || off ? 'mixed' : null
}
// SKUs a product-level Push / No push click changes (not-for-sale variants are never pushed).
export const productToggleSkus = variants => (variants || []).filter(r => !r.notForSale).map(r => r.sku)
// Product-level support from its variants: all yes -> yes, all no -> no, otherwise partly (earliest run-out date among the others).
function productSupport(vs) {
  const st = vs.map(r => r.support?.status)
  if (st.every(s => s === 'yes')) return { status: 'yes', runsOut: null }
  if (st.every(s => s === 'no')) return { status: 'no', runsOut: vs.map(r => r.support?.runsOut).filter(Boolean).sort()[0] || null }
  return { status: 'partly', runsOut: vs.filter(r => r.support?.status !== 'yes').map(r => r.support?.runsOut).filter(Boolean).sort()[0] || null }
}
// Group variant rows (already filtered / listed) into product rows, one per sub-category, with totals. Variants are ranked inside by the list's own key.
export function marketingProducts(rows, list = 'all') {
  const by = new Map()
  for (const r of rows || []) { const k = r.subCategory || 'Other'; if (!by.has(k)) by.set(k, []); by.get(k).push(r) }
  const sum = (vs, f) => vs.reduce((a, r) => a + (Number(f(r)) || 0), 0)
  const out = []
  for (const [name, vs0] of by) {
    const vs = list === 'suggest' || list === 'dont' ? rankRows(vs0, list) : vs0.slice().sort((a, b) => b.baseUnits - a.baseUnits)
    const estCount = vs.filter(r => r.estimatedUplift).length
    out.push({
      key: name, name, category: vs[0].category, variants: vs, count: vs.length,
      baseUnits: sum(vs, r => r.baseUnits), pushUnits: sum(vs, r => r.pushUnits), baseRev: sum(vs, r => r.baseRev), pushRev: sum(vs, r => r.pushRev),
      gainRev: sum(vs, r => r.gainRev), potentialRev: sum(vs, r => r.potentialRev), potential: sum(vs, r => r.potentialRev), supportedExtraUnits: sum(vs, r => r.supportedExtraUnits),
      atRisk: sum(vs, r => r.atRisk), stockPlusInbound: sum(vs, r => r.stockPlusInbound), inbound: sum(vs, r => r.inbound),
      support: productSupport(vs), estCount, estimatedUplift: estCount > 0, notForSale: vs.every(r => r.notForSale),
      noLiftCount: vs.filter(r => r.noLift).length, noLift: vs.every(r => r.noLift),
    })
  }
  if (list === 'suggest') return out.filter(p => !p.notForSale).sort((x, y) => y.potential - x.potential || y.gainRev - x.gainRev)
  if (list === 'dont') return out.sort((x, y) => y.atRisk - x.atRisk || y.gainRev - x.gainRev)
  return out.sort((x, y) => (x.noLift ? 1 : 0) - (y.noLift ? 1 : 0) || y.baseRev - x.baseRev)   // "Last push didn't lift sales" products are ranked last
}
