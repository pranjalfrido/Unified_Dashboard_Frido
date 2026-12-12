// Product Cost Analysis → Packaging tab (docs/product-cost/PACKAGING_TAB_PLAN.md, 2026-12-11). Pure functions, no I/O.
// One packaging rate logic: everything here goes through the existing prepareLines / monthly / rateSeries /
// packagingContext (api/_productCostCalc.js), the same calls Overall / Domestic / Import make — packaging-ledger weighted
// rate carried forward → packaging_sku_master cost → missing; the BOM's cost override is never read.
import { buildResolver, prepareLines, packagingContext, correctedDate, monthOf, addMonths, addDays, monthsBetween, skuKey } from './_productCostCalc.js'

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

const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100)
const r4 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000)
const isPurchase = r => String(r.voucher_type || '').trim() === 'Purchase' && Number(r.quantity) > 0 && Number.isFinite(Number(r.line_item_gross_total_exc_gst))
// Rate source as shown: a ledger rate (this month or carried) → 'ledger'; the master's cost → 'master'; else as is.
const srcOf = basis => (basis === 'ledger' || basis === 'carried' ? 'ledger' : basis)
export const HIGH_SHARE = 0.3
export const VENDOR_GAP = 0.05 // same packaging SKU from 2+ vendors whose rates differ by more than 5%

// The packaging gap lists copied onto this tab's Data health (they stay on Overall / Domestic too).
export const PKG_GAP_KEYS = ['unmappedPackaging', 'noBom', 'pkgNoCost', 'pkgNotInMaster', 'productAsPackaging', 'packagingAsProduct', 'pkgOddRate', 'pkgMixedItems', 'pkgHighShare', 'pkgMasterOnly', 'debitReversals']
export const pkgGapsOf = gaps => Object.fromEntries(PKG_GAP_KEYS.filter(k => Array.isArray(gaps?.[k])).map(k => [k, k === 'debitReversals' ? gaps[k].filter(x => x.ledger === 'packaging') : gaps[k]]))

// Vendor names that differ only by a creditor suffix, case, spacing, dots or Pvt/Private, Ltd/Limited are one vendor
// on this tab (display only; ledger lines keep the name as booked). e.g. "Yash Enterprises-Cr" = "Yash Enterprises - Creditor".
export const vendorKey = name => String(name || '').toLowerCase().replace(/[.,()]/g, ' ')
  .replace(/\s*-\s*(cr|creditor|creditors)\s*$/, '').replace(/\b(cr|creditor|creditors)\s*$/, '')
  .replace(/\bprivate\b/g, 'pvt').replace(/\blimited\b/g, 'ltd').replace(/[^a-z0-9]+/g, '') || '(no vendor)'
// Map(vendorKey → { name: the spelling with the most purchase value, names: every spelling, most value first }).
export function vendorGroups(entries) {
  const by = new Map()
  for (const [name, value] of entries) {
    const n = String(name || '').trim() || '(no vendor)', k = vendorKey(n)
    const g = by.get(k) || new Map(); g.set(n, (g.get(n) || 0) + (Number(value) || 0)); by.set(k, g)
  }
  return new Map([...by].map(([k, g]) => { const names = [...g].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n); return [k, { name: names[0], names }] }))
}

// overallRows: the Overall calculation's rows for endMonth (goods-equivalent rate per SKU, and its packaging ₹ to cross-check).
// salesWin: Map(SKU key → { qty, revenue }) of units sold inside win (the bought-vs-used window), or null when they could
// not be loaded (the section then says so; nothing else depends on it).
export function computePackagingTab({ packagingRaw, pkgMaster, bom, mapping, itemMaster, sales60, startMonth, endMonth, fixAt = null, adj = null, overallRows = [], win = null, salesWin = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map(p => [skuKey(p.packaging_sku), p]))
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()))
  const pkg = prepareLines(packagingRaw, resolver, 'packaging', fixAt, { reviewExclude: adj?.exclude })
  const range = monthsBetween(startMonth, endMonth)
  const inRange = m => m >= startMonth && m <= endMonth
  const lastMonth = [endMonth, ...pkg.lines.map(l => l.month)].sort().at(-1)
  const { bomByKey, packagingFor, pkgCost, pkgSeries } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging })
  const prevM = addMonths(endMonth, -1)

  // ── Spend: every Purchase line in the period (mapped or not), less what the rules leave out (listed) ──
  let ledgerTotal = 0, lines = 0
  for (const r of packagingRaw) {
    if (!isPurchase(r)) continue
    const m = monthOf(correctedDate(r.date, r.inserted_at, fixAt))
    if (!inRange(m)) continue
    ledgerTotal += Number(r.line_item_gross_total_exc_gst); lines += 1
  }
  const leftOut = [...pkg.reversals.map(x => ({ why: 'Re-books a debit note', ...x })), ...pkg.reviewExcluded.map(x => ({ why: 'Excluded in review', ...x }))].filter(x => inRange(monthOf(x.date)))
  const leftOutValue = leftOut.reduce((a, x) => a + x.value, 0)
  const mappedLines = pkg.lines.filter(l => inRange(l.month))
  const mappedValue = mappedLines.reduce((a, l) => a + l.value, 0)
  const spend = ledgerTotal - leftOutValue
  const spendByMonth = range.map(m => {
    const mp = mappedLines.filter(l => l.month === m).reduce((a, l) => a + l.value, 0)
    let all = 0
    for (const r of packagingRaw) if (isPurchase(r) && monthOf(correctedDate(r.date, r.inserted_at, fixAt)) === m) all += Number(r.line_item_gross_total_exc_gst)
    const lo = leftOut.filter(x => monthOf(x.date) === m).reduce((a, x) => a + x.value, 0)
    return { m, mapped: r2(mp), unmapped: r2(all - lo - mp), leftOut: r2(lo) }
  })

  const vg = vendorGroups(packagingRaw.filter(isPurchase).map(r => [r.vendor_name, r.line_item_gross_total_exc_gst]))
  const vName = v => vg.get(vendorKey(v))?.name || String(v || '').trim() || '(no vendor)'
  const vNames = v => vg.get(vendorKey(v))?.names || [vName(v)]

  // ── Materials: one row per packaging SKU (master + anything bought) ──
  const usedBy = new Map() // pkg key → Set(product code)
  for (const [code, ls] of bomByKey) for (const l of ls) { if (!usedBy.has(l.pkgKey)) usedBy.set(l.pkgKey, new Set()); usedBy.get(l.pkgKey).add(code) }
  const byKeyLines = new Map()
  for (const l of pkg.lines) { if (!byKeyLines.has(l.key)) byKeyLines.set(l.key, []); byKeyLines.get(l.key).push(l) }
  const keys = new Set([...pkgMasterByKey.keys(), ...byKeyLines.keys()])
  const materials = [], trends = {}
  for (const k of keys) {
    const pm = pkgMasterByKey.get(k)
    const all = byKeyLines.get(k) || []
    const per = all.filter(l => inRange(l.month))
    const qty = per.reduce((a, l) => a + l.qty, 0), value = per.reduce((a, l) => a + l.value, 0)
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
      qty: r2(qty), value: r2(value), rate: r4(cur.cost), prevRate: r4(prev.cost), chg: cur.cost != null && prev.cost > 0 ? r4(cur.cost / prev.cost - 1) : null,
      src: srcOf(cur.basis), from: cur.from || null, vendors: [...vend].sort((a, b) => b[1].value - a[1].value).map(([v]) => v), lastBought, usedIn: used ? used.size : 0,
      unit: per.map(l => l.unit).filter(Boolean).at(-1) || null, useMonth: r2(use60 / 2) })
    // Monthly rate (the ledger series as used for COGS; master-only SKUs have no trend). Compact: [[month, rate, basis]].
    const s = pkgSeries.get(k)
    if (s) trends[k] = range.filter(m => s.get(m)).map(m => { const e = s.get(m); return [m, r4(e.rate), e.basis === 'ledger' ? 1 : 0] })
  }
  materials.sort((a, b) => (b.value || 0) - (a.value || 0) || String(a.sku).localeCompare(String(b.sku)))

  // ── Cost by product (end month): one row per product code with a BOM, BOM sets deduplicated ──
  const goods = new Map(overallRows.map(r => [r.k, r]))
  const setId = new Map(), bomSets = []
  const products = []
  let uAll = 0, packW = 0, goodsW = 0, uBom = 0, uGoods = 0, masterUsage = 0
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

  // ── Vendor spend (period, every Purchase line not left out) + same item from 2+ vendors at different rates ──
  const lo = new Set(leftOut.map(x => `${x.date}|${x.voucher}|${x.name}|${x.qty}|${x.value}`))
  const vendorMap = new Map()
  for (const r of packagingRaw) {
    if (!isPurchase(r)) continue
    const date = correctedDate(r.date, r.inserted_at, fixAt)
    if (!inRange(monthOf(date))) continue
    const qty = Number(r.quantity), value = Number(r.line_item_gross_total_exc_gst)
    if (lo.has(`${date}|${String(r.voucher_no || '').trim()}|${String(r.product_name || '').trim()}|${qty}|${value}`)) continue
    const v = vName(r.vendor_name)
    const e = vendorMap.get(v) || { vendor: v, names: vNames(r.vendor_name), value: 0, lines: 0, skus: new Set() }
    e.value += value; e.lines += 1; const { sku } = resolver.resolve(r.product_name, 'packaging'); if (sku) e.skus.add(skuKey(sku))
    vendorMap.set(v, e)
  }
  const vendors = [...vendorMap.values()].map(e => ({ vendor: e.vendor, ...(e.names.length > 1 ? { names: e.names } : {}), value: r2(e.value), share: spend > 0 ? r4(e.value / spend) : null, lines: e.lines, skus: e.skus.size })).sort((a, b) => b.value - a.value)
  const multiVendor = []
  for (const x of materials) {
    const per = (byKeyLines.get(x.k) || []).filter(l => inRange(l.month))
    const vm = new Map()
    for (const l of per) { const n = vName(l.vendor), e = vm.get(n) || { qty: 0, value: 0 }; e.qty += l.qty; e.value += l.value; vm.set(n, e) }
    if (vm.size < 2) continue
    const list = [...vm].map(([vendor, e]) => ({ vendor, ...(vNames(vendor).length > 1 ? { names: vNames(vendor) } : {}), qty: r2(e.qty), rate: r4(e.value / e.qty), value: r2(e.value) })).sort((a, b) => a.rate - b.rate)
    const gap = list[0].rate > 0 ? list.at(-1).rate / list[0].rate - 1 : null
    multiVendor.push({ k: x.k, sku: x.sku, name: x.name, type: x.type, vendors: list, gap: r4(gap), flag: gap != null && gap > VENDOR_GAP, extra: r2(list.reduce((a, v) => a + (v.rate - list[0].rate) * v.qty, 0)) })
  }
  multiVendor.sort((a, b) => (b.extra || 0) - (a.extra || 0))

  const boughtSkus = new Set(mappedLines.map(l => l.key))
  const kpis = {
    spend: r2(spend), spendMapped: r2(mappedValue), spendUnmapped: r2(spend - mappedValue), ledgerTotal: r2(ledgerTotal), ledgerLines: lines, leftOutValue: r2(leftOutValue), leftOutLines: leftOut.length,
    perUnit: uBom > 0 ? r4(packW / uBom) : null, unitsWithBom: uBom, unitsSold: uAll,
    ofGoods: goodsW > 0 ? r4(packOfGoodsNum / goodsW) : null, unitsWithGoods: uGoods,
    skusBought: boughtSkus.size, masterUsage60: r2(masterUsage), masterOnlySkus: masterOnlySkus.size,
  }
  return {
    source: 'packaging', range, startMonth, endMonth, latestDataMonth: lastLedgerDate ? monthOf(lastLedgerDate) : null, lastLedgerDate,
    kpis, spendByMonth, leftOut: leftOut.map(x => ({ why: x.why, date: x.date, vendor: x.vendor, voucher: x.voucher, name: x.name, sku: x.sku || null, qty: x.qty, value: r2(x.value) })),
    materials, trends, products, bomSets, boughtUsed, vendors, multiVendor,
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
