// Product roll-up, health matrix, KPIs, calendar, lists, trends. Pure; reads plan rows (plan.js) and payload skus.
import { RULES, STATUS_ORDER, HEALTH_BUCKETS } from './rules.js'
import { addDays, daysBetween, toDateStr, sortByGapLoss } from './plan.js'
import { resolveSkuRate } from './rateChoice.js'

const idxCache = new WeakMap()
const skuIndex = summary => {
  let m = idxCache.get(summary)
  if (!m) { m = new Map((summary?.skus || []).map(s => [s.sku, s])); idxCache.set(summary, m) }
  return m
}
const sum = (a, f) => a.reduce((x, r) => x + (f(r) || 0), 0)
const sellable = rows => rows.filter(r => !r.notForSale)

// Demand-weighted availability = Normal demand of variants in stock with cover > 7 days / Normal demand of all variants.
export function productAvailability(skus, rules = RULES) {
  const live = (skus || []).filter(s => !s.notForSale)
  const total = sum(live, s => s.rates?.normal)
  const stock = sum(live, s => s.stock)
  if (total <= 0) return { availability: null, effectivelyOos: false, inStockNormal: 0, totalNormal: 0 }
  const ok = sum(live.filter(s => (s.rates?.normal || 0) > 0 && (s.stock || 0) / s.rates.normal > rules.coverOkDays), s => s.rates.normal)
  const availability = ok / total
  return { availability, effectivelyOos: stock > 0 && availability < rules.effectivelyOosAvailability, inStockNormal: ok, totalNormal: total }
}

// Last GRN of a product = latest GRN date over its SKUs, quantity = SUM of those SKUs' receipts on that date (a GRN is many partial lines).
export function productLastGrn(skus) {
  let date = null, qty = 0
  for (const s of skus || []) { if (!s.lastGrn) continue; if (!date || s.lastGrn > date) { date = s.lastGrn; qty = s.lastGrnQty || 0 } else if (s.lastGrn === date) qty += s.lastGrnQty || 0 }
  return date ? { date, qty } : null
}
// Product-level run-out: the SAME calculation as the SKU rows (plan.js runOutDays), pooled over the sellable variants that have a planning rate:
//   sum(max(0, stock + putaway - backlog)) / sum(rate). Returns { coverDays, runsOutDate } (both null when no variant has a rate).
export function productRunOut(rows, today) {
  const live = sellable(rows).length ? sellable(rows) : rows
  const sel = live.filter(r => r.rate > 0)
  const rate = sum(sel, r => r.rate)
  if (!(rate > 0)) return { coverDays: null, runsOutDate: null }
  const days = sum(sel, r => Math.max(0, (r.stock || 0) + (r.putaway || 0) - (r.backlog || 0))) / rate
  return { coverDays: days, runsOutDate: today ? addDays(today, Math.floor(days)) : null }
}

export function healthBucket(p) {
  if (p.status === 'Not for sale') return null
  if (p.status === 'Critical' || p.effectivelyOos) return 'critical'
  if (p.rows.some(r => r.lifecycle === 'Fallen star' && !r.notForSale)) return 'fallenStar'
  if (p.status === 'Overdue' || p.status === 'Order now' || p.status === 'Order soon' || p.status === 'Watch') return 'watch'
  if (p.status === 'Overstock') return 'overstock'
  return p.lifecycle === 'Stable' ? 'stable' : 'healthy'
}

export function rollupProducts(plan, summary) {
  const idx = skuIndex(summary)
  const groups = new Map()
  for (const r of plan.rows) { if (!groups.has(r.product)) groups.set(r.product, []); groups.get(r.product).push(r) }
  const meta = new Map((summary?.products || []).map(p => [p.key, p]))
  const out = []
  for (const [key, rows] of groups) {
    const live = sellable(rows)
    const skus = rows.map(r => idx.get(r.sku)).filter(Boolean)
    const av = productAvailability(skus)
    const statuses = (live.length ? live : rows).map(r => r.status)
    const status = statuses.reduce((b, s) => (STATUS_ORDER.indexOf(s) < STATUS_ORDER.indexOf(b) ? s : b), statuses[0])
    const top = [...(live.length ? live : rows)].sort((a, b) => (idx.get(b.sku)?.rev12m || 0) - (idx.get(a.sku)?.rev12m || 0))[0]
    const m = meta.get(key)
    const ro = productRunOut(rows, plan.today)
    const p = {
      key, name: m?.name ?? rows[0].subCategory, category: rows[0].category, source: rows[0].source, rows, variants: rows.length > 1 ? rows : [],
      status, lifecycle: top.lifecycle, abc: top.abc, why: top.why,
      availability: av.availability, effectivelyOos: av.effectivelyOos,
      stock: sum(live, r => r.stock), coverDays: ro.coverDays, runsOutDate: ro.runsOutDate, normalDemand: av.totalNormal, planRate: sum(live, r => r.rate),
      orderCost: sum(live, r => r.orderCost), orderUnits: sum(live, r => r.orderQty), costMissing: live.some(r => r.orderQty > 0 && r.orderCost == null),
      salesAtRisk30: sum(live, r => r.salesAtRisk30), salesAtRisk: sum(live, r => r.salesAtRisk),
      gapLoss: sum(live, r => r.gapLoss), gapDays: Math.max(0, ...live.map(r => r.gapDays || 0)), lostInGapUnits: sum(live, r => r.lostInGapUnits),
      noCostSkus: live.filter(r => !r.costKnown).length,
      flags: [...new Set(rows.flatMap(r => r.flags))],
    }
    if (av.effectivelyOos) p.flags.unshift('Effectively out of stock')
    p.bucket = healthBucket(p)
    out.push(p)
  }
  return out
}

export function healthMatrix(products) {
  return HEALTH_BUCKETS.map(b => {
    const list = products.filter(p => p.bucket === b.bucket)
    return { ...b, count: list.length, salesAtRisk30: sum(list, p => p.salesAtRisk30), orderCost: sum(list, p => p.orderCost), keys: list.map(p => p.key) }
  })
}

export function topCritical(products, n = 5) {
  return products.filter(p => p.bucket === 'critical').sort((a, b) => b.gapLoss - a.gapLoss || b.salesAtRisk30 - a.salesAtRisk30).slice(0, n).map(p => {
    const worst = sortByGapLoss(p.rows.filter(r => !r.notForSale).length ? p.rows.filter(r => !r.notForSale) : p.rows)[0]
    return { key: p.key, name: p.name, source: p.source, gapLoss: p.gapLoss, gapDays: p.gapDays, lostInGapUnits: p.lostInGapUnits, backlogDays: worst.backlogDays, salesAtRisk30: p.salesAtRisk30, runsOutDate: p.runsOutDate ?? worst.runsOutDate, orderBy: worst.orderBy, overdue: !!worst.overdue, coverDays: p.coverDays ?? worst.coverDays, lt: worst.lt, availability: p.availability, effectivelyOos: p.effectivelyOos, sku: worst.sku }
  })
}

export function summaryKpis(plan, products, summary, today) {
  const idx = skuIndex(summary)
  const live = sellable(plan.rows)
  const nowRows = live.filter(r => (r.status === 'Critical' || r.status === 'Overdue' || r.status === 'Order now') && r.orderQty > 0)
  const over = live.filter(r => r.status === 'Overstock')
  const overUnits = r => {
    const limit = r.source === 'Import' ? RULES.overstockDays.Import : RULES.overstockDays.other
    return Math.max(0, r.stock + r.putaway - r.rate * limit)
  }
  const gb = growthBoth(summary)
  const why = { supply: 0, demand: 0, both: 0 }
  let lost = 0, lostUnits = 0, f90 = 0, f90Rev = 0
  for (const r of live) {
    const s = idx.get(r.sku)
    if (!s) continue
    const asp = s.asp || 0
    lost += (s.lostUnits90 || 0) * asp; lostUnits += s.lostUnits90 || 0
    f90 += (s.rates?.forecast || 0) * RULES.forecastHorizonDays; f90Rev += (s.rates?.forecast || 0) * RULES.forecastHorizonDays * asp
    if (s.why) {
      const sup = ((s.lostUnits90 || 0) / 3) * asp
      const dem = Math.max(0, (s.rates?.normal || 0) - (s.rates?.now || 0)) * 30 * asp
      if (s.why === 'supply') why.supply += sup
      else if (s.why === 'demand') why.demand += dem
      else why.both += sup + dem
    }
  }
  return {
    criticalCount: products.filter(p => p.bucket === 'critical').length, criticalSkus: live.filter(r => r.status === 'Critical').length,
    salesAtRisk30: sum(live, r => r.salesAtRisk30),
    overdueCount: live.filter(r => r.overdue).length, gapLossTotal: sum(live, r => r.gapLoss),
    noCostCount: summary?.noCostSkus != null ? (Array.isArray(summary.noCostSkus) ? summary.noCostSkus.length : Number(summary.noCostSkus) || 0) : live.filter(r => !r.costKnown).length,
    lostToStockouts90: lost, lostUnits90: lostUnits,
    toOrderNow: { cost: sum(nowRows, r => r.orderCost), skus: nowRows.length, units: sum(nowRows, r => r.orderQty), costMissing: nowRows.filter(r => r.orderCost == null).length },
    overstock: { cost: sum(over, r => overUnits(r) * (r.unitCost || 0)), count: over.length, units: sum(over, overUnits) },
    forecast90: { units: f90, revenue: f90Rev, growthVsLY: gb.likeForLike.lastQuarter, growthLikeForLike: gb.likeForLike.lastQuarter, growthTotal: gb.total.lastQuarter, growthNote: gb.note },
    whyBelowNormal: why,
    asOf: summary?.asOf ?? null, today: toDateStr(today ?? summary?.asOf ?? new Date()),
  }
}

const mondayOf = s => { const d = new Date(Date.parse(toDateStr(s))); const k = (d.getUTCDay() + 6) % 7; return addDays(s, -k) }
const SOURCES = ['Import', 'Domestic', 'In-house']
// Order-by calendar: Overdue bucket + the next N weeks (Mon-Sun, starting this week) grouped by source.
export function orderCalendar(rows, today, weeks = RULES.calendarWeeks) {
  const start = mondayOf(today)
  const blank = (weekStart, weekEnd) => ({ weekStart, weekEnd, bySource: { Import: [], Domestic: [], 'In-house': [] }, count: 0, cost: 0 })
  const overdue = blank(null, null)
  const cal = Array.from({ length: weeks }, (_, i) => blank(addDays(start, i * 7), addDays(start, i * 7 + 6)))
  for (const r of rows) {
    if (r.notForSale || !(r.orderQty > 0) || !r.orderBy) continue
    const it = { sku: r.sku, product: r.product, name: r.name, source: r.source, orderBy: r.orderBy, qty: r.orderQty, cost: r.orderCost, status: r.status, gapDays: r.gapDays, gapLoss: r.gapLoss }
    let slot = null
    if (r.orderBy < toDateStr(today)) slot = overdue
    else { const w = Math.floor(daysBetween(start, r.orderBy) / 7); if (w >= 0 && w < weeks) slot = cal[w] }
    if (!slot) continue
    ;(slot.bySource[SOURCES.includes(r.source) ? r.source : 'Domestic']).push(it)
    slot.count++; slot.cost += r.orderCost || 0
  }
  return { overdue, weeks: cal }
}

// r15: `choice` (d.rateChoice) makes `best` follow the page-wide Best window / exclude-sale choice (each SKU's own window); without it = payload rates.best (30-day).
export function supplyDemandLists(rows, summary, choice = null) {
  const idx = skuIndex(summary)
  const out = { supply: [], demand: [], both: [] }
  for (const r of sellable(rows)) {
    const s = idx.get(r.sku)
    const why = s?.why ?? r.why
    if (!why || !out[why]) continue
    out[why].push({
      sku: r.sku, product: r.product, name: r.name, source: r.source, why, status: r.status, now: s?.rates?.now ?? null, normal: s?.rates?.normal ?? null, best: s ? (choice ? resolveSkuRate(s, { ...choice, method: 'best' }, { summary }).rate : s.rates?.best ?? null) : null,
      stock: r.stock, stockByWh: s?.stockByWh ?? null, lostUnits90: s?.lostUnits90 ?? 0, salesAtRisk30: r.salesAtRisk30, lastAdPush: s?.lastAdPush ?? null,
      gapRs: Math.max(0, (s?.rates?.normal || 0) - (s?.rates?.now || 0)) * 30 * (s?.asp || 0),
    })
  }
  const key = w => (w === 'supply' ? 'salesAtRisk30' : 'gapRs')
  for (const w of Object.keys(out)) out[w].sort((a, b) => (b[key(w)] || 0) - (a[key(w)] || 0))
  return out
}

const nn = x => (x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number(x))
// Growth shown both ways: like-for-like (same SKUs in both years) and total (incl. new SKUs). Falls back to the old single keys.
export function growthBoth(summary, categoryKey = null) {
  const g = summary?.growth || {}
  const src = categoryKey ? g.byCategory?.[categoryKey] : g
  const lfl = src?.likeForLike, tot = src?.total
  if (!lfl && !tot) {
    // old payload (or a category without data): single keys, which were like-for-like in intent
    const old = categoryKey ? null : g
    return {
      likeForLike: { last30: nn(old?.last30VsLY), lastQuarter: nn(old?.lastQuarterVsLY), skus: null },
      total: { last30: null, lastQuarter: null },
      note: old && (old.last30VsLY != null || old.lastQuarterVsLY != null) ? 'Old payload: only one growth figure available (like-for-like not split from total).' : 'Growth not available.',
    }
  }
  return {
    likeForLike: { last30: nn(lfl?.last30), lastQuarter: nn(lfl?.lastQuarter), skus: nn(lfl?.skus) },
    total: { last30: nn(tot?.last30), lastQuarter: nn(tot?.lastQuarter) },
    note: 'Like-for-like compares only SKUs that sold in both years; total also counts new SKUs, so it is higher when the range is growing.',
  }
}

export function trendsView(summary, plan, n = 10) {
  const idx = skuIndex(summary)
  const heatmap = Object.entries(summary?.seasonality || {}).map(([category, months]) => ({ category, months, amp: Math.max(...months) - Math.min(...months), yoy: summary.seasonalityYoY?.[category] ?? null, growthBoth: growthBoth(summary, category) }))
  const by = new Map()
  for (const r of plan?.rows || []) {
    if (r.notForSale) continue
    const s = idx.get(r.sku)
    if (!s || s.yoy30 == null) continue
    const p = by.get(r.product) || { key: r.product, name: r.name, category: r.category, w: 0, yoyW: 0, rev12m: 0 }
    const w = Math.max(1, s.rev12m || 0)
    p.w += w; p.yoyW += s.yoy30 * w; p.rev12m += s.rev12m || 0
    by.set(r.product, p)
  }
  const list = [...by.values()].map(p => ({ key: p.key, name: p.name, category: p.category, yoy30: p.yoyW / p.w, rev12m: p.rev12m })).filter(p => p.rev12m > 0)
  return {
    heatmap, growth: summary?.growth ?? null, growthBoth: growthBoth(summary),
    fastestGrowing: [...list].sort((a, b) => b.yoy30 - a.yoy30).slice(0, n),
    fastestFalling: [...list].sort((a, b) => a.yoy30 - b.yoy30).slice(0, n),
  }
}

export function filterRows(rows, f = {}) {
  const q = f.search ? String(f.search).toLowerCase() : null
  return rows.filter(r =>
    (!f.source || r.source === f.source) && (!f.category || r.category === f.category) && (!f.abc || r.abc === f.abc) &&
    (!f.lifecycle || r.lifecycle === f.lifecycle) && (!f.status || r.status === f.status) &&
    (!q || r.sku.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q)))
}

// Rows that run out BEFORE the first inbound PO arrives (valid open PO with an ETA). gapDays = days between run-out and the ETA
// (same logic as plan.js gapBefore: min(ETA, lead time) - days of stock). lostRupees = forecast rate x gapDays x asp. Sorted by lostRupees desc.
export function stockoutBeforeInbound(rows) {
  return (rows || []).filter(r => !r.notForSale && r.inboundEta && r.gapBeforeInbound > 0)
    .map(r => ({ sku: r.sku, product: r.product, subCategory: r.subCategory, category: r.category, stockoutDate: r.runsOutDate, inboundEta: r.inboundEta, gapDays: r.gapBeforeInbound, lostRupees: r.gapBeforeLoss || 0, lostUnits: (r.forecastRate || 0) * r.gapBeforeInbound }))
    .sort((a, b) => b.lostRupees - a.lostRupees)
}

// Growth vs last year for the WHOLE product (all its variants combined), never per variant.
// Per SKU the payload has yoy30 / yoyQ = this-year rate / same-window-last-year rate - 1 (per in-stock day, like-for-like).
// Last-year rate of a SKU = current rate / (1 + yoy). Current rate = rates.now for the last 30 days, rates.normal for the last quarter.
//  like-for-like = sum(current rate of SKUs that also sold last year) / sum(their last-year rate) - 1   (new SKUs left out)
//  total         = sum(current rate of ALL SKUs) / sum(last-year rate of SKUs that sold last year) - 1  (new SKUs count as extra growth)
// trend12m (needs the history payload): last 52 weeks vs the 52 before. like-for-like = units per in-stock day; total = plain units.
// Anything without data is null.
export function productGrowth(summary, productKey, history = null) {
  const skus = (summary?.skus || []).filter(s => s.product === productKey && !s.notForSale)
  const calc = (yoyKey, rateKey) => {
    let cur = 0, curAll = 0, ly = 0, n = 0
    for (const s of skus) {
      const r = s.rates?.[rateKey] || 0, y = s[yoyKey]
      curAll += r
      if (y != null && Number.isFinite(y) && y > -1) { cur += r; ly += r / (1 + y); n++ }
    }
    return { lfl: ly > 0 ? cur / ly - 1 : null, total: ly > 0 ? curAll / ly - 1 : null, skus: n }
  }
  const a = calc('yoy30', 'now'), q = calc('yoyQ', 'normal')
  // payload built with the sum-of-SKU-rates method (growth.byProduct): the product's own 30-day / quarter figures replace the per-SKU rebuild
  const gp = summary?.growth?.byProduct?.[productKey]
  if (gp) { a.lfl = nn(gp.likeForLike30); a.total = nn(gp.total30); q.lfl = nn(gp.likeForLikeQ); q.total = nn(gp.totalQ) }
  let t12 = { lfl: null, total: null }
  const w = history?.weeks
  if (Array.isArray(w) && w.length >= 104) {
    const sl = x => ({ u: sum(x, k => k.units), d: sum(x, k => k.inStockDays) })
    const cur = sl(w.slice(-52)), prev = sl(w.slice(-104, -52))
    if (prev.u > 0) t12.total = cur.u / prev.u - 1
    if (prev.u > 0 && prev.d > 0 && cur.d > 0) t12.lfl = (cur.u / cur.d) / (prev.u / prev.d) - 1
  }
  return {
    lfl: { last30: a.lfl, lastQuarter: q.lfl, trend12m: t12.lfl, skus: a.skus },
    total: { last30: a.total, lastQuarter: q.total, trend12m: t12.total },
  }
}

// ── phone product page (r8): plain-words status sentence + product-level order maths ──
// p = rolled-up product (rollupProducts), today = 'YYYY-MM-DD'. Returns { tone: 'bad'|'warn'|'ok', head, parts: string[] }.
// Arrival if ordered today = today + the longest lead time among the rows that need an order.
export function productStatusLine(p, today, fmtDate = s => s, fmtMoney = v => String(Math.round(v))) {
  const live = sellable(p.rows)
  const rows = live.length ? live : p.rows
  const need = rows.filter(r => r.orderQty > 0)
  const lt = Math.max(0, ...(need.length ? need : rows).map(r => r.lt || 0))
  const arrive = lt ? addDays(today, lt) : null
  const runs = p.runsOutDate !== undefined ? p.runsOutDate : productRunOut(p.rows, today).runsOutDate   // product-level run-out (one calculation, same as Cover)
  const inbound = sum(rows, r => r.openPo)
  const oos = p.effectivelyOos || p.stock <= 0
  const gap = Math.round(p.gapDays || 0)
  const bad = p.status === 'Critical' || p.status === 'Overdue' || gap > 0
  const warn = !bad && (p.status === 'Order now' || p.status === 'Order soon' || p.status === 'Watch')
  const tone = bad ? 'bad' : warn ? 'warn' : 'ok'
  const head = p.status === 'Overstock' ? 'Overstocked.' : bad ? 'Critical.' : warn ? 'Watch.' : 'Healthy.'
  const parts = []
  // r29: 'Out of stock now' only when there is no stock; with stock left in slow variants say what 'effectively' means (3D Eye Mask: 2,262 units, banner said out of stock)
  if (p.stock <= 0) parts.push('Out of stock now.')
  else if (oos) parts.push('Effectively out of stock: the variants buyers pick most are out.')
  else if (runs) parts.push(`Runs out ${fmtDate(runs)}.`)
  parts.push(inbound > 0 ? `${Math.round(inbound).toLocaleString('en-IN')} units are on the way.` : 'No PO on the way.')
  if (need.length && arrive) parts.push(`If ordered today, stock arrives ${fmtDate(arrive)}${gap > 0 ? `, so ${gap} days out of stock (about ${fmtMoney(p.gapLoss)} sales lost)` : ''}.`)
  else if (!need.length && !bad) parts.push('Nothing to order now.')
  return { tone, head, parts, gap, arrive }
}

// Product-level "Why order N" lines: the same maths as the desktop order maths, summed over the sellable variants.
// Lines: need = rate x (lead + review), safety, backlog, available (stock + putaway + open PO), then carton rounding so lines add up to the order qty.
export function productOrderLines(rows) {
  const live = sellable(rows).length ? sellable(rows) : rows
  const need = sum(live, r => r.rate * ((r.lt || 0) + (r.review || 0)))
  const safety = sum(live, r => r.rate * (r.targetDoi || 0)) - need
  const backlog = sum(live, r => r.backlog)
  const avail = sum(live, r => (r.stock || 0) + (r.putaway || 0) + (r.openPo || 0))
  const qty = sum(live, r => r.orderQty)
  const round = qty - (need + safety + backlog - avail)
  const dem = live.filter(r => r.orderQty > 0)
  const src = dem.length ? dem : live
  const lt = Math.round(Math.max(0, ...src.map(r => r.lt || 0))), review = Math.round(Math.max(0, ...src.map(r => r.review || 0)))
  return { need, safety, backlog, avail, qty, round, lt, review, rate: sum(live, r => r.rate) }
}

// r12: per-SKU need vs coming vs extra/short, for the "Why order N" card. Same numbers as the planner (plan rows; qty = edited qty when the buyer edited it).
//   need = rate x target days (lead + review + safety); have = stock + putaway + open PO - backlog; extra = have - need (negative = short);
//   order = the SKU's order qty; rounding = order - max(0, need - have) (carton rounding or a buyer edit), shown on the line.
// total = sum of the SKU orders = the headline. mixOff = the product as a whole is covered (sum have >= sum need) but some SKU still has to order.
export function productOrderMix(rows, edits = null) {
  const live = sellable(rows)   // same rows as the headline (p.orderUnits): not-for-sale SKUs are never ordered
  const qtyOf = r => (edits?.[r.sku]?.qty != null ? edits[r.sku].qty : r.orderQty) || 0
  const lines = live.map(r => {
    const need = (r.rate || 0) * (r.targetDoi || 0), have = (r.stock || 0) + (r.putaway || 0) + (r.openPo || 0) - (r.backlog || 0)
    const order = qtyOf(r)
    return { sku: r.sku, need, stock: r.stock || 0, inbound: r.openPo || 0, inboundEta: r.inboundEtaUsed || r.inboundEta || null, etaAssumed: !!r.inboundEtaAssumed, shortUntil: r.shortUntilInbound || 0, have, extra: have - need, order, rounding: order - Math.max(0, need - have) }
  }).sort((a, b) => b.order - a.order || a.extra - b.extra)
  const total = sum(lines, l => l.order), needTotal = sum(lines, l => l.need), haveTotal = sum(lines, l => l.have)
  const enough = haveTotal >= needTotal - 1e-9
  // r13: imbalanced = some SKU has extra AND some SKU is short, beyond a small tolerance (> 5 % of its need, or >= 10 units). Shown even when the product orders 0.
  const tol = l => Math.max(0, Math.min(10, 0.05 * l.need))   // a deviation counts when |extra| > 5 % of need, but never needs more than 10 units
  // A SKU is SHORT when extra < 0 (beyond tolerance) OR it runs out before its inbound lands and is short until then (beyond tolerance).
  const big = (v, l) => v > Math.max(0.5, tol(l)) || v >= 10
  const exLines = lines.filter(l => big(l.extra, l)), shLines = lines.filter(l => big(-l.extra, l) || big(l.shortUntil, l))
  const imbalanced = exLines.length > 0 && shLines.length > 0
  return { lines, total, needTotal, haveTotal, enough, imbalanced, mixOff: imbalanced, extraTotal: sum(lines.filter(l => l.extra > 0), l => l.extra), shortTotal: sum(lines.filter(l => l.extra < 0), l => -l.extra) }
}

// r13: "Expedite PO <code> (ETA <date>) — gap N d" for a SKU that is Critical only because its inbound arrives after it runs out (order 0). null otherwise.
export function expediteLine(r, fmt = d => d, gap = r?.gapDays) {
  const e = r?.expedite
  if (!e) return null
  const eta = r.inboundEtaUsed || e.eta
  return `Expedite ${e.po ? `PO ${e.po}` : 'the open PO'}${eta ? ` (ETA ${fmt(eta)})` : ''}${Math.round(gap || 0) > 0 ? ` — gap ${Math.round(gap)} d` : ''}`
}
// r15: "Order N now (arrives ~<date>)" for a SKU that gets an order; arrival = today + the SKU's lead time.
export function orderNowLine(r, fmt = d => d, qty = null) {
  const n = qty ?? r?.orderQty
  if (!(n > 0)) return null
  return `Order ${Math.round(n).toLocaleString('en-IN')} now${r.orderArrives ? ` (arrives ~${fmt(r.orderArrives)})` : ''}`
}
// Both actions of one Critical SKU, in order: [order line?, expedite line?]
// Variants table action: where the What-if card's air-ship applies (there is a gap to cover) the action reads 'Order + air-ship N' (or 'Air-ship N' when no order is needed)
export const airShipText = (r, air) => (air && air.units > 0 ? `${(r?.orderQty || 0) > 0 ? 'Order + air-ship' : 'Air-ship'} ${Math.round(air.units).toLocaleString('en-IN')}` : null)
export const skuActions = (r, fmt, qty = null, gap = r?.gapDays) => (r?.expedite ? [orderNowLine(r, fmt, qty), expediteLine(r, fmt, gap)].filter(Boolean) : [])
// Product level: the worst SKU (largest gap) and the number of POs to expedite. (largest gap) and the number of POs to expedite.
export function productExpedite(rows, fmt) {
  const list = sellable(rows).filter(r => r.expedite).sort((a, b) => (b.gapDays || 0) - (a.gapDays || 0) || (b.inboundGapDays || 0) - (a.inboundGapDays || 0))
  if (!list.length) return null
  const pos = new Set(list.map(r => r.expedite.po || r.sku))
  // r30: the gap in the note is the PRODUCT gap (the Gap column of Planner / Critical / drawer): the longest days out of stock among the sellable variants
  const pg = Math.max(0, ...sellable(rows).map(r => r.gapDays || 0))
  return { skus: list.length, actions: [...(list.length === 1 || pos.size === 1 ? skuActions(list[0], fmt, null, pg) : [orderNowLine(list[0], fmt)].filter(Boolean)), ...(list.length === 1 || pos.size === 1 ? [] : [`${pos.size} POs to expedite (worst: ${list[0].sku.replace(/^FR-/, '')}, gap ${Math.round(pg)} d)`])], pos: pos.size, worst: list[0], text: list.length === 1 || pos.size === 1 ? expediteLine(list[0], fmt, pg) : `${pos.size} POs to expedite (worst: ${list[0].sku.replace(/^FR-/, '')}, gap ${Math.round(pg)} d)` }
}

// r13: heading and text of the per-SKU supply mix card
export const mixHeading = mix => (mix.total > 0 ? `Why order ${Math.round(mix.total).toLocaleString('en-IN')}` : 'Supply mix')
export function mixText(mix) {
  if (mix.total <= 0) return 'No order needed, but the mix is off. Some SKUs have extra stock while others run out before their inbound arrives.'
  if (mix.enough) return 'Total stock + inbound covers the product; the mix is off. Some SKUs have extra while others are short, so each SKU is ordered for its own need.'
  return 'Some SKUs have extra while others are short, so each SKU is ordered for its own need.'
}

// r26: the action lines of a cell collapsed to ONE short red line ("Expedite 2 POs · gap 27 d"); the full lines go in the tooltip.
export function shortAction(lines) {
  const ls = (lines || []).filter(Boolean)
  if (!ls.length) return null
  const multi = ls.map(t => /^(\d+) POs to expedite \(worst: .*?gap (\d+) d\)/.exec(t)).find(Boolean)
  if (multi) return `Expedite ${multi[1]} POs · gap ${multi[2]} d`
  const one = ls.map(t => /^Expedite .*gap (\d+) d$/.exec(t)).find(Boolean)
  if (one) return `Expedite 1 PO · gap ${one[1]} d`
  if (ls.some(t => /^Expedite /.test(t))) return 'Expedite 1 PO'
  const ord = ls[0].replace(/ \(arrives.*\)$/, '')
  return ord
}
