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
// ---------- stock status is TRI-STATE (r9, 31 Dec 2026) ----------
// Stock history = Inventory Health > Historical inventory (production.inventory_daily_page), which only exists from STOCK_HISTORY_START (20 Oct 2026)
// and has gap days (29-30 Nov 2026). A calendar day is therefore  1 = known in stock, 0 = known out of stock, STOCK_UNKNOWN (-1) = no stock data.
// Unknown is NOT out of stock: a sale on an unknown day counts as an in-stock day; an unknown day without a sale is left out of every rate.
export const STOCK_UNKNOWN = -1
// known: Uint8Array(nDays) 1 = the calendar has stock data for that day. inIdx: day indices with stock > 0 for one SKU (null = never stocked).
// Returns Int8Array: 1 stocked, 0 known out, -1 unknown. With no inIdx a shared all-"known out / unknown" array can be reused by the caller.
export function stockStatus(known, inIdx) {
  const a = new Int8Array(known.length)
  for (let i = 0; i < known.length; i++) a[i] = known[i] ? 0 : STOCK_UNKNOWN
  if (inIdx) for (const i of inIdx) if (i >= 0 && i < a.length && known[i]) a[i] = 1
  return a
}
// Known-day calendar from a list of dates that have page data (>= startDate), over indices [0, nDays).
export function knownCalendar(dates, startDate, dayIdx, nDays) {
  const known = new Uint8Array(nDays)
  for (const d of dates) { if (d < startDate) continue; const i = dayIdx(d); if (i >= 0 && i < nDays) known[i] = 1 }
  return known
}
// ---------- r10: how unknown stock days are treated (Suraj, 31 Dec 2026) ----------
// r9 left every unknown zero-sale day out of every rate; for SKUs with little stock history that inflated the rates (to-order doubled). Per SKU:
//   >= KNOWN_DAYS_MIN (45) KNOWN in-stock days since STOCK_HISTORY_START -> "known" mode: Now / Normal / Best / sigma / windows use KNOWN days only. Unknown
//                                                                      days are left out completely - a sale on an unknown day too (counting only the unknown days that
//                                                                      had a sale, as r9 did, biases the rate upwards: e.g. FR-SGI-G-S1 sigma 303 from one old big day).
//   otherwise -> "legacy" mode: before STOCK_HISTORY_START (and on gap days) a day without sales counts as a normal in-stock day with zero demand (the pre-r9
//                behaviour). No backlog / lost sales / sold-while-out-of-stock is inferred on unknown days in either mode.
// Rate, sigma and every window use the same `elig` days, so the safety stock always comes from the days the rate came from.
export const KNOWN_DAYS_MIN = 45
// Known in-stock days of one SKU over [from, to): ins = Int8Array 1 / 0 / -1 (or null = never stocked).
export function knownInStockDays(ins, from, to) {
  if (!ins) return 0
  let n = 0; for (let i = Math.max(0, from); i < Math.min(ins.length, to); i++) if (ins[i] === 1) n++
  return n
}
export const stockMode = (knownIn, min = KNOWN_DAYS_MIN) => (knownIn >= min ? 'known' : 'legacy')
export const unknownRule = mode => (mode === 'known' ? 'drop' : 'in')
// Day types of one SKU from its daily demand and tri-state stock status (both indexed by calendar day).
//   elig = counts for rates: known in stock, OR sold while known out of stock, OR an unknown day as opts.unknown says (see below)
//   zero = known out of stock   swo = sold while known out of stock (pre-order / backlog)   unk = stock status unknown   stocked = known in stock
// `ins` = Int8Array / Uint8Array (1 / 0 / -1); a missing `ins` means "no stock history for this SKU" = every day known out (legacy behaviour).
// opts.unknown: 'drop' = known mode (unknown days never count), 'in' = legacy mode (every unknown day counts), 'saleOnly' (default, the r9 rule; not used by the generator any more)
// = an unknown day counts only when it had a sale. Days before the first sale are not typed. Sale-window days stay "eligible" here; the rate windows drop them with isSale.
export function dayTypes(daily, ins, firstSaleIdx, nDays, opts = {}) {
  const unknown = opts.unknown || 'saleOnly'
  const startIdx = firstSaleIdx == null ? nDays : Math.max(0, firstSaleIdx)
  const elig = new Uint8Array(nDays), zero = new Uint8Array(nDays), swo = new Uint8Array(nDays), unk = new Uint8Array(nDays), stocked = new Uint8Array(nDays)
  for (let i = startIdx; i < nDays; i++) {
    const st = ins ? (ins[i] === 1 ? 1 : ins[i] === STOCK_UNKNOWN ? STOCK_UNKNOWN : 0) : 0
    if (st === STOCK_UNKNOWN) { unk[i] = 1; if (unknown === 'in' || (unknown === 'saleOnly' && daily[i] > 0)) elig[i] = 1; continue }
    if (st === 1) { stocked[i] = 1; elig[i] = 1; continue }
    zero[i] = 1; if (daily[i] > 0) { swo[i] = 1; elig[i] = 1 }
  }
  return { elig, zero, swo, unk, stocked, startIdx }
}
// ---------- r12: SKUs with little in-stock history (31 Dec 2026, Anti-Slip Bath Mat bug) ----------
// 1) "In stock" for the RATE (Health's stock > 0 rule is NOT changed): a known day with stock > 0 but fewer units than one typical sale day of the SKU
//    (TINY_STOCK: ref = mean units on its sale days in the last 90 days) and NO sale that day is "likely out of stock" and never a zero-demand day.
// 2) A SKU with >= KNOWN_DAYS_MIN effective known in-stock days keeps its own rate (r10 rule). A SKU with fewer gets its share of the PRODUCT rate:
//    product rate (all SKUs per day together; a day is in stock for the product when ANY SKU is; product mode known / legacy by the same >= 45 rule)
//    x the SKU's weight / sum of all SKU weights, weight = SKU units / product units over the days the SKU was in stock (or sold), within the same window
//    as the rate (Now: last 30 rate days, Normal + sigma: last 90, Best: the window itself). Its own zero-sale days never enter its rate.
export const TINY_STOCK = { refDays: 90 }
export function saleDayRef(daily, from, to) {
  let u = 0, n = 0; for (let i = Math.max(0, from); i < Math.min(daily.length, to); i++) if (daily[i] > 0) { u += daily[i]; n++ }
  return n ? u / n : 0
}
// ins: Int8Array 1/0/-1 (Health rule). qty: Float32Array of stock units per day (only read where ins === 1). Returns a NEW Int8Array (1 only for effectively stocked days).
export function effectiveStock(ins, qty, daily, ref) {
  const a = Int8Array.from(ins)
  if (!(ref > 1)) return a
  for (let i = 0; i < a.length; i++) if (a[i] === 1 && daily[i] <= 0 && qty[i] < ref) a[i] = 0
  return a
}
// Product tri-state: 1 if any SKU stocked, else 0 if any SKU known out, else -1.
export function productStockStatus(insList, nDays) {
  const a = new Int8Array(nDays).fill(STOCK_UNKNOWN)
  for (const ins of insList) for (let i = 0; i < nDays; i++) { if (ins[i] === 1) a[i] = 1; else if (ins[i] === 0 && a[i] !== 1) a[i] = 0 }
  return a
}
// ---------- r15: Best = best sales window (7 / 15 / 30 days over the last 12 months) ----------
// window rate = units sold in the window / in-stock days in the window. In-stock day = known sellable stock (ins = 1; RTD + RAW, blocked excluded; the effective
// tiny-stock rule of r12 applies), a known out-of-stock day WITH a sale (it did sell), or a day with no stock data (before 20 Oct 2026: every day counts).
// A window qualifies with enough in-stock days (7d >= 5, 15d >= 10, 30d >= 20); Best N-day = the highest qualifying window (latest one on ties).
// firstIdx: day index of the first sale; days with no stock data BEFORE it (not launched yet) do not count (a new SKU is then thin-history, not diluted by zeros).
// excludeSale: sale-event days (isSale) are dropped from the window's days AND units. ins = Int8Array 1 / 0 / -1 (or null = all days count).
export const BEST_RULE = { lens: [7, 15, 30], minDays: { 7: 5, 15: 10, 30: 20 }, lookback: 365 }
export function bestSalesWindow(daily, ins, isSale, nDays, len, { excludeSale = false, lookback = BEST_RULE.lookback, minDays = BEST_RULE.minDays[len], firstIdx = null } = {}) {
  let best = null
  const lo = Math.max(0, nDays - lookback)
  for (let e = nDays - 1; e >= lo + len - 1; e--) {
    let d = 0, u = 0
    for (let i = e - len + 1; i <= e; i++) {
      if (excludeSale && isSale && isSale[i]) continue
      const st = ins ? ins[i] : STOCK_UNKNOWN
      if (st === 1 || daily[i] > 0 || (st === STOCK_UNKNOWN && (firstIdx == null || i >= firstIdx))) { d++; u += daily[i] }
    }
    if (d >= minDays && (best == null || u / d > best.rate)) best = { e, len, rate: u / d, days: d }
  }
  return best
}
// -> { d7, d15, d30 } (each { e, len, rate, days } or null)
export function bestSalesWindows(daily, ins, isSale, nDays, opts) {
  const o = {}; for (const len of BEST_RULE.lens) o['d' + len] = bestSalesWindow(daily, ins, isSale, nDays, len, opts)
  return o
}
// skus: [{ key, daily, ins, firstSaleIdx }] (ins = effective tri-state). rules = DEMAND_RULES. Returns
//   { productMode, productKnownIn, product: { now, normal, best, sigma, nRateDays }, perSku: Map(key -> { source: 'own' | 'split', knownIn, weight, share, now, normal, best, sigma, bestWins, rateDays }) }
// 'own' entries carry only knownIn / weight / share (the caller computes the SKU's own rate); 'split' entries carry the SKU's rates.
export function splitProductRate({ skus, isSale, nDays, shIdx, rules, minKnown = KNOWN_DAYS_MIN }) {
  const P = new Float64Array(nDays); for (const s of skus) for (let i = 0; i < nDays; i++) P[i] += s.daily[i]
  const insP = productStockStatus(skus.map(s => s.ins), nDays)
  let firstP = null; for (const s of skus) if (s.firstSaleIdx != null && (firstP == null || s.firstSaleIdx < firstP)) firstP = s.firstSaleIdx
  const productKnownIn = knownInStockDays(insP, shIdx, nDays), productMode = stockMode(productKnownIn, minKnown)
  const dt = dayTypes(P, insP, firstP, nDays, { unknown: unknownRule(productMode) })
  const rd = rateDayIdx(dt.elig, isSale, dt.startIdx, nDays)
  const lastV = n => rd.slice(-n).map(i => P[i])
  const now = mean(lastV(rules.nowDays)), normal = trimmed(lastV(rules.normalDays), rules.trimPct), sigma = std(lastV(rules.normalDays))
  // r15: the product's own best sales windows (sale days included / excluded)
  const prodBW = bestSalesWindows(P, insP, isSale, nDays, { firstIdx: firstP }), prodBWx = bestSalesWindows(P, insP, isSale, nDays, { excludeSale: true, firstIdx: firstP })
  // weights over a set of day indices
  const inDay = (s, i) => s.ins[i] === 1 || s.daily[i] > 0 || (s.ins[i] === STOCK_UNKNOWN && s.firstSaleIdx != null && i >= s.firstSaleIdx)
  const weights = days => skus.map(s => { let u = 0, p = 0; for (const i of days) if (inDay(s, i)) { u += s.daily[i]; p += P[i] } return p > 0 ? u / p : 0 })
  const split = (rate, w, i) => { const t = w.reduce((x, y) => x + y, 0); return t > 0 ? rate * w[i] / t : 0 }
  const wNow = weights(rd.slice(-rules.nowDays)), wNorm = weights(rd.slice(-rules.normalDays))
  // a SKU with sales / stock in the Normal window but none inside the product's window would get 0 from that window's weights: then the Normal-window weights are used.
  const winW = (win, excl) => { const a = []; for (let i = win.e - win.len + 1; i <= win.e; i++) if (i >= 0 && !(excl && isSale[i])) a.push(i); const w = weights(a); return wNorm.some((x, i) => x > 0 && !(w[i] > 0)) ? wNorm : w }
  const prodW = {}, prodWx = {}
  for (const len of BEST_RULE.lens) { const k = 'd' + len; prodW[k] = prodBW[k] ? winW(prodBW[k], false) : null; prodWx[k] = prodBWx[k] ? winW(prodBWx[k], true) : null }
  const estOf = (pw, ww, i) => { const o = {}; for (const len of BEST_RULE.lens) { const k = 'd' + len; o[k] = pw[k] ? { e: pw[k].e, len, days: pw[k].days, rate: split(pw[k].rate, ww[k], i), est: true } : null } return o }
  const perSku = new Map()
  skus.forEach((s, i) => {
    const knownIn = knownInStockDays(s.ins, shIdx, nDays)
    const t = wNorm.reduce((x, y) => x + y, 0)
    const base = { knownIn, weight: wNorm[i], share: t > 0 ? wNorm[i] / t : 0 }
    const est = { bestW: estOf(prodBW, prodW, i), bestWx: estOf(prodBWx, prodWx, i) }
    if (knownIn >= minKnown) { perSku.set(s.key, { source: 'own', ...base, ...est }); return }
    perSku.set(s.key, { source: 'split', ...base, ...est, now: split(now, wNow, i), normal: split(normal, wNorm, i), sigma: split(sigma, wNorm, i), rateDays: rd })
  })
  return { productMode, productKnownIn, product: { now, normal, sigma, nRateDays: rd.length, bestW: prodBW, bestWx: prodBWx }, perSku }
}
// ---------- r10: sanity guard (FLAG, never silently change) ----------
// A SKU is flagged when its order quantity is > 5x its reference value (the r7 payload; only when a reference is supplied and the new quantity is >= minQty units)
// or when its forecast / now rate is > 3x its Normal rate (Normal > 0). Flagged SKUs keep their numbers and are listed in summary.flags + docs/demand/DATA_CHECK.md.
export const FLAG_RULE = { qtyMult: 5, rateMult: 3, minQty: 20 }
export function sanityFlags({ orderQty, refQty = null, now, normal, forecast }) {
  const f = []
  if (refQty != null && orderQty >= FLAG_RULE.minQty && orderQty > FLAG_RULE.qtyMult * refQty) f.push('qty')
  if (normal > 0 && Math.max(now || 0, forecast || 0) > FLAG_RULE.rateMult * normal) f.push('rate')
  return f
}
// Single-day label (same vocabulary as src/demand/rates.js typeDay).
export const dayLabel = (i, { elig, zero, swo, unk }, isSale) => (isSale && isSale[i] ? 'sale' : swo[i] ? 'soldOos' : zero[i] ? 'oos' : elig[i] ? 'instock' : unk && unk[i] ? 'nodata' : 'pre')
// Counts over [from, to) of one SKU: known in-stock days, known out-of-stock days, known days (in + out), unknown days (typed days only).
export function stockDayCounts({ zero, unk, stocked }, from, to, startIdx = 0) {
  let ins = 0, oos = 0, unknown = 0
  for (let i = Math.max(from, startIdx, 0); i < to; i++) { if (stocked[i]) ins++; else if (zero[i]) oos++; else if (unk[i]) unknown++ }
  return { ins, oos, known: ins + oos, unknown }
}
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

// ---------- open purchase orders: ONE definition, the same as Inventory > POs (r9, 31 Dec 2026) ----------
// The generator now runs INCOMING_SQL from api/_inward_core.js (the POs page query) and this turns its rows into pending lines:
//   one row per base PO code + SKU (copies of one order - per-facility entries, -RTD, -1..-99 - are ONE line: ordered = the largest copy, never the sum),
//   open (r11) = at least one APPROVED or AMENDED copy with pending > 0 (status of the line = its latest live copy, AMENDED wins a same-day tie; a CREATED draft never counts, a line with only CREATED copies is a DRAFT line -> draftPo),
//   pending = ordered - received, received = GRN units for that PO + SKU (net of WRONG invoices, pack-converted), floored at 0.
//   Carton SKUs whose unit is unclear (the plain copy does not agree with cartons x pack within 10 %) have no quantity on the page and none here.
// rows: INCOMING_SQL rows { po, s, op, oc_pcs, ct, r, eta, rd, v }. Returns { lines: [{ k, po, qty, eta, vendor, ordered, received }], unclear, deduped }.
export const PO_UNIT_TOL = 0.1
export function incomingPoLines(rows, normKey = x => x) {
  const best = new Map(); let deduped = 0
  for (const r of rows || []) {
    const key = `${r.po}|${r.s}`
    const prev = best.get(key)
    if (prev) { deduped++; if (String(r.rd || '') < String(prev.rd || '')) continue }   // keep the latest-raised row of the same PO + SKU
    best.set(key, r)
  }
  const lines = [], draftLines = [], unclearLines = []; let unclear = 0
  for (const r of best.values()) {
    if (r.ct === true || r.ct === 'true') {   // r11: the bq CLI returns booleans as strings ('false' is truthy): every plain line was dropped as 'unclear carton'
      const plain = +r.op, cartons = +r.oc_pcs
      if (!(plain > 0 && cartons > 0 && Math.abs(plain - cartons) <= PO_UNIT_TOL * cartons)) {
        unclear++
        // r19 (31 Dec 2026): unclear carton lines are no longer dropped here; they go to unclearLines and resolveCartonLine() decides (needs the SKU's 12-month units)
        const rec = Math.round(+r.r || 0), live = !(r.oc != null && !(+r.oc > 0)), n = +r.cn, pk = +r.pk
        if (r.s) unclearLines.push({ k: normKey(r.s), po: r.po, status: live ? (r.st || 'APPROVED') : 'CREATED', live, cartons: n > 0 ? n : null, pack: pk > 0 ? pk : null, typed: plain > 0 ? plain : null, cartonPcs: cartons > 0 ? cartons : null, received: rec, recPlain: Math.round(+r.rp || 0), eta: (live ? r.eta : (r.eta_d || r.eta)) || null, vendor: r.v || null, created: r.rd || null })
        continue
      }
    }
    const ordered = +r.op || 0, received = Math.round(+r.r || 0)
    const pending = Math.max(ordered - received, 0)
    if (!(pending > 0) || !r.s) continue
    // r11: a line is LIVE when it has an APPROVED / AMENDED copy with pending > 0 (counted), DRAFT when its only open copies are CREATED (not counted, shown as draftPo).
    const draft = r.oc != null && !(+r.oc > 0)
    if (draft) { draftLines.push({ k: normKey(r.s), po: r.po, status: 'CREATED', qty: pending, eta: r.eta_d || r.eta || null, vendor: r.v || null, ordered, received, created: r.rd || null }); continue }
    lines.push({ k: normKey(r.s), po: r.po, status: r.st || 'APPROVED', qty: pending, eta: r.eta || null, vendor: r.v || null, ordered, received, created: r.rd || null })
  }
  return { lines, draft: draftLines, unclear, unclearLines, deduped }
}

// ---------- slow / dead classification (r9, 31 Dec 2026) ----------
// DEAD  = stock > 0 and NO sale in the last 90 days (SKU level, not a new launch). Nothing else makes a SKU Dead.
// SLOW  = stock > 0, the sub-category is listed by the Inventory Health rule (sub-category stock > 50 units and its 30-day cover > 45 days, or not sold at all)
//         AND the SKU's own cover (stock / its 30-day sales per day) is above 45 days. A SKU that sold in the last 90 days is never Dead, however high its cover.
export const SD_RULE = { slowDoi: 45, deadNoSaleDays: 90, subCatQtyFloor: 50 }
export function classifySlowDead({ stock, subStock, subAvg30, sku30, subCategory = '', lastSaleDays, isNew = false }) {
  if (!(stock > 0)) return null
  if (lastSaleDays == null || (lastSaleDays > SD_RULE.deadNoSaleDays && !isNew)) return 'Dead'   // never sold, or no sale in 90 days (a new launch gets 90 days of grace only if it HAS sold before)
  if (subStock > SD_RULE.subCatQtyFloor && !String(subCategory).toLowerCase().startsWith('sparepart')) {
    const subCover = subAvg30 > 0 ? subStock / subAvg30 : Infinity
    const skuCover = sku30 > 0 ? stock / sku30 : Infinity
    if (subCover > SD_RULE.slowDoi && skuCover > SD_RULE.slowDoi) return 'Slow'
  }
  return null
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
// 30 Dec 2026 (Suraj): a measured uplift needs >= 30 comparable days on AND off; an ESTIMATE (sub-category pooled value) is capped at 2.5x; the default stays 1.5x.
export const PUSH_RULE = { minDays: 30, estCap: 2.5, defaultX: 1.5 }
export function pushUplift({ daily, elig, isSale, ad, from, to, minDays = PUSH_RULE.minDays }) {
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

// Fallback chain: own measured uplift -> sub-category pooled uplift (an estimate: capped at PUSH_RULE.estCap = 2.5x, rawX keeps the measured value) -> default 1.5x.
export const samePool = (a, b) => a && b && a.daysOn === b.daysOn && a.daysOff === b.daysOff
export function resolvePush(own, sub, dflt = PUSH_RULE.defaultX) {
  // 30 Dec: an "own" result measured on exactly the same on/off days as the pooled sub-category result is the pool, not the SKU's own measurement -> estimate, capped.
  if (own && sub && samePool(own, sub)) own = null
  if (own) return { x: own.x, from: 'sku', daysOn: own.daysOn, daysOff: own.daysOff, threshold: own.threshold, adPerDay: own.adPerDay }
  if (sub) return { x: Math.min(sub.x, PUSH_RULE.estCap), rawX: sub.x, from: 'subcategory', daysOn: sub.daysOn, daysOff: sub.daysOff, threshold: sub.threshold, adPerDay: sub.adPerDay }
  return { x: dflt, from: 'default', daysOn: 0, daysOff: 0, threshold: null, adPerDay: null }
}

// ---------- ONE demand method (30 Dec, round 5: Suraj's spec) ----------
// Demand of a group (category / product / all) = the SUM of its SKUs' stock-out-adjusted daily demand:
//   SKU demand in a window = SKU units / SKU in-stock days in that window (a SKU day counts when stocked OR sold, from the SKU's first sale on: dayTypes().elig).
// A SKU needs >= minDays in-stock days in a window for its rate to count (10 % of the window, at least 7 days).
//   Total        = all SKUs that qualify in each window
//   Like-for-like = only SKUs that sold in BOTH windows (and qualify in both)
// Exact identity: Total(this) = LFL(this) + entering,  Total(last) = LFL(last) + leaving  (entering = SKUs not in LFL this year, leaving = SKUs not in LFL last year),
// so Total and LFL can never contradict: the gap between them is the new / dropped SKUs' demand, which is returned too.
export const DEMAND_RULE = { minShare: 0.1, minDaysFloor: 7, newShareFlag: 0.5 }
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
const zDemand = () => ({ all: { T: 0, L: 0 }, lfl: { T: 0, L: 0 }, n: { all: 0, both: 0, entering: 0, leaving: 0 } })
// W = { a0, a1, b0, b1 }: day-index ranges [a0,a1) this period, [b0,b1) the period a year (or a month) earlier. Additive result (merge with demandMerge).
export function demandAcc(items, nDays, W, { minShare = DEMAND_RULE.minShare, minDaysFloor = DEMAND_RULE.minDaysFloor } = {}) {
  const acc = zDemand()
  const minT = Math.max(minDaysFloor, Math.round(minShare * (W.a1 - W.a0))), minL = Math.max(minDaysFloor, Math.round(minShare * (W.b1 - W.b0)))
  const win = (it, f, t) => { let u = 0, d = 0; for (let i = Math.max(0, f); i < Math.min(nDays, t); i++) if (it.elig[i]) { d++; u += it.daily[i] } return { u, d } }
  for (const it of items) {
    const a = win(it, W.a0, W.a1), b = win(it, W.b0, W.b1)
    const okT = a.d >= minT, okL = b.d >= minL
    const rT = okT ? a.u / a.d : 0, rL = okL ? b.u / b.d : 0
    if (okT) acc.all.T += rT
    if (okL) acc.all.L += rL
    if (okT) acc.n.all++
    if (okT && okL && a.u > 0 && b.u > 0) { acc.lfl.T += rT; acc.lfl.L += rL; acc.n.both++ }
    else {
      if (okT && rT > 0) acc.n.entering++
      if (okL && rL > 0) acc.n.leaving++
    }
  }
  return acc
}
export function demandMerge(list) {
  const m = zDemand()
  for (const a of list) {
    for (const g of ['all', 'lfl']) { m[g].T += a[g].T; m[g].L += a[g].L }
    for (const k of Object.keys(m.n)) m.n[k] += a.n[k]
  }
  return m
}
// null when the group has no demand in the earlier window (nothing to compare with).
export function demandFinish(acc) {
  const { all, lfl } = acc
  if (!(all.L > 0)) return null
  const enteringRate = all.T - lfl.T, leavingRate = all.L - lfl.L
  const newShare = all.T > 0 ? enteringRate / all.T : 0
  return {
    total: all.T / all.L - 1, lfl: lfl.L > 0 ? lfl.T / lfl.L - 1 : null,
    rateThis: all.T, rateLast: all.L, lflRateThis: lfl.T, lflRateLast: lfl.L, enteringRate, leavingRate,
    newShare, mixChanged: newShare > DEMAND_RULE.newShareFlag,
    skusAll: acc.n.all, skusBoth: acc.n.both, skusEntering: acc.n.entering, skusLeaving: acc.n.leaving,
  }
}

// ---------- seasonality (category and product) ----------
// series: [{ ym: 'YYYY-MM', rate }] COMPLETE months only, ascending after sort. Needs >= minMonths months.
// Month rate / mean of the surrounding 13 months (window centred; shifted inwards at the start / end of the history, so a product with 18-23 months is
// still usable), averaged per calendar month, normalised to mean 1, clamped 0.4-2.5. null when some calendar month has no observation.
export const SEAS_RULE = { minMonths: 18 }
export function seasonalityIndex(series, { minMonths = SEAS_RULE.minMonths } = {}) {
  const ok = [...series].sort((a, b) => (a.ym < b.ym ? -1 : 1))
  const n = ok.length
  if (n < minMonths) return { months: n, idx: null }
  const rate = ok.map(r => r.rate)
  const ratios = Array.from({ length: 12 }, () => [])
  for (let j = 0; j < n; j++) {
    const s = Math.min(Math.max(0, j - 6), n - 13)
    const win = rate.slice(s, s + 13)
    let base = mean(win)
    if (base > 0) ratios[+ok[j].ym.slice(5, 7) - 1].push(rate[j] / base)
  }
  if (ratios.some(a => !a.length)) return { months: n, idx: null }
  const idx = ratios.map(a => mean(a)), mu = mean(idx)
  return { months: n, idx: idx.map(x => Math.round(Math.min(2.5, Math.max(0.4, x / mu)) * 100) / 100) }
}
// ---------- per-product seasonality (needs >= 18 months with >= 7 in-stock days) ----------
export const PRODUCT_SEAS = { minActive: 7, minMonths: 18 }
// rows: [{ ym, u: units, d: in-stock days }] COMPLETE months only. Returns { months, idx: [12] | null }.
export function productSeasonality(rows, { minActive = PRODUCT_SEAS.minActive, minMonths = PRODUCT_SEAS.minMonths } = {}) {
  return seasonalityIndex(rows.filter(r => r.d >= minActive).map(r => ({ ym: r.ym, rate: r.u / r.d })), { minMonths })
}

// ---------- r9: seasonal factors frozen monthly ----------
// The seasonal factors (category + per-product indices) used by the planner's forecast are computed once per month and stored in
// api/data/demand/seasonality-frozen.json.gz: { frozenFor: 'YYYY-MM', blocks: { all: {...}, Import: {...}, Domestic: {...}, 'In-house': {...} } }.
// A nightly run reuses them while the month of the data (as-of date) equals frozenFor, and recomputes + rewrites the file in the first run of a new month
// (or with --refreeze). The month key is passed in by the caller (the generator passes the as-of month, so the months counted as "complete" and the stamp always agree).
export const SEASON_FROZEN_KEYS = ['seasonality', 'seasonMonths', 'seasonalityYoY', 'seasonalityByProduct', 'productHistory']
export const SEASON_FROZEN_FILE = 'seasonality-frozen.json.gz'
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
// -> { reuse: boolean, reason: 'same month'|'new month'|'forced'|'no frozen file'|'bad file', blocks: object|null }
export function pickFrozenSeason(frozen, monthKey, { force = false } = {}) {
  if (!MONTH_RE.test(String(monthKey || ''))) throw new Error(`pickFrozenSeason: bad month key ${monthKey}`)
  if (!frozen) return { reuse: false, reason: 'no frozen file', blocks: null }
  if (!MONTH_RE.test(String(frozen.frozenFor || '')) || !frozen.blocks || typeof frozen.blocks !== 'object' || !frozen.blocks.all || !frozen.blocks.all.seasonality) return { reuse: false, reason: 'bad file', blocks: null }
  if (force) return { reuse: false, reason: 'forced', blocks: null }
  if (frozen.frozenFor !== monthKey) return { reuse: false, reason: 'new month', blocks: null }
  return { reuse: true, reason: 'same month', blocks: frozen.blocks }
}
// Keep only the frozen keys of a trend block.
export const frozenBlock = t => Object.fromEntries(SEASON_FROZEN_KEYS.map(k => [k, t?.[k] ?? {}]))
export const buildFrozenSeason = (monthKey, blocks) => ({ frozenFor: monthKey, blocks })
// Overlay a frozen block on a freshly computed trend block (other keys of `t` are kept live).
export const applyFrozenBlock = (t, fb) => (fb ? { ...t, ...Object.fromEntries(SEASON_FROZEN_KEYS.filter(k => fb[k] !== undefined).map(k => [k, fb[k]])) } : t)

// ---------- carton PO lines with unclear units (r19, 31 Dec 2026) ----------
// A carton line (item code ending _PO<n>) has two copies in Unicommerce: the carton copy (cartons x pack) and a plain copy (typed pieces). When both exist and agree within 10 % the plain
// quantity is used (incomingPoLines). When they do not agree (carton copy only, plain copy only, or both but different) the line used to be dropped; now:
//   1) item-master carton size first: masterPack = the pack size of the SKU's carton code in the item master (<SKU>_PO<n>) -> pieces = cartons x masterPack (the plausibility check below is NOT applied; the generic suspect-line rule still is);
//   2) otherwise the plausibility rule against the SKU's 12-month units (all channels), limit = max(PO_RULE.absFloor, PO_RULE.salesMult x units12m):
//        cartons x pack (from the PO item code) when plausible, else the typed pieces when plausible, else SUSPECT (left out of the open PO, listed for the buyer).
// Every such line is reported (sku, PO, status, cartons, pack, pieces used, rule) and the SKU gets the "PO qty assumed - check" flag.
export const CARTON_RULES = { master: 'Item-master carton size', cartons: 'Cartons x pack (plausible)', typed: 'Typed pieces (cartons x pack not plausible)', typedOnly: 'Typed pieces (no carton copy)', suspect: 'Left out (no plausible reading, or over the demand ceiling / the largest past PO)' }
const plausibleQty = (q, units12m) => q > 0 && !isRoundPlaceholder(q) && q <= Math.max(PO_RULE.absFloor, PO_RULE.salesMult * (units12m || 0))
// r20 (1 Jan 2027): a conversion that used a carton copy (cartons x pack, or typed pieces next to a disagreeing carton copy) is accepted only when
// the pending quantity is <= 6 months of Normal demand AND <= the largest quantity ever received against ONE PO for that SKU (GRN history).
// No past PO = cannot be verified = left out. Item-master carton size and plain-only lines are not tightened.
// r22: ceiling = 12 months (Import) or 6 months (Domestic / In-house / blank) of max(Normal, Forecast)
export const CARTON_LIMIT = { monthsDays: 182, monthsDaysImport: 365, dayPerMonth: 30.4375 }
// r21: GRN quantities come in two units. A GRN line whose item code carries the _PO<n> pack suffix is already multiplied to pieces; a plain one is in the unit of the
// PO line - cartons on a carton line. `received` (pieces + plain units as they came) and `plain` (the plain part) go in; out comes received in PIECES on the carton basis:
// the plain part is multiplied by the pack when it does not exceed the cartons ordered (+10%: more than that cannot be cartons, so it is pieces already).
export const RECEIVED_CARTON_TOL = 0.1
export function receivedPieces(received, plain, cartons, pack) {
  const r = +received || 0, pl = +plain || 0
  if (!(pack > 1) || !(pl > 0) || !(cartons > 0) || pl > cartons * (1 + RECEIVED_CARTON_TOL)) return r
  return r + pl * (pack - 1)
}
export function resolveCartonLine(c, units12m, masterPack = null, limits = null) {
  const out = { po: c.po, status: c.status, cartons: c.cartons, pack: c.pack, typed: c.typed, received: c.received }
  const mp = masterPack > 0 ? masterPack : null
  let pieces = null, rule = null, reason = null
  // received on the basis of the cartons reading (pieces): see receivedPieces; the typed reading keeps received as it came
  const recvC = receivedPieces(c.received, c.recPlain, c.cartons, mp || c.pack)
  if (mp && c.cartons > 0) { pieces = c.cartons * mp; rule = 'master'; out.pack = mp }
  else {
    const cp = c.cartons > 0 && c.pack > 0 ? c.cartons * c.pack : null
    if (plausibleQty(cp, units12m)) { pieces = cp; rule = 'cartons' }
    else if (plausibleQty(c.typed, units12m)) { pieces = c.typed; rule = cp ? 'typed' : 'typedOnly' }
    else { rule = 'suspect'; reason = 'implausible' }
    if (limits && (rule === 'cartons' || rule === 'typed')) {
      const pend = Math.max(pieces - (rule === 'typed' ? (c.received || 0) : recvC), 0)
      const rate = Math.max(limits.normal || 0, limits.forecast || 0)
      const cap = rate * (limits.import ? CARTON_LIMIT.monthsDaysImport : CARTON_LIMIT.monthsDays), past = limits.maxPast || 0
      out.monthsOfDemand = rate > 0 ? Math.round(pend / (rate * CARTON_LIMIT.dayPerMonth) * 10) / 10 : null
      if (!(past > 0)) { rule = 'suspect'; reason = 'noPast' }
      else if (pend > cap) { rule = 'suspect'; reason = 'overCeiling' }
      else if (pend > past) { rule = 'suspect'; reason = 'overPast' }
      if (rule === 'suspect') pieces = null
    }
  }
  const counted = rule !== 'suspect'
  const recvUsed = rule === 'cartons' || rule === 'master' ? recvC : (c.received || 0)
  const pending = counted ? Math.max(pieces - recvUsed, 0) : 0
  out.receivedPieces = recvUsed
  return { ...out, pieces: counted ? pieces : null, rule, reason, ruleLabel: CARTON_RULES[rule], counted, pending, ordered: counted ? pieces : null }
}
