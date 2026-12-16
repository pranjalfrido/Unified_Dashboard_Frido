// Product Cost Analysis: the domestic COGS calculation (docs/PRODUCT_COST_PROMPT.md, Phase 1). Pure functions, no I/O,
// so api/product-cost.js stays a thin loader and src/pnl/productCost.test.js can check every rule on small fixtures.
//
// Rules (approved by Suraj):
//   Lines        voucher type 'Purchase' only, qty > 0. Debit / credit notes and journals are ignored, except that a
//                Purchase re-booking an earlier Debit Note is left out (debitReversals, 2026-12-08).
//   Product rate per SKU per month = Σ value excl. GST ÷ Σ qty (every Tally name mapped to the SKU, all vendors).
//                Month without a purchase → last rate carried forward. Before the first purchase → no cost.
//   Packaging    same weighted rate per packaging SKU from the packaging ledger (carried forward); never bought in the
//                ledger yet → packaging_sku_master.cost_per_unit ("master"); neither → missing. BOM cost override unused.
//   Product packaging = Σ BOM qty_per_unit × packaging SKU cost. No BOM → 0, flagged.
//   Direct exp % from src/config/cogsBands.js on product + packaging; COGS = (product + packaging) × (1 + %).
//   Dates        the purchase-ledger uploader saves every date one day early (IST midnight → UTC). Rows uploaded before
//                the uploader fix (or all rows while there is no fix) are moved +1 day here; stored rows are untouched.
import { bandFor } from '../src/config/cogsBands.js'
import { vendorExclusion } from '../src/config/productCostVendors.js'

// Same normalisation as the October manual build (build_product_cost_v2_TMP.cjs), applied to both sides of the join.
export function normName(s) {
  return String(s || '')
    .replace(/ï¿½|�/g, ' ')
    .toLowerCase()
    .replace(/['’′`]/g, '')
    .replace(/[-_]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/[^a-z0-9-]+/g, '')
    .trim()
}
// SKU key used across the dashboard (api/cogs-context.js, _bq.js): upper case, only A-Z 0-9 and '-'.
export const skuKey = s => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')

export const monthOf = ymd => String(ymd).slice(0, 7)
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
export function monthsBetween(a, b) {
  const out = []
  for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m)
  return out
}
export function addDays(ymd, n) {
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// The stored date, corrected for the uploader's one-day-early save (see the header). fixAt: ISO timestamp from which
// uploads are saved correctly, or null while the uploader is unfixed (every row is corrected).
export function correctedDate(date, insertedAt, fixAt) {
  if (!date) return null
  const d = String(date).slice(0, 10)
  if (fixAt && insertedAt && new Date(insertedAt) >= new Date(fixAt)) return d
  return addDays(d, 1)
}

const isPkgSku = (sku, pkgMasterKeys) => /-PKG$/i.test(sku) || pkgMasterKeys.has(skuKey(sku))

// Tally name → SKU from Frido_Item_Master__productid_sku_mapping (rows with a blank / "not found" SKU dropped).
// kind 'product' prefers a non-packaging SKU when a name maps to two; kind 'packaging' prefers the packaging one.
export function buildResolver(mappingRows, pkgMasterKeys) {
  // Exact (trimmed) name first; the normalised name only when there is no exact row. The sheet holds a few names
  // twice with spelling variants that point at different SKUs, so normalising first would make them ambiguous.
  const exact = new Map(), idx = new Map()
  const add = (m, k, sku) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(sku) }
  for (const r of mappingRows) {
    const sku = String(r.masterskucode || '').trim()
    if (!sku || sku.toLowerCase() === 'not found') continue
    add(exact, String(r.productid || '').trim(), sku)
    add(idx, normName(r.productid), sku)
  }
  const multi = new Map() // name → { skus, chosen by kind }
  const memo = new Map()
  function resolve(name, kind) {
    const mk = `${kind}|${name}`
    if (memo.has(mk)) return memo.get(mk)
    const set = exact.get(String(name || '').trim()) || idx.get(normName(name))
    let out
    if (!set || !set.size) out = { sku: null, reason: 'unmapped' }
    else if (set.size === 1) out = { sku: [...set][0] }
    else {
      const skus = [...set]
      const pick = skus.filter(s => (kind === 'packaging' ? isPkgSku(s, pkgMasterKeys) : !isPkgSku(s, pkgMasterKeys)))
      const sku = pick.length === 1 ? pick[0] : null
      const k = String(name).trim()
      const e = multi.get(k) || { name: k, skus, chosen: {} }
      e.chosen[kind] = sku || 'unresolved (left out)'
      multi.set(k, e)
      out = sku ? { sku, multi: true } : { sku: null, reason: 'ambiguous' }
    }
    memo.set(mk, out)
    return out
  }
  return { resolve, multi }
}

// Keep 'Purchase' lines with qty > 0, correct the date and attach the SKU. Returns { lines, unmapped } where unmapped
// is grouped by Tally name with ₹ value (Purchase lines only).
// Excluded vendors (approved by Suraj, 2026-12-02, changed 2026-12-03): stock bought back from a stockist /
// superstockist at near-selling prices is booked as a Purchase. Not a production cost, so left out of product cost (and
// listed in Gaps). Checked on every calculation: the vendor name says stockist, or the vendor is on the editable list
// in src/config/productCostVendors.js. (The earlier "voucher no starts with FRP" condition was dropped on 2026-12-03:
// FRP… numbering is also used for import duty vouchers, so it doesn't identify buy-backs.)
export const isStockistBuyback = (r, list = null) => vendorExclusion(r.vendor_name, list) != null

// Review & sign-off (2026-12-06): a purchase line's identity for "exclude this line". Built from what Tally sent (ledger,
// corrected date, voucher, Tally name, qty, value) rather than the row id, which changes on every re-upload — so an
// exclusion survives re-uploads, and stops matching (shown as "fixed in Tally?") once Accounts change the line.
export const lineKey = (ledger, date, r) => [ledger, date, String(r.voucher_no || '').trim(), String(r.product_name || '').trim(), Number(r.quantity), Math.round(Number(r.line_item_gross_total_exc_gst) * 100) / 100].join('|')

// Debit-note reversals (Suraj, 2026-12-08): a Purchase line that re-books an earlier Debit Note — same Tally name, same
// vendor (spacing / case ignored), same qty and the same value within 1%, dated on or after the note — is a correction,
// not a new price (live case: Puneri Chappal, Pearl's Oct purchases undoing May's debit notes set the latest rate).
// Each note is matched once, oldest first. Returns Map(raw row → the debit note it reverses).
export const REVERSAL_VALUE_TOL = 0.01
export function debitReversals(raw, fixAt) {
  const k = r => `${normName(r.product_name)}|${normName(r.vendor_name)}|${Math.abs(Number(r.quantity))}`
  const notes = new Map()
  for (const r of raw) {
    if (String(r.voucher_type || '').trim() !== 'Debit Note') continue
    const q = Math.abs(Number(r.quantity)), v = Math.abs(Number(r.line_item_gross_total_exc_gst))
    if (!(q > 0) || !(v > 0)) continue
    const key = k(r)
    if (!notes.has(key)) notes.set(key, [])
    notes.get(key).push({ date: correctedDate(r.date, r.inserted_at, fixAt), voucher: String(r.voucher_no || '').trim(), value: v, used: false })
  }
  const out = new Map()
  if (!notes.size) return out
  for (const list of notes.values()) list.sort((a, b) => (a.date < b.date ? -1 : 1))
  const purchases = raw.filter(r => String(r.voucher_type || '').trim() === 'Purchase' && Number(r.quantity) > 0 && notes.has(k(r)))
    .map(r => ({ r, date: correctedDate(r.date, r.inserted_at, fixAt), value: Number(r.line_item_gross_total_exc_gst) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
  for (const p of purchases) {
    const n = notes.get(k(p.r)).find(x => !x.used && x.date <= p.date && Math.abs(x.value - p.value) <= REVERSAL_VALUE_TOL * x.value)
    if (n) { n.used = true; out.set(p.r, n) }
  }
  return out
}

// reviewExclude: Map(lineKey → adjustment) of lines a reviewer excluded; they are left out like a buy-back and listed in
// reviewExcluded (with the adjustment) for the drill-down. ledger: 'domestic' | 'packaging' (part of the line key).
// Debit-note reversals (debitReversals above) are left out of the rate and listed in `reversals`.
export function prepareLines(raw, resolver, kind, fixAt, { excludeStockist = false, excludedVendors = null, reviewExclude = null, ledger = kind === 'packaging' ? 'packaging' : 'domestic' } = {}) {
  const lines = []
  const unmapped = new Map()
  const excluded = new Map() // voucher → stockist buy-back summary
  const reviewExcluded = []
  const reversals = []
  // A re-booking is left out only when the SKU has another purchase on or before it to carry a rate from; otherwise it
  // is still the best price there is (live: Puneri Chappal sizes bought only through Pearl's re-bookings).
  const matched = debitReversals(raw, fixAt), firstBuy = new Map(), reversed = new Map()
  for (const r of raw) {
    if (matched.has(r) || String(r.voucher_type || '').trim() !== 'Purchase' || !(Number(r.quantity) > 0)) continue
    const { sku } = resolver.resolve(r.product_name, kind)
    if (!sku) continue
    const d = correctedDate(r.date, r.inserted_at, fixAt), k = skuKey(sku)
    if (!firstBuy.has(k) || d < firstBuy.get(k)) firstBuy.set(k, d)
  }
  for (const [r, n] of matched) {
    const { sku } = resolver.resolve(r.product_name, kind), f = sku ? firstBuy.get(skuKey(sku)) : null
    if (f && f <= correctedDate(r.date, r.inserted_at, fixAt)) reversed.set(r, n)
  }
  for (const r of raw) {
    if (String(r.voucher_type || '').trim() !== 'Purchase') continue
    const qty = Number(r.quantity)
    const value = Number(r.line_item_gross_total_exc_gst)
    if (!(qty > 0) || !Number.isFinite(value)) continue
    const date = correctedDate(r.date, r.inserted_at, fixAt)
    const lk = lineKey(ledger, date, r)
    if (reversed.has(r)) {
      const n = reversed.get(r), { sku } = resolver.resolve(r.product_name, kind)
      reversals.push({ ledger, date, vendor: String(r.vendor_name || '').trim() || '(no vendor)', voucher: String(r.voucher_no || '').trim(), name: String(r.product_name || '').trim(), sku: sku || null, qty, value, rate: value / qty, noteDate: n.date, noteVoucher: n.voucher, reason: `Re-books debit note ${n.voucher} of ${n.date}` })
      continue
    }
    if (reviewExclude?.has(lk)) {
      const { sku } = resolver.resolve(r.product_name, kind)
      reviewExcluded.push({ lk, ledger, sku, key: sku ? skuKey(sku) : null, date, month: monthOf(date), name: String(r.product_name || '').trim(), vendor: String(r.vendor_name || '').trim() || '(no vendor)', voucher: String(r.voucher_no || '').trim(), qty, value, adj: reviewExclude.get(lk) })
      continue
    }
    if (excludeStockist && isStockistBuyback(r, excludedVendors)) {
      const k = `${date}|${String(r.voucher_no || '').trim()}`
      const e = excluded.get(k) || { date, vendor: String(r.vendor_name || '').trim(), voucher: String(r.voucher_no || '').trim(), lines: 0, qty: 0, value: 0, reason: vendorExclusion(r.vendor_name, excludedVendors) }
      e.lines += 1; e.qty += qty; e.value += value
      excluded.set(k, e)
      continue
    }
    const { sku, reason } = resolver.resolve(r.product_name, kind)
    if (!sku) {
      const k = String(r.product_name || '').trim()
      const u = unmapped.get(k) || { name: k, reason, value: 0, qty: 0, lines: 0, lastDate: null }
      u.value += value; u.qty += qty; u.lines += 1
      if (!u.lastDate || date > u.lastDate) u.lastDate = date
      unmapped.set(k, u)
      continue
    }
    lines.push({ sku, key: skuKey(sku), date, month: monthOf(date), name: String(r.product_name || '').trim(), vendor: String(r.vendor_name || '').trim() || '(no vendor)', voucher: String(r.voucher_no || '').trim(), qty, value, unit: String(r.unit_of_measure || '').trim() || null, lk, ins: r.inserted_at || null })
  }
  return { lines, unmapped: [...unmapped.values()].sort((a, b) => b.value - a.value), excluded: [...excluded.values()].sort((a, b) => (a.date < b.date ? 1 : -1)), reviewExcluded, reversals: reversals.sort((a, b) => (a.date < b.date ? 1 : -1)) }
}

// Rate overrides (review & sign-off): { id, rate, from_month, to_month, created_at } per SKU key. Active from from_month
// to to_month, or — no to_month — until a NEW purchase takes over: a month from from_month on with a purchase line
// uploaded after the override was saved. Purchases already uploaded when it was saved never end it (they are usually the
// wrong bookings being corrected — checked on live data 6 Dec: the Cozy Classic box's pillow bookings). The latest-created
// override wins when two overlap. bought: Map(month → latest upload time of that month's purchases).
export function overrideAt(list, m, bought) {
  if (!list?.length) return null
  let best = null
  for (const o of list) {
    if (m < o.from_month) continue
    if (o.to_month) { if (m > o.to_month) continue }
    else if ([...(bought || new Map())].some(([b, ins]) => b >= o.from_month && b <= m && ins && o.created_at && String(ins) > String(o.created_at))) continue
    if (!best || String(o.created_at || '') > String(best.created_at || '')) best = o
  }
  return best
}
const boughtOf = byMonth => new Map([...(byMonth || new Map())].filter(([, e]) => e.qty > 0).map(([m, e]) => [m, e.lastIns || null]))

// Single purchase lines whose rate is more than 2× or under half the median rate of all the SKU's lines (3+ lines).
// Not excluded (that would hide real price changes): listed in Gaps so a typing error or a wrong mapping can be fixed.
export function rateOutliers(lines, hi = 2, lo = 0.5) {
  const bySku = new Map()
  for (const l of lines) { if (!bySku.has(l.key)) bySku.set(l.key, []); bySku.get(l.key).push(l) }
  const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }
  const out = []
  for (const list of bySku.values()) {
    if (list.length < 3) continue
    const usual = med(list.map(o => o.value / o.qty))
    for (const l of list) {
      const rate = l.value / l.qty, ratio = usual > 0 ? rate / usual : null
      if (ratio != null && (ratio > hi || ratio < lo)) out.push({ date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, sku: l.sku, qty: l.qty, rate, usualRate: usual, ratio })
    }
  }
  return out.sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio)))
}

// Per key per month: { qty, value, vendors: Map(vendor → { qty, value }) }.
export function monthly(lines) {
  const by = new Map()
  for (const l of lines) {
    if (!by.has(l.key)) by.set(l.key, new Map())
    const m = by.get(l.key)
    const e = m.get(l.month) || { qty: 0, value: 0, vendors: new Map(), lastDate: null }
    e.qty += l.qty; e.value += l.value
    const v = e.vendors.get(l.vendor) || { qty: 0, value: 0 }
    v.qty += l.qty; v.value += l.value
    e.vendors.set(l.vendor, v)
    if (!e.lastDate || l.date > e.lastDate) e.lastDate = l.date
    if (l.ins && (!e.lastIns || l.ins > e.lastIns)) e.lastIns = l.ins
    m.set(l.month, e)
  }
  return by
}

// Weighted rate per month with carry-forward. Returns Map(month → { rate, basis: 'ledger'|'carried', from, qty, value, vendors })
// for every month from the first purchase to lastMonth.
export function rateSeries(byMonth, lastMonth) {
  const out = new Map()
  const first = [...byMonth.keys()].sort()[0]
  if (!first) return out
  let carry = null
  for (const m of monthsBetween(first, lastMonth > first ? lastMonth : first)) {
    const e = byMonth.get(m)
    if (e && e.qty > 0) {
      carry = { rate: e.value / e.qty, from: m, vendors: e.vendors }
      out.set(m, { rate: carry.rate, basis: 'ledger', from: m, qty: e.qty, value: e.value, vendors: e.vendors })
    } else if (carry) {
      out.set(m, { rate: carry.rate, basis: 'carried', from: carry.from, qty: 0, value: 0, vendors: carry.vendors })
    }
  }
  return out
}

export const toNum = v => {
  if (v == null || v === '') return null
  const n = Number(String(v).replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : null
}

// Current Tally rate per packaging SKU (key = skuKey): the weighted rate of the latest month it was bought, carried
// forward, so the same rate packagingContext gives for the latest month. The Packaging BOM page uses it (through
// /api/packaging-products?rates=1) so its per-line cost and total match Product Cost; the page then falls back to the
// master cost exactly as pkgCost does. asOf = the latest month in the packaging ledger.
export function latestPackagingRates({ packagingRaw, mapping, pkgMaster, fixAt = null }) {
  const pkgKeys = new Set(pkgMaster.map(p => skuKey(p.packaging_sku)))
  const { lines } = prepareLines(packagingRaw, buildResolver(mapping, pkgKeys), 'packaging', fixAt)
  const asOf = lines.map(l => l.month).sort().at(-1) || null
  const rates = {}
  for (const [key, byMonth] of monthly(lines)) {
    const s = rateSeries(byMonth, asOf).get(asOf)
    if (s) rates[key] = { rate: s.rate, from: s.from }
  }
  return { asOf, rates }
}

const BASIS_RANK = { ledger: 0, override: 1, carried: 1, master: 2, missing: 3 }

// Packaging cost per product SKU per month, shared by every source (domestic, import, overall):
// Σ BOM qty_per_unit × packaging SKU cost (packaging ledger rate, carried forward; else master cost; else missing).
// overrides: Map(packaging SKU key → [rate override]) set in review — it wins over the ledger and the master.
export function packagingContext({ pkgLines, pkgMasterByKey, bom, lastMonth, overrides = null }) {
  const pkgMonthly = monthly(pkgLines)
  const pkgSeries = new Map([...pkgMonthly].map(([k, m]) => [k, rateSeries(m, lastMonth)]))
  function pkgCost(key, month) {
    const o = overrides?.get(key) ? overrideAt(overrides.get(key), month, boughtOf(pkgMonthly.get(key))) : null
    if (o) return { cost: Number(o.rate), basis: 'override', from: o.from_month, adjId: o.id }
    const s = pkgSeries.get(key)?.get(month)
    if (s) return { cost: s.rate, basis: s.basis, from: s.from }
    const master = toNum(pkgMasterByKey.get(key)?.cost_per_unit)
    if (master != null) return { cost: master, basis: 'master', from: null }
    return { cost: null, basis: 'missing', from: null }
  }
  const bomByKey = new Map()
  for (const b of bom) {
    const k = skuKey(b.product_code)
    if (!k) continue
    if (!bomByKey.has(k)) bomByKey.set(k, [])
    bomByKey.get(k).push({ pkgSku: String(b.packaging_sku || '').trim(), pkgKey: skuKey(b.packaging_sku), qty: Number(b.qty_per_unit) || 0 })
  }
  function packagingFor(key, month) {
    const lines = bomByKey.get(key)
    if (!lines || !lines.length) return { cost: 0, basis: 'noBom', lines: [] }
    let cost = 0, worst = 'ledger'
    const detail = lines.map(l => {
      const c = pkgCost(l.pkgKey, month)
      if (c.cost != null) cost += c.cost * l.qty
      if (BASIS_RANK[c.basis] > BASIS_RANK[worst]) worst = c.basis
      const pm = pkgMasterByKey.get(l.pkgKey)
      return { pkgSku: l.pkgSku, pkgKey: l.pkgKey, name: pm?.packaging_name || null, type: pm?.packaging_type || null, qty: l.qty, cost: c.cost, basis: c.basis, from: c.from, ...(c.adjId ? { adjId: c.adjId } : {}) }
    })
    return { cost, basis: worst, lines: detail }
  }
  // pkgCost: the per-packaging-SKU cost lookup above, also used by the Packaging tab (api/_packagingTab.js) — one rate logic.
  return { pkgSeries, bomByKey, packagingFor, pkgCost }
}

// Booking checks for Data health (approved by Suraj 2026-12-06, after the wrong-booking audit): purchases booked in the
// wrong ledger or unit, and packaging costs that can't be right. Nothing is excluded or corrected — the lists only show
// where to fix (Tally re-booking by Accounts, the SKU mapping sheet, the packaging master or the BOM).
//   productAsPackaging  packaging-ledger lines whose Tally name maps to a product SKU (e.g. finished pillows)
//   packagingAsProduct  domestic-ledger lines that map to a packaging SKU or are named box / carton / packaging…
//   pkgOddRate          packaging lines at > 2× / < ½ the SKU's usual rate, or bought per Kg / Roll / Box / Set
//                       (Product Cost reads that rate as the cost of ONE item)
//   pkgMixedItems       one packaging SKU fed by Tally names whose rates are more than 1.5× apart (two items, one code)
//   pkgMasterOnly       BOM packaging with no Tally purchase priced from the master at ≥ ₹40, flagged when the cost equals
//                       the purchase rate of a product that uses it (a product price copied in as a box cost)
//   pkgHighShare        product SKUs whose packaging is more than 30% of the goods rate (wrong box / pouch / goods rate)
export const PKG_WORDS = /\b(box|boxes|carton|cartons|packag\w*|packing|mailer|polybag|poly bag|corrugat\w*|thermocol|epe|bubble|stretch film|bopp|label|labels|lable|sticker|stickers|pouch)\b/i
export const BULK_UNITS = /^(kg|kgs|rol|roll|rolls|box|boxes|set|sets|bundle|bundles|mtr|meter|meters)$/i
export const HIGH_SHARE = 0.3
export const MASTER_ONLY_MIN = 40
export function bookingChecks({ pkgLines, domLines, pkgMasterByKey, pkgSeries, bomByKey, packagingFor, rateAt, itemMaster, sales60, month }) {
  const keys = new Set(pkgMasterByKey.keys())
  const r2 = x => Math.round(x * 100) / 100
  const group = (lines, extra) => {
    const m = new Map()
    for (const l of lines) {
      // mapsTo (not sku): the Tally name is the item here, so lists title the row by it.
      const e = m.get(l.name) || { name: l.name, mapsTo: l.sku, vendors: new Set(), qty: 0, value: 0, lastDate: null, ...extra(l) }
      e.vendors.add(l.vendor); e.qty += l.qty; e.value += l.value; if (!e.lastDate || l.date > e.lastDate) e.lastDate = l.date
      m.set(l.name, e)
    }
    return [...m.values()].map(e => ({ ...e, vendors: [...e.vendors].join(', '), vendor: [...e.vendors][0], value: r2(e.value) })).sort((a, b) => b.value - a.value)
  }
  const productAsPackaging = group(pkgLines.filter(l => !isPkgSku(l.sku, keys)), l => {
    const im = itemMaster.get(l.key) || {}
    return { sub: im.sub_category || null, cat: im.category || null, reason: `Maps to product SKU ${l.sku}` }
  })
  const packagingAsProduct = group(domLines.filter(l => isPkgSku(l.sku, keys) || PKG_WORDS.test(l.name)), l => ({
    reason: isPkgSku(l.sku, keys) ? `Maps to packaging SKU ${l.sku}` : `Name looks like packaging (maps to ${l.sku})`,
  }))
  const pkgOnly = pkgLines.filter(l => isPkgSku(l.sku, keys))
  const pkgOddRate = rateOutliers(pkgOnly).map(o => ({ ...o, pkgSku: o.sku, reason: `${o.ratio.toFixed(1)}× the usual rate` }))
  const bulk = new Map()
  for (const l of pkgOnly) {
    if (!l.unit || !BULK_UNITS.test(l.unit)) continue
    const k = `${l.name}|${l.unit}`
    const e = bulk.get(k) || { date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, sku: l.sku, pkgSku: l.sku, unit: l.unit, qty: 0, value: 0 }
    e.qty += l.qty; e.value += l.value; if (l.date > e.date) Object.assign(e, { date: l.date, vendor: l.vendor, voucher: l.voucher })
    bulk.set(k, e)
  }
  for (const e of bulk.values()) pkgOddRate.push({ ...e, rate: e.value / e.qty, usualRate: null, ratio: null, reason: `Bought per ${e.unit} — read as the cost of one item` })
  pkgOddRate.sort((a, b) => b.rate * b.qty - a.rate * a.qty)

  const byName = new Map()
  for (const l of pkgOnly) {
    const m = byName.get(l.key) || new Map()
    const e = m.get(l.name) || { qty: 0, value: 0, last: null }
    e.qty += l.qty; e.value += l.value; if (!e.last || l.month > e.last) e.last = l.month
    m.set(l.name, e); byName.set(l.key, m)
  }
  const pkgMixedItems = []
  for (const [k, m] of byName) {
    if (m.size < 2) continue
    const names = [...m].map(([name, e]) => ({ name, rate: r2(e.value / e.qty), qty: e.qty, last: e.last })).sort((a, b) => a.rate - b.rate)
    const ratio = names.at(-1).rate / names[0].rate
    if (ratio > 1.5) pkgMixedItems.push({ pkgSku: pkgMasterByKey.get(k)?.packaging_sku || pkgOnly.find(l => l.key === k)?.sku || k, name: pkgMasterByKey.get(k)?.packaging_name || null, ratio: r2(ratio), names, reason: names.map(n => `${n.name} ₹${n.rate}`).join(' · ') })
  }
  pkgMixedItems.sort((a, b) => b.ratio - a.ratio)

  const pkgMasterOnly = []
  const usersOf = new Map()
  for (const [code, lines] of bomByKey) for (const l of lines) { if (!usersOf.has(l.pkgKey)) usersOf.set(l.pkgKey, new Set()); usersOf.get(l.pkgKey).add(code) }
  for (const [pk, codes] of usersOf) {
    if (pkgSeries.get(pk)?.get(month)) continue
    const pm = pkgMasterByKey.get(pk), cost = toNum(pm?.cost_per_unit)
    if (cost == null || cost < MASTER_ONLY_MIN) continue
    let units60 = 0; const subs = new Set(); const same = []
    for (const c of codes) {
      units60 += sales60.get(c)?.qty || 0
      const im = itemMaster.get(c); if (im?.sub_category) subs.add(im.sub_category)
      const g = rateAt(c, month); if (g && Math.abs(g - cost) / cost < 0.005) same.push(im?.sku || c)
    }
    pkgMasterOnly.push({ pkgSku: pm.packaging_sku, name: pm.packaging_name || null, cost, codes: codes.size, units60, subs: [...subs].join(', '), samePriceAs: same.slice(0, 3).join(', ') || null,
      reason: same.length ? `Equals the purchase rate of ${same[0]} — a product price, not a box` : 'No Tally purchase — master cost used as is' })
  }
  pkgMasterOnly.sort((a, b) => (!!b.samePriceAs - !!a.samePriceAs) || b.cost * b.units60 - a.cost * a.units60)

  const pkgHighShare = []
  for (const code of bomByKey.keys()) {
    const goods = rateAt(code, month); if (!(goods > 0)) continue
    const p = packagingFor(code, month)
    if (!(p.cost > HIGH_SHARE * goods)) continue
    const im = itemMaster.get(code) || {}, s = sales60.get(code)
    const top = [...p.lines].filter(l => l.cost != null).sort((a, b) => b.cost * b.qty - a.cost * a.qty)[0]
    pkgHighShare.push({ sku: im.sku || code, sub: im.sub_category || null, cat: im.category || null, goods: r2(goods), pack: r2(p.cost), share: p.cost / goods, revenue60: s?.revenue || 0, units60: s?.qty || 0,
      lines: p.lines.map(l => `${l.pkgSku} ×${l.qty} @ ${l.cost == null ? '—' : `₹${r2(l.cost)}`} (${l.basis})`).join('; '),
      reason: `Packaging ${Math.round(p.cost / goods * 100)}% of goods${top ? ` · biggest: ${top.pkgSku} ₹${r2(top.cost * top.qty)}` : ''}` })
  }
  pkgHighShare.sort((a, b) => b.revenue60 - a.revenue60)
  return { productAsPackaging, packagingAsProduct, pkgOddRate, pkgMixedItems, pkgMasterOnly, pkgHighShare }
}

// COGS for one unit: band % picked on goods + packaging and applied to goods + packaging only (never to duty,
// freight or CHA). extras = import duty + freight + CHA per unit (0 for domestic).
export function cogsOf(goods, extras, pack) {
  const base = goods + pack
  const band = bandFor(base)
  const dexp = band ? base * band.pct : 0
  return { band: band ? band.pct : null, dexp, cogs: base + extras + dexp }
}

// The full domestic calculation. Returns rows for the requested months plus everything the page's sections need.
// adj (review & sign-off, api/_pcReview.js adjFrom): { exclude: Map(lineKey → adj), product: Map(key → [override]),
// packaging: Map(key → [override]) }. Excluded lines are left out; overrides replace the product / packaging rate.
export function computeDomestic({ domesticRaw, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current, startMonth, endMonth, fixAt = null, excludedVendors = null, adj = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map(p => [skuKey(p.packaging_sku), p]))
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()))
  const dom = prepareLines(domesticRaw, resolver, 'product', fixAt, { excludeStockist: true, excludedVendors, reviewExclude: adj?.exclude })
  const pkg = prepareLines(packagingRaw, resolver, 'packaging', fixAt, { reviewExclude: adj?.exclude })

  const dataMonths = [...dom.lines, ...pkg.lines].map(l => l.month).sort()
  const latestDataMonth = dom.lines.map(l => l.month).sort().at(-1) || null
  const lastMonth = [endMonth, dataMonths.at(-1)].filter(Boolean).sort().at(-1)
  const range = startMonth && endMonth ? monthsBetween(startMonth, endMonth) : []
  // Data coverage: the last (corrected) date in the domestic ledger, any voucher type. The latest data month is
  // partial when its data ends before month-end; months after it have no purchase data at all. Earlier months are
  // complete (later data exists).
  let lastDataDate = null
  for (const r of domesticRaw) { const d = correctedDate(r.date, r.inserted_at, fixAt); if (d && (!lastDataDate || d > lastDataDate)) lastDataDate = d }
  const monthEnd = ym => addDays(`${addMonths(ym, 1)}-01`, -1)
  const coverage = {}
  for (const m of range) {
    if (!lastDataDate || m > monthOf(lastDataDate)) coverage[m] = { partial: true, noData: true, lastDate: lastDataDate }
    else if (m === monthOf(lastDataDate) && lastDataDate < monthEnd(m)) coverage[m] = { partial: true, noData: false, lastDate: lastDataDate }
    else coverage[m] = { partial: false }
  }
  const latestCompleteMonth = lastDataDate ? (lastDataDate < monthEnd(monthOf(lastDataDate)) ? addMonths(monthOf(lastDataDate), -1) : monthOf(lastDataDate)) : null

  const { pkgSeries, bomByKey, packagingFor } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging })

  // Product rate series + COGS per SKU per month.
  const domMonthly = monthly(dom.lines)
  const skuName = new Map()
  for (const l of dom.lines) if (!skuName.has(l.key)) skuName.set(l.key, l.sku)
  const curByKeyMonth = new Map()
  for (const c of current || []) curByKeyMonth.set(`${skuKey(c.sku)}|${monthOf(c.month)}`, { cogs: Number(c.cogs), source: c.cogs_source })

  const cogsAt = new Map() // key|month → row (all months, for prev-month lookups and trends)
  for (const [key, byMonth] of domMonthly) {
    const series = rateSeries(byMonth, lastMonth)
    const im = itemMaster.get(key) || {}
    const ovr = adj?.product?.get(key), bought = ovr ? boughtOf(byMonth) : null
    for (const [m, s0] of series) {
      const o = ovr ? overrideAt(ovr, m, bought) : null
      const s = o ? { ...s0, rate: Number(o.rate), basis: 'override', from: o.from_month, adjId: o.id } : s0
      const p = packagingFor(key, m)
      const base = s.rate + p.cost
      const band = bandFor(base)
      const dexp = band ? base * band.pct : 0
      const vendors = [...s.vendors].sort((a, b) => b[1].value - a[1].value)
      cogsAt.set(`${key}|${m}`, {
        sku: skuName.get(key), key, name: im.name || null, cat: im.category || null, sub: im.sub_category || null, m,
        qty: s.qty, spend: s.value, rate: s.rate, rateBasis: s.basis, rateFrom: s.from, ...(o ? { ledgerRate: s0.rate, adjId: o.id } : {}),
        pack: p.cost, packBasis: p.basis, base, bandPct: band ? band.pct : null, dexp, cogs: base + dexp,
        vendor: vendors[0]?.[0] || null, vendors: vendors.map(v => v[0]),
      })
    }
  }

  // Lean month rows (the SKU's name / category / sales go once into `skus`, keeping the response well under 4.5 MB).
  const r4 = x => (x == null ? null : Math.round(x * 10000) / 10000)
  const rows = [], skus = {}
  for (const r of cogsAt.values()) {
    if (!range.includes(r.m)) continue
    const prev = cogsAt.get(`${r.key}|${addMonths(r.m, -1)}`)
    const cur = curByKeyMonth.get(`${r.key}|${r.m}`)
    if (!skus[r.key]) {
      const s = sales60.get(r.key)
      skus[r.key] = { sku: r.sku, name: r.name, cat: r.cat, sub: r.sub, rev60: s ? Math.round(s.revenue) : 0, qty60: s ? s.qty : 0, rev30: s ? Math.round(s.revenue30 || 0) : 0, qty30: s ? s.qty30 || 0 : 0 }
    }
    rows.push({ k: r.key, m: r.m, qty: r.qty, spend: Math.round(r.spend), rate: r4(r.rate), rb: r.rateBasis, rf: r.rateFrom, ...(r.adjId ? { lr: r4(r.ledgerRate) } : {}),
      pack: r4(r.pack), pb: r.packBasis, band: r.bandPct, dexp: r4(r.dexp), cogs: r4(r.cogs), vendor: r.vendor, nv: r.vendors.length,
      prev: prev ? r4(prev.cogs) : null, prevRate: prev ? r4(prev.rate) : null, prevPack: prev ? r4(prev.pack) : null, prevBand: prev ? prev.bandPct : null, prevVendor: prev ? prev.vendor : null,
      cur: cur ? r4(cur.cogs) : null, curSrc: cur ? cur.source : null })
  }
  rows.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1))

  // Spend per month: mapped vs unmapped (Purchase lines only), for KPIs and the source mix.
  const spend = new Map(range.map(m => [m, { mapped: 0, unmapped: 0, excluded: 0, skus: new Set() }]))
  for (const l of dom.lines) { const s = spend.get(l.month); if (s) { s.mapped += l.value; s.skus.add(l.key) } }
  for (const r of domesticRaw) {
    if (String(r.voucher_type || '').trim() !== 'Purchase' || !(Number(r.quantity) > 0)) continue
    const m = monthOf(correctedDate(r.date, r.inserted_at, fixAt))
    const s = spend.get(m)
    if (!s) continue
    if (isStockistBuyback(r, excludedVendors)) s.excluded += Number(r.line_item_gross_total_exc_gst) || 0
    else if (!resolver.resolve(r.product_name, 'product').sku) s.unmapped += Number(r.line_item_gross_total_exc_gst) || 0
  }
  const spendByMonth = range.map(m => ({ m, domestic: spend.get(m).mapped, unmappedDomestic: spend.get(m).unmapped, excludedDomestic: spend.get(m).excluded, skus: spend.get(m).skus.size }))

  // Vendor analysis over the requested range (domestic purchase lines).
  const vend = new Map(), skuVend = new Map()
  for (const l of dom.lines) {
    if (!range.includes(l.month)) continue
    const v = vend.get(l.vendor) || { vendor: l.vendor, spend: 0, skus: new Set(), lastDate: null }
    v.spend += l.value; v.skus.add(l.key); if (!v.lastDate || l.date > v.lastDate) v.lastDate = l.date
    vend.set(l.vendor, v)
    if (!skuVend.has(l.key)) skuVend.set(l.key, new Map())
    const sv = skuVend.get(l.key).get(l.vendor) || { qty: 0, value: 0 }
    sv.qty += l.qty; sv.value += l.value
    skuVend.get(l.key).set(l.vendor, sv)
  }
  const vendors = [...vend.values()].map(v => ({ vendor: v.vendor, spend: v.spend, skus: v.skus.size, lastDate: v.lastDate })).sort((a, b) => b.spend - a.spend)
  const multiVendor = [], singleVendor = []
  for (const [key, vm] of skuVend) {
    const list = [...vm].map(([vendor, x]) => ({ vendor, qty: x.qty, spend: x.value, rate: x.value / x.qty })).sort((a, b) => a.rate - b.rate)
    const total = list.reduce((a, x) => a + x.spend, 0)
    const im = itemMaster.get(key) || {}
    const base = { sku: skuName.get(key), key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, spend: total }
    if (list.length > 1) {
      const best = list[0].rate
      multiVendor.push({ ...base, vendors: list.map(x => ({ ...x, gapPct: best > 0 ? (x.rate - best) / best : null })), saving: list.reduce((a, x) => a + (x.rate - best) * x.qty, 0) })
    } else singleVendor.push({ ...base, vendor: list[0].vendor, rate: list[0].rate })
  }
  multiVendor.sort((a, b) => b.saving - a.saving)
  singleVendor.sort((a, b) => b.spend - a.spend)

  // Packaging: top items by spend over the range (mapped and unmapped Tally names).
  const pkgItems = new Map()
  for (const r of packagingRaw) {
    if (String(r.voucher_type || '').trim() !== 'Purchase' || !(Number(r.quantity) > 0)) continue
    const m = monthOf(correctedDate(r.date, r.inserted_at, fixAt))
    if (!range.includes(m)) continue
    const sku = resolver.resolve(r.product_name, 'packaging').sku
    const k = sku ? skuKey(sku) : `name:${String(r.product_name).trim()}`
    const e = pkgItems.get(k) || { pkgSku: sku, name: sku ? (pkgMasterByKey.get(skuKey(sku))?.packaging_name || String(r.product_name).trim()) : String(r.product_name).trim(), type: sku ? pkgMasterByKey.get(skuKey(sku))?.packaging_type || null : null, spend: 0, qty: 0 }
    e.spend += Number(r.line_item_gross_total_exc_gst) || 0; e.qty += Number(r.quantity) || 0
    pkgItems.set(k, e)
  }
  const packagingTop = [...pkgItems.values()].map(e => ({ ...e, rate: e.qty > 0 ? e.spend / e.qty : null })).sort((a, b) => b.spend - a.spend).slice(0, 25)

  // BOM coverage: product SKUs costed in the range, and SKUs sold in the last 60 days, with / without a BOM.
  const coverageKeys = new Set([...rows.map(r => r.k), ...[...sales60.keys()]])
  const bomCoverage = [...coverageKeys].map(key => {
    const im = itemMaster.get(key) || {}
    const s = sales60.get(key)
    return { sku: im.sku || skuName.get(key) || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, hasBom: bomByKey.has(key), revenue60: s?.revenue || 0, qty60: s?.qty || 0 }
  }).filter(x => x.cat !== 'Packaging').sort((a, b) => b.revenue60 - a.revenue60)

  // Gaps.
  const costedKeys = new Set([...cogsAt.values()].filter(r => r.m === endMonth).map(r => r.key))
  const soldNoCost = [...sales60].filter(([key, s]) => !costedKeys.has(key) && s.revenue > 0).map(([key, s]) => {
    const im = itemMaster.get(key) || {}
    return { sku: im.sku || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, revenue60: s.revenue, qty60: s.qty, current: curByKeyMonth.get(`${key}|${endMonth}`)?.cogs ?? null }
  }).filter(x => x.cat !== 'Packaging').sort((a, b) => b.revenue60 - a.revenue60)
  const boughtPkg = new Map()
  for (const l of pkg.lines) { const e = boughtPkg.get(l.key) || { pkgSku: l.sku, spend: 0, names: new Set() }; e.spend += l.value; e.names.add(l.name); boughtPkg.set(l.key, e) }
  const pkgNotInMaster = [...boughtPkg].filter(([k]) => !pkgMasterByKey.has(k)).map(([, e]) => ({ pkgSku: e.pkgSku, spend: e.spend, tallyNames: [...e.names].join(' | ') })).sort((a, b) => b.spend - a.spend)
  const bomPkgKeys = new Set([...bomByKey.values()].flat().map(l => l.pkgKey))
  const pkgNoCost = [...new Set([...bomPkgKeys, ...pkgMasterByKey.keys()])].filter(k => !pkgSeries.has(k) && toNum(pkgMasterByKey.get(k)?.cost_per_unit) == null).map(k => {
    const pm = pkgMasterByKey.get(k)
    return { pkgSku: pm?.packaging_sku || k, name: pm?.packaging_name || null, type: pm?.packaging_type || null, inBom: bomPkgKeys.has(k), inMaster: !!pm }
  }).sort((a, b) => (b.inBom - a.inBom) || String(a.pkgSku).localeCompare(String(b.pkgSku)))

  return {
    rows, skus, range, latestDataMonth, latestCompleteMonth, lastDataDate, coverage, spendByMonth,
    vendors, multiVendor, singleVendor: singleVendor.slice(0, 200),
    packagingTop, bomCoverage: bomCoverage.slice(0, 500),
    // Product SKUs sold in the last 60 days (revenue > 0) and how many of them have a packaging BOM.
    bomSold: { sold: bomCoverage.filter(x => x.revenue60 > 0).length, withBom: bomCoverage.filter(x => x.revenue60 > 0 && x.hasBom).length,
      revenue: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 ? x.revenue60 : 0), 0), revenueWithBom: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 && x.hasBom ? x.revenue60 : 0), 0) },
    // Display only: how many SKUs have a single vendor and their spend (the list itself is cut at 200).
    singleVendorTotal: { n: singleVendor.length, spend: singleVendor.reduce((a, x) => a + x.spend, 0) },
    gaps: {
      unmappedDomestic: dom.unmapped, unmappedPackaging: pkg.unmapped, soldNoCost, noBom: bomCoverage.filter(x => !x.hasBom && x.revenue60 > 0),
      pkgNotInMaster, pkgNoCost, multiSku: [...resolver.multi.values()],
      stockistExcluded: dom.excluded, excludedByVendor: byVendor(dom.excluded), rateOutliers: rateOutliers(dom.lines),
      debitReversals: [...dom.reversals, ...pkg.reversals],
      ...bookingChecks({ pkgLines: pkg.lines, domLines: dom.lines, pkgMasterByKey, pkgSeries, bomByKey, packagingFor,
        rateAt: (key, m) => cogsAt.get(`${key}|${m}`)?.rate ?? null, itemMaster, sales60, month: endMonth }),
    },
    // Internals for the per-SKU detail call (not sent in the summary).
    _detail: { domLines: dom.lines, pkgLines: pkg.lines, reviewExcluded: [...dom.reviewExcluded, ...pkg.reviewExcluded], cogsAt, packagingFor, domMonthly, skuName, lastMonth, resolver, bomByKey, curByKeyMonth },
  }
}

// Excluded vouchers summed per vendor (₹, vouchers, lines, last date).
function byVendor(excluded) {
  const m = new Map()
  for (const e of excluded) {
    const v = m.get(e.vendor) || { vendor: e.vendor, reason: e.reason, vouchers: 0, lines: 0, qty: 0, value: 0, lastDate: null }
    v.vouchers += 1; v.lines += e.lines; v.qty += e.qty; v.value += e.value; if (!v.lastDate || e.date > v.lastDate) v.lastDate = e.date
    m.set(e.vendor, v)
  }
  return [...m.values()].sort((a, b) => b.value - a.value)
}

// Drill-down for one SKU: the month's purchase lines, BOM lines with cost and source, and a 6-month trend.
export function detailFor(calc, sku, month) {
  const key = skuKey(sku)
  const { domLines, pkgLines = [], reviewExcluded = [], cogsAt, packagingFor } = calc._detail
  const out = l => ({ date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, qty: l.qty, rate: l.value / l.qty, value: l.value, lk: l.lk })
  const lines = domLines.filter(l => l.key === key && l.month === month).map(out).sort((a, b) => (a.date < b.date ? -1 : 1))
  const row = cogsAt.get(`${key}|${month}`) || null
  const sourceMonth = row && row.rateBasis === 'carried' ? row.rateFrom : null
  const sourceLines = sourceMonth ? domLines.filter(l => l.key === key && l.month === sourceMonth).map(out) : []
  const trend = monthsBetween(addMonths(month, -5), month).map(m => {
    const r = cogsAt.get(`${key}|${m}`)
    return r ? { m, product: r.rate, extras: 0, packaging: r.pack, dexp: r.dexp, cogs: r.cogs, basis: r.rateBasis } : { m, product: null, extras: null, packaging: null, dexp: null, cogs: null, basis: 'none' }
  })
  const bom = packagingFor(key, month).lines
  return { sku, month, row, lines, sourceMonth, sourceLines, bom, trend, ...reviewLinesFor({ key, month, bom, pkgLines, reviewExcluded }) }
}

// Review & sign-off: lines a reviewer excluded for this SKU (product lines and its BOM's packaging lines, the month and the
// months its rates are carried from), and the packaging purchase lines behind each BOM rate, so one can be excluded.
export function reviewLinesFor({ key, month, bom, pkgLines, reviewExcluded }) {
  const pkgKeys = new Map(bom.map(b => [b.pkgKey || skuKey(b.pkgSku), b]))
  const pkgMonthOf = b => (b.basis === 'ledger' ? month : b.basis === 'carried' ? b.from : null)
  const pkgPurchase = []
  for (const [pk, b] of pkgKeys) {
    const m = pkgMonthOf(b)
    if (!m) continue
    for (const l of pkgLines) if (l.key === pk && l.month === m) pkgPurchase.push({ pkgSku: b.pkgSku, date: l.date, vendor: l.vendor, voucher: l.voucher, name: l.name, qty: l.qty, rate: l.value / l.qty, value: l.value, lk: l.lk, unit: l.unit })
  }
  const excludedLines = reviewExcluded.filter(l => l.key === key || pkgKeys.has(l.key))
    .map(l => ({ ledger: l.ledger, sku: l.sku, date: l.date, month: l.month, vendor: l.vendor, voucher: l.voucher, name: l.name, qty: l.qty, rate: l.value / l.qty, value: l.value, lk: l.lk, adj: l.adj }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  return { pkgPurchase: pkgPurchase.sort((a, b) => (a.pkgSku < b.pkgSku ? -1 : a.date < b.date ? -1 : 1)), excludedLines }
}
