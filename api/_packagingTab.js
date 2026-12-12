// Product Cost Analysis → Packaging tab (docs/product-cost/PACKAGING_TAB_PLAN.md, 2026-12-11). Pure functions, no I/O.
// One packaging rate logic: everything here goes through the existing prepareLines / monthly / rateSeries /
// packagingContext (api/_productCostCalc.js), the same calls Overall / Domestic / Import make — packaging-ledger weighted
// rate carried forward → packaging_sku_master cost → missing; the BOM's cost override is never read.
import { buildResolver, prepareLines, packagingContext, correctedDate, monthOf, addMonths, addDays, monthsBetween, skuKey } from './_productCostCalc.js'
import { PACKAGING_VENDOR_ALIASES } from '../src/config/packagingVendorAliases.js'

// Bought vs used window (Suraj, review 11 Dec): both sides on the same 60 days, ending at the last packaging-ledger date
// (corrected, Purchase lines). Returns { from, to } (inclusive) or null when the ledger is empty.
export const BU_DAYS = 60
export function boughtUsedWindow(packagingRaw, fixAt = null) {
  let to = null
  for (const r of packagingRaw) {
    if (String(r.voucher_type || '').trim() !== 'Purchase' || !(Number(r.quantity) > 0)) continue
    const d = correctedDate(r.date, r.inserted_at, fixAt)
    if (d && (!to || d > to)) to = d
  }
  return to ? { from: addDays(to, -(BU_DAYS - 1)), to } : null
}

// Default end month (Suraj, 12 Dec): the range the shared month picker gives every tab — the calendar month before today
// (IST) — not capped at a "latest complete month". A month with no packaging purchases, or a partial last month, is said
// so on the cards (monthCover).
export function pickerEndMonth(now = new Date()) {
  const t = new Date(now.getTime() + 5.5 * 3600e3)
  return addMonths(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`, -1)
}
// Per month of the range: purchase lines, and the coverage rule Domestic / Import use (last corrected date in the ledger,
// any voucher type: its month is partial when the data stops before month-end; later months have no data at all).
const monthEndOf = ym => addDays(`${addMonths(ym, 1)}-01`, -1)
// "May be incomplete" (Suraj, 12 Dec): a month whose packaging purchase-line count is under 70% of the average of the
// 3 months before it (months with lines only) — bookings probably not all entered yet. Shown instead of a ▲▼ change.
export const INCOMPLETE_SHARE = 0.7
export function packagingCoverage(packagingRaw, range = [], fixAt = null) {
  let last = null
  const lines = new Map()
  for (const r of packagingRaw) {
    const d = correctedDate(r.date, r.inserted_at, fixAt)
    if (!d) continue
    if (!last || d > last) last = d
    if (isPurchase(r)) { const m = monthOf(d); lines.set(m, (lines.get(m) || 0) + 1) }
  }
  const lastM = last ? monthOf(last) : null
  const months = range.map(m => {
    const n = lines.get(m) || 0
    if (!last || m > lastM) return { m, lines: 0, noData: true, partial: true, lastDate: last }
    if (m === lastM && last < monthEndOf(m)) return { m, lines: n, noData: n === 0, partial: true, lastDate: last }
    const prev3 = [1, 2, 3].map(i => lines.get(addMonths(m, -i)) || 0).filter(x => x > 0)
    const avg = prev3.length ? prev3.reduce((a, x) => a + x, 0) / prev3.length : null
    const incomplete = n > 0 && avg != null && n < INCOMPLETE_SHARE * avg ? { lines: n, avg: Math.round(avg), months: prev3.length } : null
    return { m, lines: n, noData: n === 0, partial: false, ...(incomplete ? { incomplete } : {}) }
  })
  return { lastDataDate: last, latestDataMonth: lastM, latestCompleteMonth: last ? (last < monthEndOf(lastM) ? addMonths(lastM, -1) : lastM) : null, months }
}

const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100)
const r4 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000)
function isPurchase(r) { return String(r.voucher_type || '').trim() === 'Purchase' && Number(r.quantity) > 0 && Number.isFinite(Number(r.line_item_gross_total_exc_gst)) }
// Rate source as shown: a ledger rate (this month or carried) → 'ledger'; the master's cost → 'master'; else as is.
const srcOf = basis => (basis === 'ledger' || basis === 'carried' ? 'ledger' : basis)
export const HIGH_SHARE = 0.3
export const VENDOR_GAP = 0.05 // same packaging SKU from 2+ vendors whose rates differ by more than 5%
// Vendor savings count only like-for-like buys (Suraj, 12 Dec): highest rate ≤ 2× the lowest, and the cheapest vendor
// bought at least 10% of the item's qty in the window. Rates more than 2× apart are listed as "Check — likely a different
// item or unit"; within 2× but with a cheapest lot under 10% the item is simply not counted (not in Check).
export const SAVE_MAX_RATIO = 2
export const SAVE_MIN_CHEAP_SHARE = 0.1
// list = one item's vendors sorted by rate (lowest first), each { qty, rate }. → { ratio, cheapShare, check: null | ['ratio'?, 'smallLot'?] }
export function likeForLike(list) {
  const qtyAll = list.reduce((a, v) => a + v.qty, 0), cheapShare = qtyAll > 0 ? list[0].qty / qtyAll : 0
  const ratio = list[0].rate > 0 ? list.at(-1).rate / list[0].rate : null
  // rates > 2× apart → "Check" (likely a different item or unit); within 2× but the cheapest lot < 10% → just not counted
  const far = ratio == null || ratio > SAVE_MAX_RATIO, small = cheapShare < SAVE_MIN_CHEAP_SHARE
  return { ratio, cheapShare, check: far ? ['ratio', ...(small ? ['smallLot'] : [])] : null, smallLot: small, counted: !far && !small }
}

// The packaging gap lists copied onto this tab's Data health (they stay on Overall / Domestic too).
export const PKG_GAP_KEYS = ['unmappedPackaging', 'noBom', 'pkgNoCost', 'pkgNotInMaster', 'productAsPackaging', 'packagingAsProduct', 'pkgOddRate', 'pkgMixedItems', 'pkgHighShare', 'pkgMasterOnly', 'debitReversals']
export const pkgGapsOf = gaps => Object.fromEntries(PKG_GAP_KEYS.filter(k => Array.isArray(gaps?.[k])).map(k => [k, k === 'debitReversals' ? gaps[k].filter(x => x.ledger === 'packaging') : gaps[k]]))

// Vendor names that differ only by a creditor suffix, case, spacing, dots or Pvt/Private, Ltd/Limited are one vendor
// on this tab (display only; ledger lines keep the name as booked). e.g. "Yash Enterprises-Cr" = "Yash Enterprises - Creditor".
const baseKey = name => String(name || '').toLowerCase().replace(/[.,()]/g, ' ')
  .replace(/\s*-\s*(cr|creditor|creditors)\s*$/, '').replace(/\b(cr|creditor|creditors)\s*$/, '')
  .replace(/\bprivate\b/g, 'pvt').replace(/\blimited\b/g, 'ltd').replace(/[^a-z0-9]+/g, '') || '(no vendor)'
// + the alias list in src/config/packagingVendorAliases.js (names that differ in words, e.g. "Asul Mg").
export const aliasMap = (list = PACKAGING_VENDOR_ALIASES) => new Map(list.map(([from, to]) => [baseKey(from), baseKey(to)]))
const ALIAS = aliasMap()
export const vendorKey = (name, alias = ALIAS) => { const k = baseKey(name); return alias.get(k) || k }
// Map(vendorKey → { name: the spelling with the most purchase value, names: every spelling, most value first }).
export function vendorGroups(entries) {
  const by = new Map()
  for (const [name, value] of entries) {
    const n = String(name || '').trim() || '(no vendor)', k = vendorKey(n)
    const g = by.get(k) || new Map(); g.set(n, (g.get(n) || 0) + (Number(value) || 0)); by.set(k, g)
  }
  return new Map([...by].map(([k, g]) => { const names = [...g].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n); return [k, { name: names[0], names }] }))
}

// overallRows / overallPrevRows: the Overall calculation's rows for endMonth and the month before (goods-equivalent rate
// per SKU) — "% of goods" and its "vs previous month".
// salesWin: Map(SKU key → { qty, revenue }) of units sold inside win (the bought-vs-used window), or null when they could
// not be loaded (the section then says so; nothing else depends on it).
// Windows (Suraj, 12 Dec — same as Overall / Domestic / Import): KPIs, Materials value / qty, Vendor spend and "same item,
// 2+ vendors" = the END month (vs the month before), each with the range total next to it; Rate movement = end vs previous
// month; Cost by product / Review / sign-off = end month; Bought vs used = its own 60 days to the last ledger date.
export function computePackagingTab({ packagingRaw, pkgMaster, bom, mapping, itemMaster, sales60, startMonth, endMonth, fixAt = null, adj = null, overallRows = [], overallPrevRows = [], overallAllRows = [], win = null, salesWin = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map(p => [skuKey(p.packaging_sku), p]))
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()))
  const pkg = prepareLines(packagingRaw, resolver, 'packaging', fixAt, { reviewExclude: adj?.exclude })
  const range = monthsBetween(startMonth, endMonth)
  const inRange = m => m >= startMonth && m <= endMonth
  const lastMonth = [endMonth, ...pkg.lines.map(l => l.month)].sort().at(-1)
  const { bomByKey, packagingFor, pkgCost, pkgSeries } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging })
  const prevM = addMonths(endMonth, -1)
  const cover = packagingCoverage(packagingRaw, range, fixAt)

  // ── Spend: every Purchase line (mapped or not), less what the rules leave out (listed), per month ──
  const add = (map, m, f, v) => { const e = map.get(m) || {}; e[f] = (e[f] || 0) + v; map.set(m, e) }
  const ledgerBy = new Map()
  for (const r of packagingRaw) {
    if (!isPurchase(r)) continue
    const m = monthOf(correctedDate(r.date, r.inserted_at, fixAt))
    add(ledgerBy, m, 'value', Number(r.line_item_gross_total_exc_gst)); add(ledgerBy, m, 'lines', 1)
  }
  const leftOutAll = [...pkg.reversals.map(x => ({ why: 'Re-books a debit note', ...x })), ...pkg.reviewExcluded.map(x => ({ why: 'Excluded in review', ...x }))]
  for (const x of leftOutAll) { add(ledgerBy, monthOf(x.date), 'lo', x.value); add(ledgerBy, monthOf(x.date), 'loLines', 1) }
  for (const l of pkg.lines) add(ledgerBy, l.month, 'mapped', l.value)
  const leftOut = leftOutAll.filter(x => inRange(monthOf(x.date)))
  const spendOf = ms => {
    const s = f => ms.reduce((a, m) => a + (ledgerBy.get(m)?.[f] || 0), 0)
    const led = s('value'), lo = s('lo'), mp = s('mapped')
    return { ledgerTotal: led, ledgerLines: s('lines'), leftOutValue: lo, leftOutLines: s('loLines'), spend: led - lo, mapped: mp, unmapped: led - lo - mp }
  }
  const W = { end: spendOf([endMonth]), prev: spendOf([prevM]), range: spendOf(range) }
  const spendByMonth = range.map(m => { const w = spendOf([m]); return { m, mapped: r2(w.mapped), unmapped: r2(w.unmapped), leftOut: r2(w.leftOutValue) } })

  const vg = vendorGroups(packagingRaw.filter(isPurchase).map(r => [r.vendor_name, r.line_item_gross_total_exc_gst]))
  const vName = v => vg.get(vendorKey(v))?.name || String(v || '').trim() || '(no vendor)'
  const vNames = v => vg.get(vendorKey(v))?.names || [vName(v)]

  // ── Materials: one row per packaging SKU (master + anything bought). Value / qty = end month; range totals beside ──
  const usedBy = new Map() // pkg key → Set(product code)
  for (const [code, ls] of bomByKey) for (const l of ls) { if (!usedBy.has(l.pkgKey)) usedBy.set(l.pkgKey, new Set()); usedBy.get(l.pkgKey).add(code) }
  const byKeyLines = new Map()
  for (const l of pkg.lines) { if (!byKeyLines.has(l.key)) byKeyLines.set(l.key, []); byKeyLines.get(l.key).push(l) }
  const keys = new Set([...pkgMasterByKey.keys(), ...byKeyLines.keys()])
  const materials = [], trends = {}
  for (const k of keys) {
    const pm = pkgMasterByKey.get(k)
    const all = byKeyLines.get(k) || []
    const per = all.filter(l => inRange(l.month)), endL = per.filter(l => l.month === endMonth)
    const sum = (ls, f) => ls.reduce((a, l) => a + l[f], 0)
    const cur = pkgCost(k, endMonth), prev = pkgCost(k, prevM)
    const vend = new Map()
    for (const l of per) { const n = vName(l.vendor), v = vend.get(n) || { qty: 0, value: 0 }; v.qty += l.qty; v.value += l.value; vend.set(n, v) }
    const lastBought = all.filter(l => l.month <= endMonth).map(l => l.date).sort().at(-1) || null
    const used = usedBy.get(k)
    if (!pm && !per.length && !used) continue
    // Units used a month: Σ BOM qty × units sold in the last 60 days ÷ 2 (for "₹ impact / month" of a rate change).
    let use60 = 0
    for (const code of used || []) { const u = sales60.get(code)?.qty || 0; if (u) for (const l of bomByKey.get(code)) if (l.pkgKey === k) use60 += u * l.qty }
    materials.push({ k, sku: pm?.packaging_sku || all[0]?.sku || k, type: pm?.packaging_type || null, name: pm?.packaging_name || all[0]?.name || null, inMaster: !!pm,
      qty: r2(sum(endL, 'qty')), value: r2(sum(endL, 'value')), rangeQty: r2(sum(per, 'qty')), rangeValue: r2(sum(per, 'value')),
      rate: r4(cur.cost), prevRate: r4(prev.cost), chg: cur.cost != null && prev.cost > 0 ? r4(cur.cost / prev.cost - 1) : null,
      src: srcOf(cur.basis), from: cur.from || null, vendors: [...vend].sort((a, b) => b[1].value - a[1].value).map(([v]) => v), lastBought, usedIn: used ? used.size : 0,
      unit: per.map(l => l.unit).filter(Boolean).at(-1) || null, useMonth: r2(use60 / 2), use60: r2(use60),
      // Vendors in the end month (the explorer's month), most value first.
      vendorsM: [...endL.reduce((mp, l) => mp.set(vName(l.vendor), (mp.get(vName(l.vendor)) || 0) + l.value), new Map())].sort((a, b) => b[1] - a[1]).map(([v]) => v) })
    // Monthly rate (the ledger series as used for COGS; master-only SKUs have no trend). Compact: [[month, rate, basis]].
    const s = pkgSeries.get(k)
    if (s) trends[k] = range.filter(m => s.get(m)).map(m => { const e = s.get(m); return [m, r4(e.rate), e.basis === 'ledger' ? 1 : 0] })
  }
  materials.sort((a, b) => (b.value || 0) - (a.value || 0) || (b.rangeValue || 0) - (a.rangeValue || 0) || String(a.sku).localeCompare(String(b.sku)))

  // ── Cost by product (end month): one row per product code with a BOM, BOM sets deduplicated ──
  const goods = new Map(overallRows.map(r => [r.k, r]))
  const goodsPrev = new Map(overallPrevRows.map(r => [r.k, r]))
  const setId = new Map(), bomSets = []
  const products = []
  let uAll = 0, packW = 0, packWPrev = 0, goodsW = 0, uBom = 0, uGoods = 0, masterUsage = 0, ogNumPrev = 0, ogDenPrev = 0
  const masterOnlySkus = new Set()
  for (const [code, ls] of bomByKey) {
    const sig = ls.map(l => `${l.pkgKey}:${l.qty}`).sort().join('|')
    if (!setId.has(sig)) { setId.set(sig, bomSets.length); bomSets.push(ls.map(l => [l.pkgKey, l.qty])) }
    const p = packagingFor(code, endMonth)
    const im = itemMaster.get(code) || {}
    const s = sales60.get(code)
    const g = goods.get(code)
    const u = s?.qty || 0
    const gr = g?.rate ?? null
    products.push({ k: im.sku || code, key: code, sub: im.sub_category || null, cat: im.category || null, pack: r4(p.cost), goods: r4(gr), share: gr > 0 ? r4(p.cost / gr) : null,
      u60: u, rev60: Math.round(s?.revenue || 0), set: setId.get(sig), basis: p.basis })
    if (u > 0) {
      uBom += u; packW += p.cost * u
      if (gr > 0) { uGoods += u; goodsW += gr * u }
      for (const l of p.lines) if (l.basis === 'master' && l.cost != null) { masterUsage += l.cost * l.qty * u; masterOnlySkus.add(l.pkgKey) }
      // Previous month: the same 60-day units at the previous month's packaging rates (and goods rates for % of goods).
      const pp = packagingFor(code, prevM).cost, gp = goodsPrev.get(code)?.rate ?? null
      packWPrev += pp * u
      if (gp > 0) { ogNumPrev += pp * u; ogDenPrev += gp * u }
    }
  }
  for (const [k, s] of sales60) if ((itemMaster.get(k)?.category || '').toLowerCase() !== 'packaging') uAll += s.qty || 0
  // Sales with no packaging BOM, in the bought-vs-used window (they are not in "Used").
  let noBomUnits = 0, noBomRev = 0, rev = 0, winUnits = 0
  for (const [k, s] of salesWin || []) {
    if ((itemMaster.get(k)?.category || '').toLowerCase() === 'packaging') continue
    winUnits += s.qty || 0; rev += s.revenue || 0
    if (!bomByKey.has(k)) { noBomUnits += s.qty || 0; noBomRev += s.revenue || 0 }
  }
  // Packaging ₹ per unit sold and as a share of goods cost (sold SKUs with a BOM and a goods rate; sales-weighted).
  let packOfGoodsNum = 0
  for (const x of products) if (x.u60 > 0 && x.goods > 0) packOfGoodsNum += x.pack * x.u60

  // ── Bought vs used: units sold in the window × BOM qty vs packaging bought on the same days ──
  const usedQty = new Map()
  for (const [code, ls] of bomByKey) { const u = salesWin?.get(code)?.qty || 0; if (!u) continue; for (const l of ls) usedQty.set(l.pkgKey, (usedQty.get(l.pkgKey) || 0) + u * l.qty) }
  const boughtQty = new Map()
  const lastLedgerDate = pkg.lines.map(l => l.date).sort().at(-1) || null
  if (win) for (const l of pkg.lines) if (l.date >= win.from && l.date <= win.to) boughtQty.set(l.key, (boughtQty.get(l.key) || 0) + l.qty)
  const boughtUsed = !salesWin ? [] : [...new Set([...usedQty.keys(), ...boughtQty.keys()])].map(k => {
    const used = usedQty.get(k) || 0, bought = boughtQty.get(k) || 0
    return { k, sku: pkgMasterByKey.get(k)?.packaging_sku || k, type: pkgMasterByKey.get(k)?.packaging_type || null, name: pkgMasterByKey.get(k)?.packaging_name || null, used: r2(used), bought: r2(bought), diff: r2(bought - used), pct: used > 0 ? r4((bought - used) / used) : null }
  }).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))

  // ── Vendors (range, as Domestic's Vendor savings / Vendor spend): every Purchase line not left out ──
  const lo = new Set(leftOutAll.map(x => `${x.date}|${x.voucher}|${x.name}|${x.qty}|${x.value}`))
  const kept = []
  for (const r of packagingRaw) {
    if (!isPurchase(r)) continue
    const date = correctedDate(r.date, r.inserted_at, fixAt)
    const qty = Number(r.quantity), value = Number(r.line_item_gross_total_exc_gst)
    if (lo.has(`${date}|${String(r.voucher_no || '').trim()}|${String(r.product_name || '').trim()}|${qty}|${value}`)) continue
    const { sku } = resolver.resolve(r.product_name, 'packaging')
    kept.push({ v: vName(r.vendor_name), m: monthOf(date), date, value, key: sku ? skuKey(sku) : null })
  }
  const vendorMap = new Map()
  for (const r of kept) {
    if (!inRange(r.m)) continue
    const e = vendorMap.get(r.v) || { value: 0, lines: 0, skus: new Set(), last: null }
    e.value += r.value; e.lines += 1; if (r.key) e.skus.add(r.key); if (!e.last || r.date > e.last) e.last = r.date
    vendorMap.set(r.v, e)
  }
  const vendors = [...vendorMap].map(([v, e]) => ({ vendor: v, ...(vNames(v).length > 1 ? { names: vNames(v) } : {}), value: r2(e.value), share: W.range.spend > 0 ? r4(e.value / W.range.spend) : null, lines: e.lines, skus: e.skus.size, lastBought: e.last }))
    .sort((a, b) => b.value - a.value)
  // Same packaging SKU from 2+ vendors in the range (Vendor savings): vendors cheapest first with their gap to the best
  // rate; saving = Σ (rate − best rate) × qty over the range, and per month (÷ months in the range).
  const multiVendor = []
  for (const x of materials) {
    const vm = new Map()
    for (const l of byKeyLines.get(x.k) || []) { if (!inRange(l.month)) continue; const n = vName(l.vendor), e = vm.get(n) || { qty: 0, value: 0 }; e.qty += l.qty; e.value += l.value; vm.set(n, e) }
    const list = [...vm].filter(([, e]) => e.qty > 0).map(([vendor, e]) => ({ vendor, ...(vNames(vendor).length > 1 ? { names: vNames(vendor) } : {}), qty: r2(e.qty), rate: r4(e.value / e.qty), value: r2(e.value) })).sort((a, b) => a.rate - b.rate)
    if (list.length < 2) continue
    for (const v of list) v.gapPct = list[0].rate > 0 && v.rate > list[0].rate ? r4(v.rate / list[0].rate - 1) : 0
    const gap = list[0].rate > 0 ? list.at(-1).rate / list[0].rate - 1 : null
    const extra = list.reduce((a, v) => a + (v.rate - list[0].rate) * v.qty, 0)
    const { ratio, cheapShare, check, smallLot, counted } = likeForLike(list)
    // items not counted (check, or a cheap lot under 10%) keep their raw figures (extraRaw / savingRaw) but add nothing
    multiVendor.push({ key: x.k, k: x.k, sku: x.sku, name: x.name, type: x.type, vendors: list, gap: r4(gap), flag: gap != null && gap > VENDOR_GAP, ratio: ratio == null ? null : r4(ratio), cheapShare: r4(cheapShare), check, smallLot,
      extraRaw: r2(extra), savingRaw: r2(extra / range.length), extra: counted ? r2(extra) : 0, saving: counted ? r2(extra / range.length) : 0 })
  }
  multiVendor.sort((a, b) => (b.extra || 0) - (a.extra || 0) || (b.extraRaw || 0) - (a.extraRaw || 0) || String(a.sku).localeCompare(String(b.sku)))

  // ── Spend by month, split (Where packaging money goes): by packaging type and by vendor; spend on packaging SKUs in no
  // BOM and spend not mapped to a packaging SKU are their own parts. Every part adds up to the month's spend. ──
  const inBom = k => usedBy.has(k)
  const typeOf = k => pkgMasterByKey.get(k)?.packaging_type || 'No type'
  const split = new Map(range.map(m => [m, { byType: {}, noBom: 0, byVendor: {} }]))
  for (const l of pkg.lines) { const e = split.get(l.month); if (!e) continue; if (inBom(l.key)) e.byType[typeOf(l.key)] = (e.byType[typeOf(l.key)] || 0) + l.value; else e.noBom += l.value }
  for (const r of kept) { const e = split.get(r.m); if (e) e.byVendor[r.v] = (e.byVendor[r.v] || 0) + r.value }
  const rnd = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r2(v)]))
  for (const x of spendByMonth) { const e = split.get(x.m); Object.assign(x, { spend: r2(spendOf([x.m]).spend), byType: rnd(e.byType), noBom: r2(e.noBom), byVendor: rnd(e.byVendor) }) }

  const boughtIn = ms => new Set(pkg.lines.filter(l => ms.includes(l.month)).map(l => l.key)).size
  // ── KPI series (sparklines): each month of the range on the end month's basis — 60-day units at that month's rates ──
  const goodsBy = new Map()
  for (const r of overallAllRows) { if (!goodsBy.has(r.m)) goodsBy.set(r.m, new Map()); goodsBy.get(r.m).set(r.k, r.rate) }
  const sold = [...bomByKey.keys()].map(code => [code, sales60.get(code)?.qty || 0]).filter(([, u]) => u > 0)
  const series = range.map(m => {
    const g = goodsBy.get(m)
    let pw = 0, on = 0, od = 0, mu = 0
    for (const [code, u] of sold) {
      const p = packagingFor(code, m)
      pw += p.cost * u
      const gr = g?.get(code)
      if (gr > 0) { on += p.cost * u; od += gr * u }
      for (const l of p.lines) if (l.basis === 'master' && l.cost != null) mu += l.cost * l.qty * u
    }
    const pm = addMonths(m, -1)
    let moved = 0
    for (const x of materials) { const a = pkgCost(x.k, m).cost, b = pkgCost(x.k, pm).cost; if (a != null && b > 0 && Math.abs(a / b - 1) > 0.0005) moved += 1 }
    return { m, spend: r2(spendOf([m]).spend), perUnit: uBom > 0 ? r4(pw / uBom) : null, ofGoods: od > 0 ? r4(on / od) : null, skus: boughtIn([m]), master: r2(mu), moved }
  })
  const kpis = {
    // End month (the KPI figures), the month before (for "vs"), and the range total (subtitle).
    spend: r2(W.end.spend), spendPrev: r2(W.prev.spend), ledgerTotal: r2(W.end.ledgerTotal), ledgerLines: W.end.ledgerLines, leftOutValue: r2(W.end.leftOutValue), leftOutLines: W.end.leftOutLines,
    spendMapped: r2(W.end.mapped), spendUnmapped: r2(W.end.unmapped),
    perUnit: uBom > 0 ? r4(packW / uBom) : null, perUnitPrev: uBom > 0 ? r4(packWPrev / uBom) : null, unitsWithBom: uBom, unitsSold: uAll,
    ofGoods: goodsW > 0 ? r4(packOfGoodsNum / goodsW) : null, ofGoodsPrev: ogDenPrev > 0 ? r4(ogNumPrev / ogDenPrev) : null, unitsWithGoods: uGoods,
    skusBought: boughtIn([endMonth]), skusBoughtPrev: boughtIn([prevM]), masterUsage60: r2(masterUsage), masterOnlySkus: masterOnlySkus.size,
    moved: series.at(-1)?.moved ?? 0, movedPrev: series.at(-2)?.moved ?? null, masterPrev: series.at(-2)?.master ?? null,
    range: { spend: r2(W.range.spend), ledgerTotal: r2(W.range.ledgerTotal), ledgerLines: W.range.ledgerLines, leftOutValue: r2(W.range.leftOutValue), leftOutLines: W.range.leftOutLines,
      spendMapped: r2(W.range.mapped), spendUnmapped: r2(W.range.unmapped), skusBought: boughtIn(range) },
  }
  return {
    source: 'packaging', range, startMonth, endMonth, prevMonth: prevM, latestDataMonth: lastLedgerDate ? monthOf(lastLedgerDate) : null, lastLedgerDate,
    // Per month of the range: purchase lines, no data / partial (the cards say so; nothing is dropped).
    monthCover: cover.months, lastDataDate: cover.lastDataDate,
    kpis, spendByMonth, leftOut: leftOut.map(x => ({ why: x.why, date: x.date, vendor: x.vendor, voucher: x.voucher, name: x.name, sku: x.sku || null, qty: x.qty, value: r2(x.value) })),
    materials, trends, products, bomSets, boughtUsed, vendors, multiVendor, series,
    // One window for both sides of Bought vs used. salesLoaded false = units sold in it could not be read.
    window: win ? { from: win.from, to: win.to, days: BU_DAYS, salesLoaded: !!salesWin } : null,
    coverage: { noBomUnits, noBomRev: Math.round(noBomRev), unitsSold: winUnits, revenue: Math.round(rev) },
    filters: { types: [...new Set(materials.map(x => x.type).filter(Boolean))].sort(), vendors: [...new Set(materials.flatMap(x => x.vendors))].sort() },
    // Internals for the drill-down and the review queue (never sent).
    _detail: { lines: pkg.lines, reviewExcluded: pkg.reviewExcluded, pkgCost, pkgSeries, bomByKey, packagingFor, pkgMasterByKey, itemMaster, sales60 },
  }
}

// Packaging over 30% of goods as this tab counts it (Cost by product, end month, Overall goods rate, every SKU with a
// BOM): the Packaging tab's Data health shows this list, so the card and the table agree. Same row shape as the booking
// check's pkgHighShare (api/_productCostCalc.js), which stays as it is on Overall / Domestic.
export function highShareOf(tab) {
  const { packagingFor } = tab._detail
  return tab.products.filter(x => x.share > HIGH_SHARE).map(x => {
    const p = packagingFor(x.key, tab.endMonth)
    const top = [...p.lines].filter(l => l.cost != null).sort((a, b) => b.cost * b.qty - a.cost * a.qty)[0]
    return { sku: x.k, sub: x.sub, cat: x.cat, goods: r2(x.goods), pack: r2(x.pack), share: x.share, revenue60: x.rev60, units60: x.u60,
      lines: p.lines.map(l => `${l.pkgSku} ×${l.qty} @ ${l.cost == null ? '—' : `₹${r2(l.cost)}`} (${l.basis})`).join('; '),
      reason: `Packaging ${Math.round(x.share * 100)}% of goods${top ? ` · biggest: ${top.pkgSku} ₹${r2(top.cost * top.qty)}` : ''}` }
  }).sort((a, b) => b.revenue60 - a.revenue60)
}

// Drill-down for one packaging SKU (read-only for everyone who can open the tab; reviewers also get the actions on the
// page): the month's purchase lines (with the line key, so a reviewer can exclude one), every month's rate in the range,
// the products whose BOM uses it with their packaging ₹ / unit, and lines excluded in review.
export function detailPackaging(tab, sku, month) {
  const k = skuKey(sku)
  const { lines, reviewExcluded, pkgCost, pkgSeries, bomByKey, packagingFor, pkgMasterByKey, itemMaster, sales60 } = tab._detail
  const pm = pkgMasterByKey.get(k)
  const out = l => ({ date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, qty: l.qty, rate: r4(l.value / l.qty), value: r2(l.value), unit: l.unit, lk: l.lk, ledger: 'packaging', sku: l.sku })
  const cur = pkgCost(k, month)
  const srcMonth = cur.basis === 'carried' ? cur.from : month
  const monthLines = lines.filter(l => l.key === k && l.month === month).map(out).sort((a, b) => (a.date < b.date ? -1 : 1))
  const sourceLines = srcMonth !== month ? lines.filter(l => l.key === k && l.month === srcMonth).map(out) : []
  const s = pkgSeries.get(k)
  const history = tab.range.map(m => { const c = pkgCost(k, m), e = s?.get(m); return { m, rate: r4(c.cost), basis: c.basis, qty: e?.basis === 'ledger' ? r2(e.qty) : 0, value: e?.basis === 'ledger' ? r2(e.value) : 0 } })
  const products = []
  for (const [code, ls] of bomByKey) {
    const l = ls.find(x => x.pkgKey === k)
    if (!l) continue
    const im = itemMaster.get(code) || {}
    products.push({ k: im.sku || code, sub: im.sub_category || null, cat: im.category || null, qty: l.qty, lineCost: cur.cost != null ? r4(cur.cost * l.qty) : null, pack: r4(packagingFor(code, month).cost), u60: sales60.get(code)?.qty || 0 })
  }
  products.sort((a, b) => b.u60 - a.u60 || String(a.k).localeCompare(String(b.k)))
  const excludedLines = reviewExcluded.filter(l => l.key === k).map(l => ({ ledger: l.ledger, sku: l.sku, date: l.date, month: l.month, vendor: l.vendor, voucher: l.voucher, name: l.name, qty: l.qty, rate: l.value / l.qty, value: l.value, lk: l.lk, adj: l.adj }))
  return { source: 'packaging', sku: pm?.packaging_sku || sku, key: k, month, type: pm?.packaging_type || null, name: pm?.packaging_name || null, inMaster: !!pm, masterCost: pm?.cost_per_unit ?? null,
    rate: r4(cur.cost), basis: cur.basis, from: cur.from || null, ...(cur.adjId ? { adjId: cur.adjId } : {}), lines: monthLines, sourceMonth: srcMonth !== month ? srcMonth : null, sourceLines, history, products, excludedLines }
}
