// Variant balance by price (DEMAND_PLAN §10). Works on payload SKUs of ONE product (summary.skus entries).
// Guard rails: CM1 >= floor (default 25%) on discounts, CM2 (after ads) >= 0 is a HARD stop, price rise capped at +15% (and never above MRP),
// never for not-for-sale / variants already discounted > 30% / products in a live sale event. If floors cannot clear the stock the row says
// "Below floor: liquidate via B2B or marketplace deal" and no loss-making price is ever suggested.
// Assumptions (PROPOSED): a price change flows rupee-for-rupee into CM1 and CM2 per unit; demand follows constant elasticity q ~ p^e.
import { RULES, VARIANT_SUBSTITUTE_RULES } from './rules.js'
import { marginBadge, ladderMinPrice } from './access.js'

export const BELOW_FLOOR_TEXT = 'Below floor: liquidate via B2B or marketplace deal'
const norm = s => (s == null || String(s).trim() === '' ? null : String(s).trim().toLowerCase())
const isNum = x => typeof x === 'number' && Number.isFinite(x)

export const variantAttrs = sku => ({ size: norm(sku?.size), colour: norm(sku?.colour) })
export const substituteRule = category => VARIANT_SUBSTITUTE_RULES[category] || VARIANT_SUBSTITUTE_RULES.default

// Same size (both known) and a different colour (both known), and the category allows colour swaps. Unknown = no swap.
export function isSubstitutable(a, b) {
  if (!a || !b || a.sku === b.sku) return false
  const x = variantAttrs(a), y = variantAttrs(b)
  const rule = substituteRule(a.category)
  if (!rule.swap.includes('colour')) return false
  if (!x.size || !y.size || x.size !== y.size) return false
  if (!x.colour || !y.colour || x.colour === y.colour) return false
  return true
}

// ── labels, grouping, order ──
const SIZE_ORDER = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', '2xl', '3xl']
export function sizeRank(size) {
  const n = norm(size)
  if (n == null) return 1e6
  const i = SIZE_ORDER.indexOf(n)
  if (i >= 0) return i
  const v = parseFloat(n.replace(',', '.'))
  return Number.isFinite(v) ? 100 + v : 1e5
}
export function variantLabel(sku) {
  const colourRaw = sku?.colour == null || String(sku.colour).trim() === '' ? null : String(sku.colour).trim()
  const sizeRaw = sku?.size == null || String(sku.size).trim() === '' || sku?.sizeKnown === false ? null : String(sku.size).trim()
  const colour = colourRaw ?? 'colour ?', size = sizeRaw ?? 'size ?', code = sku?.sku ?? ''
  return { colour, size, code, colourKnown: colourRaw != null, sizeKnown: sizeRaw != null, text: `${colour} · ${size} · ${code}` }
}
const labelOf = r => variantLabel(r)
export const sortVariantRows = rows => [...(rows || [])].sort((a, b) => {
  const x = labelOf(a), y = labelOf(b)
  return (x.colourKnown === y.colourKnown ? 0 : x.colourKnown ? -1 : 1) || x.colour.localeCompare(y.colour) || sizeRank(x.sizeKnown ? x.size : null) - sizeRank(y.sizeKnown ? y.size : null) || x.code.localeCompare(y.code)
})
export function groupVariantRows(rows) {
  const groups = []
  for (const r of sortVariantRows(rows)) {
    const c = labelOf(r).colour
    let g = groups[groups.length - 1]
    if (!g || g.colour !== c) { g = { colour: c, rows: [] }; groups.push(g) }
    g.rows.push(r)
  }
  return groups
}
// Days to clear across products = median weighted by revenue kept (₹), never a sum. Entries without daysToClear are ignored.
export function medianDaysToClear(evals) {
  const xs = (evals || []).filter(e => isNum(e?.daysToClear)).map(e => ({ d: e.daysToClear, w: Math.max(isNum(e.revenueKept) ? e.revenueKept : 0, 0) }))
  if (!xs.length) return null
  const total = xs.reduce((a, x) => a + x.w, 0)
  if (total <= 0) { const s = xs.map(x => x.d).sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
  xs.sort((a, b) => a.d - b.d)
  let acc = 0
  for (const x of xs) { acc += x.w; if (acc >= total / 2 - 1e-9) return x.d }
  return xs[xs.length - 1].d
}

export const priceOf = s => (isNum(s.priceNow) ? s.priceNow : isNum(s.asp) ? s.asp : null)
// Margin view of a price (privacy: no cost or margin rupees reach the browser). badge = 'OK' | 'Low' | 'Below floor' | null from the server's badge ladder;
// cm1Pct (P&L users only) = CM1 % at that price, from the CM1 % at today's price: cm1(p) = 1 - (1 - cm1Pct0) * p0 / p.
export function marginAt(sku, price) {
  const p0 = priceOf(sku)
  if (p0 == null || !isNum(price)) return { cm1Pct: null, badge: null }
  const cm1Pct = isNum(sku.cm1Pct) && price > 0 ? 1 - (1 - sku.cm1Pct) * p0 / price : null
  return { cm1Pct, badge: marginBadge(sku, price) }
}

// Lowest price that keeps the margin badge off "Below floor" (whole rupee, on the server's 5 % ladder); highest = +15% (never above MRP).
export function priceBounds(sku, { rules = RULES } = {}) {
  const p0 = priceOf(sku)
  if (p0 == null) return { minPrice: null, maxPrice: null, canDiscount: false, canRaise: false, known: false }
  let maxPrice = Math.floor(p0 * (1 + rules.priceRiseCap) + 1e-9)
  if (isNum(sku.mrp) && sku.mrp > 0) maxPrice = Math.min(maxPrice, Math.floor(sku.mrp))
  const minPrice = ladderMinPrice(sku)
  if (minPrice == null) return { minPrice: null, maxPrice, canDiscount: false, canRaise: false, known: false }
  return { minPrice, maxPrice, canDiscount: minPrice < p0, canRaise: maxPrice > p0, known: true }
}

const cover = (s, rate) => {
  const st = (s.stock || 0) + (s.putaway || 0)
  return rate > 0 ? st / rate : st > 0 ? Infinity : 0
}
const elastic = s => {
  const v = s?.elasticity?.value
  return isNum(v) && v < 0 ? { e: v, estimated: s.elasticity.estimated !== false } : { e: RULES.defaultElasticity, estimated: true }
}
const respond = (rate, p0, p, e) => (p0 > 0 && p > 0 ? rate * Math.pow(p / p0, e) : rate)
const excluded = (s, rules = RULES) => {
  if (s.notForSale) return 'Not for sale'
  if (isNum(s.discountPct) && s.discountPct > rules.maxExistingDiscount) return 'Already discounted over 30%'
  return null
}

export function variantTrigger(skus, rules = RULES) {
  const live = (skus || []).filter(s => !s.notForSale)
  if (live.length < 2) return { triggered: false, fast: [], slow: [], pairs: [] }
  const norms = live.map(s => s.rates?.normal || 0)
  const avg = norms.reduce((a, b) => a + b, 0) / live.length
  const fast = live.filter(s => (s.rates?.normal || 0) > 0 && (s.rates.normal >= avg) && cover(s, s.rates.normal) < rules.fastCoverDays)
  const pairs = []
  const slowSet = new Set()
  for (const f of fast) for (const s of live) {
    if (fast.includes(s)) continue
    if (cover(s, s.rates?.normal || 0) > rules.slowCoverDays && isSubstitutable(f, s)) { pairs.push([f.sku, s.sku]); slowSet.add(s.sku) }
  }
  const slow = live.filter(s => slowSet.has(s.sku))
  return { triggered: fast.length > 0 && slow.length > 0, fast: fast.map(s => s.sku), slow: slow.map(s => s.sku), pairs }
}

// Clearance price for a slow / dead SKU with the same guard rails. Returns { price, belowFloor, note, daysToClear }.
export function clearancePrice(sku, { targetDays = RULES.clearTargetDays, rules = RULES } = {}) {
  const p0 = priceOf(sku)
  const ex = excluded(sku, rules)
  if (sku.notForSale) return { price: null, belowFloor: false, note: 'Not for sale', daysToClear: null }
  if (ex) return { price: null, belowFloor: true, note: `${ex}: ${BELOW_FLOOR_TEXT}`, daysToClear: null }
  const b = priceBounds(sku, { rules })
  if (!b.known) return { price: null, belowFloor: false, note: 'No margin data for this SKU: profit floor cannot be checked', daysToClear: null }
  const stock = (sku.stock || 0) + (sku.putaway || 0)
  const r0 = sku.rates?.normal || 0
  const { e } = elastic(sku)
  if (!b.canDiscount) return { price: null, belowFloor: true, note: BELOW_FLOOR_TEXT, daysToClear: r0 > 0 ? stock / r0 : null }
  let price
  if (r0 <= 0) price = b.minPrice
  else {
    const need = stock / targetDays / r0
    price = need <= 1 ? p0 : Math.round(p0 * Math.pow(need, 1 / e))
    price = Math.max(b.minPrice, Math.min(price, p0))
  }
  if (price >= p0) return { price: null, belowFloor: false, note: 'No discount needed', daysToClear: r0 > 0 ? stock / r0 : null }
  const rAfter = respond(r0, p0, price, e)
  const daysToClear = rAfter > 0 ? stock / rAfter : null
  const belowFloor = r0 <= 0 ? false : daysToClear == null || daysToClear > targetDays * 1.0001
  return { price, belowFloor, note: belowFloor ? BELOW_FLOOR_TEXT : r0 <= 0 ? 'Clearance at the CM1 floor' : '', daysToClear }
}

export const defaultInputs = (rules = RULES) => ({ cm1Floor: rules.cm1Floor, switchShare: rules.switchShare, pricesBySku: {} })

// Evaluate one product. skus = payload SKUs of the product; inputs = { cm1Floor, switchShare, pricesBySku }.
export function suggestPrices(skus, inputs = {}, opts = {}) {
  const rules = opts.rules || RULES
  const inp = { ...defaultInputs(rules), ...inputs, pricesBySku: inputs.pricesBySku || {} }
  const key = skus?.[0]?.product ?? null
  const trig = variantTrigger(skus, rules)
  const out = { key, name: skus?.[0]?.subCategory ?? null, category: skus?.[0]?.category ?? null, ...trig, inputs: inp, rows: [], notes: [], revenueGain30: 0, daysGained: 0, daysToClear: null, revenueKept: 0 }
  if (!skus?.length) return out
  const liveEvent = opts.liveSaleEvent === true || (opts.saleProducts && opts.saleProducts.has?.(key))
  if (liveEvent) out.notes.push('Product is in a live sale event: no price changes')
  const fastSet = new Set(trig.fast), slowSet = new Set(trig.slow)

  // 1. decide the new price of every variant
  const price = {}, note = {}, belowFloor = {}, blocked = {}
  for (const s of skus) {
    const p0 = priceOf(s)
    price[s.sku] = p0; note[s.sku] = ''; belowFloor[s.sku] = false
    const role = fastSet.has(s.sku) ? 'fast' : slowSet.has(s.sku) ? 'slow' : 'other'
    const ex = excluded(s, rules)
    const manual = inp.pricesBySku[s.sku]
    if (liveEvent || ex || p0 == null) { blocked[s.sku] = liveEvent ? 'Live sale event' : ex; if (ex) note[s.sku] = ex; continue }
    const b = priceBounds(s, { rules })
    if (!b.known) { note[s.sku] = 'No margin data for this SKU: profit floor cannot be checked'; continue }
    const r0 = s.rates?.normal || 0
    const { e } = elastic(s)
    let target = p0
    if (isNum(manual) && manual > 0) {
      target = manual
      if (manual < p0 && manual < b.minPrice) { target = b.canDiscount ? b.minPrice : p0; note[s.sku] = 'Raised to the profit floor'; belowFloor[s.sku] = !b.canDiscount }
      if (manual > b.maxPrice) { target = Math.max(p0, b.maxPrice); note[s.sku] = 'Capped at +15% / MRP' }
    } else if (role === 'fast' && !(opts.noRaise)) {
      const stock = (s.stock || 0) + (s.putaway || 0)
      if (stock > 0 && r0 > 0 && stock / r0 < rules.fastCoverDays) {
        const need = stock / rules.fastCoverDays / r0
        const raw = Math.round(p0 * Math.pow(need, 1 / e))
        target = Math.min(raw, b.maxPrice)
        if (target <= p0) target = p0
      } else if (stock <= 0) note[s.sku] = 'Out of stock: restock first (price rise cannot help)'
    } else if (role === 'slow') {
      const c = clearancePrice(s, { cm1Floor: inp.cm1Floor, rules })
      if (c.price != null) target = c.price
      if (c.belowFloor) { belowFloor[s.sku] = true; note[s.sku] = c.note }
      else if (c.note && c.price == null) note[s.sku] = c.note
    }
    // hard stops on whatever we are about to propose
    if (target < p0 && (target < b.minPrice || !b.canDiscount)) { target = p0; belowFloor[s.sku] = true; note[s.sku] = BELOW_FLOOR_TEXT }
    if (target !== p0) {
      const m = marginAt(s, target), disc = target < p0
      if (m.badge == null || (disc && m.badge === 'Below floor')) {
        target = p0
        note[s.sku] = disc ? BELOW_FLOOR_TEXT : 'Margin is below the floor at the current price: fix cost or price first'
        if (disc) belowFloor[s.sku] = true
      }
    }
    price[s.sku] = target
  }

  // 2. demand after the change (own price response + switch share colour -> colour)
  const own = {}, after = {}
  for (const s of skus) {
    const r0 = s.rates?.normal || 0, { e } = elastic(s)
    own[s.sku] = respond(r0, priceOf(s) ?? 0, price[s.sku] ?? 0, e)
    after[s.sku] = own[s.sku]
  }
  for (const f of skus.filter(s => fastSet.has(s.sku))) {
    const targets = skus.filter(s => slowSet.has(s.sku) && isSubstitutable(f, s) && price[s.sku] < (priceOf(s) ?? 0))
    if (!targets.length || inp.switchShare <= 0) continue
    const moved = own[f.sku] * inp.switchShare
    after[f.sku] -= moved
    const w = targets.reduce((a, s) => a + (s.stock || 0) + (s.putaway || 0), 0) || 1
    for (const s of targets) after[s.sku] += moved * (((s.stock || 0) + (s.putaway || 0)) / w)
  }

  // 3. rows and totals
  let worstClear = null, gained = 0
  for (const s of skus) {
    const p0 = priceOf(s), p1 = price[s.sku]
    const r0 = s.rates?.normal || 0, r1 = after[s.sku]
    const st = (s.stock || 0) + (s.putaway || 0)
    const m0 = p0 != null ? marginAt(s, p0) : { cm1Pct: null, badge: null }
    const m1 = p1 != null ? marginAt(s, p1) : m0
    const u0 = Math.min(r0 * 30, st), u1 = Math.min(r1 * 30, st)
    const inScope = p0 != null
    const rev = inScope ? u1 * p1 - u0 * p0 : 0
    out.revenueGain30 += rev
    out.revenueKept += inScope ? u1 * p1 : 0
    const role = fastSet.has(s.sku) ? 'fast' : slowSet.has(s.sku) ? 'slow' : 'other'
    const coverBefore = cover(s, r0), coverAfter = r1 > 0 ? st / r1 : st > 0 ? Infinity : 0
    const daysToClear = r1 > 0 ? st / r1 : st > 0 ? null : 0
    if (role === 'fast' && st > 0 && isFinite(coverBefore) && isFinite(coverAfter)) gained = Math.max(gained, coverAfter - coverBefore)
    if (role === 'slow' && daysToClear != null) worstClear = worstClear == null ? daysToClear : Math.max(worstClear, daysToClear)
    const estimated = elastic(s).estimated
    out.rows.push({
      sku: s.sku, name: s.name, size: s.size ?? null, colour: s.colour ?? null, code: s.sku, label: variantLabel(s).text, sizeKnown: variantLabel(s).sizeKnown, role, stock: st,
      priceNow: p0, newPrice: p1, changePct: p0 ? p1 / p0 - 1 : 0, changed: p1 !== p0,
      cm1PctAfter: m1.cm1Pct,
      marginAfter: m1.badge,
      rateBefore: r0, rateAfter: r1, coverBefore: isFinite(coverBefore) ? coverBefore : null, coverAfter: isFinite(coverAfter) ? coverAfter : null,
      daysToClear, revenueGain30: rev,
      estimated, belowFloor: !!belowFloor[s.sku], blocked: blocked[s.sku] || null,
      note: note[s.sku] || '',
    })
  }
  out.rows = sortVariantRows(out.rows)
  out.daysGained = gained
  out.daysToClear = worstClear
  out.estimated = out.rows.some(r => r.changed && r.estimated)
  return out
}

// 'Margin after' badge for a price suggestion: OK / Low (within 5 points of the CM1 floor) / Below floor. null = cannot tell (no cost data).
export function marginAfterStatus(r, floor = RULES.cm1Floor) {
  if (r?.belowFloor) return 'Below floor'
  const p = r?.cm1PctAfter
  if (p == null || !Number.isFinite(p)) return null
  return p < floor - 1e-9 ? 'Below floor' : p < floor + 0.05 ? 'Low' : 'OK'
}
// All products to rebalance, sorted by revenue kept (desc). summary = payload; inputsByProduct = { [productKey]: inputs }.
export function groupByProduct(skus) {
  const m = new Map()
  for (const s of skus || []) { if (!m.has(s.product)) m.set(s.product, []); m.get(s.product).push(s) }
  return m
}
export function rebalanceList(summary, inputsByProduct = {}, opts = {}) {
  const res = []
  for (const [key, list] of groupByProduct(summary?.skus)) {
    if (!variantTrigger(list, opts.rules || RULES).triggered) continue
    res.push(suggestPrices(list, inputsByProduct[key] || {}, opts))
  }
  return res.sort((a, b) => b.revenueKept - a.revenueKept)
}
