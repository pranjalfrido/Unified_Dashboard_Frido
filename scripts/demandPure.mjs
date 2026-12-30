// Pure (no I/O, no BigQuery) parts of scripts/generate-demand-plan.mjs, split out so they can be unit-tested (src/demand/generator.test.js).
export const DAY = 86400000

// ---------- maths ----------
export const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0)
export const std = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) }
export const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo) }
export const trimmed = (a, tr) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const k = Math.floor(s.length * tr); const m = s.slice(k, s.length - k); return mean(m.length ? m : s) }

// ---------- day typing ----------
// Calendar mask of sale-event days (1 = a sale-window day), from a Set of ISO dates.
export function saleMask(saleSet, dateAt, nDays) {
  const m = new Uint8Array(nDays)
  for (let i = 0; i < nDays; i++) if (saleSet.has(dateAt(i))) m[i] = 1
  return m
}
// Day types of one SKU from its daily demand and in-stock flags (both indexed by calendar day).
//   elig = in stock OR sold that day (counts for rates)   zero = no stock   swo = sold while out of stock (pre-order / backlog)
// Days before the first sale are not typed. Sale-window days stay "eligible" here; the rate windows drop them with isSale.
export function dayTypes(daily, ins, firstSaleIdx, nDays) {
  const startIdx = firstSaleIdx == null ? nDays : Math.max(0, firstSaleIdx)
  const elig = new Uint8Array(nDays), zero = new Uint8Array(nDays), swo = new Uint8Array(nDays)
  for (let i = startIdx; i < nDays; i++) {
    const stocked = ins ? ins[i] === 1 : false
    if (!stocked) { zero[i] = 1; if (daily[i] > 0) swo[i] = 1 }
    if (stocked || daily[i] > 0) elig[i] = 1
  }
  return { elig, zero, swo, startIdx }
}
// Single-day label (same vocabulary as src/demand/rates.js typeDay).
export const dayLabel = (i, { elig, zero, swo }, isSale) => (isSale && isSale[i] ? 'sale' : swo[i] ? 'soldOos' : zero[i] ? 'oos' : elig[i] ? 'instock' : 'pre')
// Eligible, non-sale day indices (ascending) from the first sale on.
export function rateDayIdx(elig, isSale, startIdx, nDays) {
  const a = []; for (let i = Math.max(startIdx, 0); i < nDays; i++) if (elig[i] && !isSale[i]) a.push(i)
  return a
}
// Rolling windows of `len` days ending on each day of the last `lookback` days, using only eligible non-sale days; needs >= minEl such days.
export function winStats(daily, elig, isSale, startIdx, nDays, len, minEl, lookback = 365) {
  const res = []
  for (let e = nDays - 1; e >= Math.max(startIdx + len - 1, nDays - lookback); e--) {
    let u = 0, n = 0
    for (let i = e - len + 1; i <= e; i++) if (elig[i] && !isSale[i]) { u += daily[i]; n++ }
    if (n >= minEl) res.push({ e, rate: u / n })
  }
  return res
}

// ---------- open purchase orders: placeholder / implausible quantities ----------
// PROPOSED rule (30 Dec 2026): a pending PO line is SUSPECT when
//   A) its qty is >= PLACEHOLDER_MIN_QTY and looks like a typed-in placeholder (99,990 / 99,999 / 100,000 / 50,000 / 11,111), or
//   B) its qty is > max(PO_ABS_FLOOR, PO_SALES_MULT x the SKU's units sold in the last 12 months, all channels).
// Suspect lines are left out of openPo / openPoEta and listed in the data check.
export const PO_RULE = { placeholderMinQty: 10000, absFloor: 2000, salesMult: 3 }
export const isRoundPlaceholder = q => q >= PO_RULE.placeholderMinQty && (q % 10000 === 0 || /^9{4,}\d?$/.test(String(Math.round(q))) || /^(\d)\1{3,}\d?$/.test(String(Math.round(q))))
export function isSuspectPoQty(q, units12m) {
  if (!(q > 0)) return false
  if (isRoundPlaceholder(q)) return true
  return q > Math.max(PO_RULE.absFloor, PO_RULE.salesMult * (units12m || 0))
}
// lines: [{ po, qty, eta }] pending lines of one SKU. Returns the valid totals and the suspect lines.
export function splitPoLines(lines, units12m) {
  let validQty = 0, suspectQty = 0, eta = null
  const suspect = []
  for (const l of lines || []) {
    const q = +l.qty || 0; if (!(q > 0)) continue
    if (isSuspectPoQty(q, units12m)) { suspectQty += q; suspect.push({ po: l.po || null, qty: q, eta: l.eta || null }) }
    else { validQty += q; if (l.eta && (!eta || l.eta < eta)) eta = l.eta }
  }
  return { openPo: validQty, openPoEta: eta, openPoRaw: validQty + suspectQty, openPoSuspectQty: suspectQty, openPoSuspect: suspect.length > 0, suspect }
}

// ---------- growth ----------
// Like-for-like: SKUs with >= minDays eligible days in BOTH windows; sum of their per-day rates (new launches do not inflate it).
// items: [{ daily, elig }]; windows are [from, to) day indices.
export function likeForLike(items, fromA, toA, fromB, toB, minDays = 10) {
  let a = 0, b = 0, n = 0
  for (const { daily, elig } of items) {
    const rate = (f, t) => { let u = 0, c = 0; for (let i = Math.max(0, f); i < t; i++) if (elig[i]) { u += daily[i]; c++ } return c >= minDays ? u / c : null }
    const ra = rate(fromA, toA), rb = rate(fromB, toB)
    if (ra != null && rb != null) { a += ra; b += rb; n++ }
  }
  return b > 0 ? { g: a / b - 1, n } : { g: null, n }
}
// Total: plain units in the window vs the same window last year, every SKU incl. new ones. unitsA / unitsB are totals.
export const totalGrowth = (unitsA, unitsB) => (unitsB > 0 ? unitsA / unitsB - 1 : null)

// ---------- cost ----------
const COST_NOTES = {
  'rate-card': 'Estimate: July 2026 rate card (stale, not the current Tally rate)',
  'po-price+band': 'Estimate: last PO price plus the COGS direct-expense band',
  'master+band': 'Estimate: item-master cost price plus the COGS direct-expense band',
  dim_product: 'dim_product cogs (maintained cost)',
}
export function costEstimate(costFrom, unitCost) {
  if (unitCost == null || !costFrom) return { costEstimate: null, costNote: 'No unit cost found (rate card, dim_product, PO price, item master): CM1 / CM2 not shown' }
  return { costEstimate: costFrom !== 'dim_product', costNote: COST_NOTES[costFrom] || 'Estimate' }
}

// ---------- variant attributes ----------
export function parseAttrs(sku) {
  const parts = String(sku || '').toUpperCase().split(/[-_]/)
  let size = null, colour = null
  for (const p of parts.slice(2)) {
    if (!size && /^(XXS|XS|S|M|L|XL|XXL|XXXL|S\/M|L\/XL|FREE|\d{1,2}(\.\d)?|\d{2,3}CM)$/.test(p)) size = p
    else if (!colour && /^[A-Z]{1,3}\d$/.test(p)) colour = p
  }
  return { size, colour }
}
export const attrFromOptions = (opt1, opt2, names) => {
  const nm = String(names || '').split('|'); const vals = [opt1, opt2]
  let size = null, colour = null
  nm.forEach((n, i) => { const v = vals[i]; if (!v || /default title/i.test(v)) return; if (/size/i.test(n)) size = v; else if (/colou?r/i.test(n)) colour = v })
  return { size, colour }
}
// Priority per field: SKU master (incl. dim_product) -> Shopify variant options -> parsed from the SKU code.
// attrFrom = tier that supplied the size (or the colour when there is no size); 'none' when nothing is known.
export function resolveAttrs({ master = {}, shopify = null, sku = '' }) {
  const sh = shopify ? attrFromOptions(shopify.option1, shopify.option2, shopify.optnames) : {}
  const sp = parseAttrs(sku)
  const pick = f => master[f] ? [master[f], 'master'] : sh[f] ? [sh[f], 'shopify'] : sp[f] ? [sp[f], 'sku'] : [null, null]
  const [size, sizeFrom] = pick('size'), [colour, colourFrom] = pick('colour')
  return { size, colour, sizeKnown: !!size, attrFrom: sizeFrom || colourFrom || 'none' }
}

// ---------- marketing push uplift ----------
// Over the last 365 days up to `to` (exclusive), on in-stock non-sale days only:
//   threshold = median of the POSITIVE ad-spend days (null if fewer than minDays of them)
//   on-days  = in-stock days with ad >= threshold, off-days = in-stock days with ad < threshold (zero included)
//   x = mean(units on-days) / mean(units off-days); needs >= minDays on and off and off-mean > 0, else null. Reported x clamped to [0.5, 5].
// `from`/`to` are day indices (to exclusive); `ad` is a per-day array (or null). `daily` may be a pooled (summed) series.
export const PUSH_CLAMP = [0.5, 5]
export function pushUplift({ daily, elig, isSale, ad, from, to, minDays = 10 }) {
  if (!ad) return null
  const lo = Math.max(0, from)
  const pos = [], idx = []
  for (let i = lo; i < to; i++) { if (!elig[i] || (isSale && isSale[i])) continue; idx.push(i); if (ad[i] > 0) pos.push(ad[i]) }
  if (pos.length < minDays) return null
  const threshold = pct(pos, 0.5)
  let su = 0, nu = 0, sf = 0, nf = 0, sp = 0
  for (const i of idx) { if (ad[i] >= threshold) { su += daily[i]; nu++; sp += ad[i] } else { sf += daily[i]; nf++ } }
  if (nu < minDays || nf < minDays) return null
  const onRate = su / nu, offRate = sf / nf
  if (!(offRate > 0)) return null
  const x = Math.min(PUSH_CLAMP[1], Math.max(PUSH_CLAMP[0], onRate / offRate))
  return { x, daysOn: nu, daysOff: nf, threshold, onRate, offRate, adPerDay: sp / nu }
}

// Push window vs the 28 in-stock non-sale days before it (null if < minDays either side).
export function windowUplift({ daily, elig, isSale, ws, we, minDays = 7, baseDays = 28 }) {
  const on = []
  for (let i = ws; i <= we; i++) if (i >= 0 && elig[i] && !isSale[i]) on.push(daily[i])
  const off = []
  for (let i = ws - 1; i >= 0 && off.length < baseDays; i--) if (elig[i] && !isSale[i]) off.push(daily[i])
  if (on.length < minDays || off.length < minDays) return null
  const o = mean(off); if (!(o > 0)) return null
  return Math.min(PUSH_CLAMP[1], Math.max(PUSH_CLAMP[0], mean(on) / o))
}

// Fallback chain: own uplift -> sub-category pooled uplift -> default 1.5x.
export function resolvePush(own, sub, dflt = 1.5) {
  if (own) return { x: own.x, from: 'sku', daysOn: own.daysOn, daysOff: own.daysOff, threshold: own.threshold, adPerDay: own.adPerDay }
  if (sub) return { x: sub.x, from: 'subcategory', daysOn: sub.daysOn, daysOff: sub.daysOff, threshold: sub.threshold, adPerDay: sub.adPerDay }
  return { x: dflt, from: 'default', daysOn: 0, daysOff: 0, threshold: null, adPerDay: null }
}

// ---------- ONE YoY method (15 Dec: Suraj's spec) ----------
// Average daily units on IN-STOCK days, this year vs the same window last year. A product-day is "in stock" (could be bought) when ANY of its SKUs
// is stocked OR sold that day (a day that sold while the stock file said empty = pre-order / stale flag, counted as in stock: dayTypes().elig),
// from that SKU's first sale on. Units counted = all SKU units sold on those product-days. (Days with stock-out and no orders are the only ones left out.)
// Like-for-like (lfl) = only SKUs that sold in BOTH windows; Total = all SKUs. mixChanged = more than half of this year's units come from
// SKUs that sold nothing in the last-year window.
export const YOY_RULE = { minDays: 30, mixMax: 0.5 }
export const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
// Last 12 COMPLETE months before the as-of month, vs the 12 months before (same calendar months a year earlier).
export function yoyWindows(asOf) {
  let y = +asOf.slice(0, 4), m = +asOf.slice(5, 7) - 1                 // month before the as-of month
  if (m === 0) { y -= 1; m = 12 }
  const p = n => String(n).padStart(2, '0')
  const endY = y, endM = m
  let sy = endY, sm = endM - 11; if (sm < 1) { sm += 12; sy -= 1 }
  const e = (yy, mm) => `${yy}-${p(mm)}-${p(lastDayOfMonth(yy, mm))}`
  return { thisStart: `${sy}-${p(sm)}-01`, thisEnd: e(endY, endM), lastStart: `${sy - 1}-${p(sm)}-01`, lastEnd: e(endY - 1, endM) }
}
// items: [{ daily, elig }] (elig = dayTypes().elig). Returns Uint8Array: 1 when any SKU is in stock (or sold) that day.
export function productInStock(items, nDays) {
  const a = new Uint8Array(nDays)
  for (const { elig } of items) for (let i = 0; i < nDays; i++) if (elig[i]) a[i] = 1
  return a
}
// W = { a0, a1, b0, b1 }: day-index ranges [a0,a1) this year, [b0,b1) last year. Returns additive counters (merge with yoyMerge).
export function yoyAcc(items, nDays, W) {
  const z = () => ({ uT: 0, uL: 0, dT: 0, dL: 0 })
  const acc = { total: z(), lfl: z(), skusAll: 0, skusBoth: 0, unitsNew: 0, unitsAllThis: 0 }
  const sum = (it, f, t) => { let u = 0; for (let i = Math.max(0, f); i < Math.min(nDays, t); i++) u += it.daily[i]; return u }
  const both = []
  for (const it of items) {
    const uT = sum(it, W.a0, W.a1), uL = sum(it, W.b0, W.b1)
    if (uT > 0 || uL > 0) acc.skusAll++
    acc.unitsAllThis += uT
    if (uT > 0 && uL <= 0) acc.unitsNew += uT
    if (uT > 0 && uL > 0) { acc.skusBoth++; both.push(it) }
  }
  const fill = (list, t) => {
    if (!list.length) return
    const pi = productInStock(list, nDays)
    for (let i = Math.max(0, W.a0); i < Math.min(nDays, W.a1); i++) if (pi[i]) { t.dT++; for (const it of list) t.uT += it.daily[i] }
    for (let i = Math.max(0, W.b0); i < Math.min(nDays, W.b1); i++) if (pi[i]) { t.dL++; for (const it of list) t.uL += it.daily[i] }
  }
  fill(items, acc.total); fill(both, acc.lfl)
  return acc
}
export function yoyMerge(list) {
  const z = () => ({ uT: 0, uL: 0, dT: 0, dL: 0 })
  const m = { total: z(), lfl: z(), skusAll: 0, skusBoth: 0, unitsNew: 0, unitsAllThis: 0 }
  for (const a of list) {
    for (const g of ['total', 'lfl']) for (const k of ['uT', 'uL', 'dT', 'dL']) m[g][k] += a[g][k]
    m.skusAll += a.skusAll; m.skusBoth += a.skusBoth; m.unitsNew += a.unitsNew; m.unitsAllThis += a.unitsAllThis
  }
  return m
}
const yoyOf = (g, minDays) => (g.dT >= minDays && g.dL >= minDays && g.uL > 0 ? (g.uT / g.dT) / (g.uL / g.dL) - 1 : null)
export function yoyFinish(acc, { minDays = YOY_RULE.minDays, mixMax = YOY_RULE.mixMax } = {}) {
  const t = acc.total
  const total = yoyOf(t, minDays)
  if (total == null) return null
  const newUnitShare = acc.unitsAllThis > 0 ? acc.unitsNew / acc.unitsAllThis : 0
  return {
    lfl: yoyOf(acc.lfl, minDays), total, mixChanged: newUnitShare > mixMax, newUnitShare,
    rateThis: t.uT / t.dT, rateLast: t.uL / t.dL, unitsThis: t.uT, unitsLast: t.uL, daysThis: t.dT, daysLast: t.dL,
    skusBoth: acc.skusBoth, skusAll: acc.skusAll,
  }
}

// ---------- per-product seasonality (needs >= 18 months with >= 7 in-stock days) ----------
export const PRODUCT_SEAS = { minActive: 7, minMonths: 18 }
// rows: [{ ym: 'YYYY-MM', u: units, d: in-stock days }] COMPLETE months only. Returns { months, idx: [12] | null }.
// Same method as the category pattern (month rate / centred 13-month mean, averaged per calendar month, normalised to mean 1, clamped 0.4-2.5);
// at the start / end of the history the 13-month window is shifted inwards instead of dropping the month.
export function productSeasonality(rows, { minActive = PRODUCT_SEAS.minActive, minMonths = PRODUCT_SEAS.minMonths } = {}) {
  const ok = rows.filter(r => r.d >= minActive).sort((a, b) => (a.ym < b.ym ? -1 : 1))
  const n = ok.length
  if (n < minMonths) return { months: n, idx: null }
  const rate = ok.map(r => r.u / r.d)
  const ratios = Array.from({ length: 12 }, () => [])
  for (let j = 0; j < n; j++) {
    const s = Math.min(Math.max(0, j - 6), n - 13)
    const base = mean(rate.slice(s, s + 13))
    if (base > 0) ratios[+ok[j].ym.slice(5, 7) - 1].push(rate[j] / base)
  }
  if (ratios.some(a => !a.length)) return { months: n, idx: null }
  const idx = ratios.map(a => mean(a)), mu = mean(idx)
  return { months: n, idx: idx.map(x => Math.round(Math.min(2.5, Math.max(0.4, x / mu)) * 100) / 100) }
}