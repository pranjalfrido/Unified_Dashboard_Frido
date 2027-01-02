// Trends & seasonality model: ONE table for Category / Sub-category / SKU. Pure functions, no React.
import { growthBoth } from './product.js'
import { skuLabel } from './format.js'
import { TRENDS_EXCLUDE_CATEGORIES } from '../config/metricTargets.js'

export const trendsExcluded = category => TRENDS_EXCLUDE_CATEGORIES.includes(category)

export const TREND_LEVELS = [['category', 'Category'], ['product', 'Product'], ['sku', 'SKU']]
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const nn = x => (x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number(x))
const ymText = ym => (ym ? `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : '')
const addMonths = (ym, n) => { const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}` }

// Month windows the generator uses (scripts/generate-demand-plan.mjs): complete months only, last 12 vs the 12 before.
export function yoyWindows(asOf) {
  const last = addMonths(String(asOf).slice(0, 7), -1)          // last complete month
  return { lastMonth: last, cur: [addMonths(last, -11), last], prev: [addMonths(last, -23), addMonths(last, -12)] }
}
// Text for under the heatmap, derived from the data.
export function monthsUsedText(summary) {
  if (!summary?.asOf) return ''
  const w = yoyWindows(summary.asOf)
  const from = (summary.firstSalesDate || '').slice(0, 7), stockFrom = (summary.firstStockDate || '').slice(0, 7)
  const range = `${ymText(stockFrom || from)} – ${ymText(w.lastMonth)}`
  return `Months used: ${range} (complete months only${from && stockFrom && from < stockFrom ? `; sales before ${ymText(stockFrom)} have no stock history, so those days are treated as in stock for the seasonality pattern` : ''}). ${summary.yoy?.windows?.thisStart ? '' : `Year-on-year compares ${ymText(w.cur[0])} – ${ymText(w.cur[1])} with ${ymText(w.prev[0])} – ${ymText(w.prev[1])}. `}Growth compares the last 30 days (and last 90 days) up to ${summary.asOf} with the same days a year earlier.`
}

// Whole product (all variants combined). Uses the maths agent's productGrowth when present; otherwise a revenue-weighted average of the variants' own growth.
export function localProductGrowth(skus) {
  const live = (skus || []).filter(s => !s.notForSale)
  const avg = f => { let w = 0, y = 0; for (const s of live) if (s[f] != null) { const x = Math.max(1, s.rev12m || 0); w += x; y += s[f] * x } return w ? y / w : null }
  return { lfl: { last30: avg('yoy30'), lastQuarter: avg('yoyQ'), trend12m: null }, total: { last30: null, lastQuarter: null, trend12m: null } }
}
const fixShape = g => ({
  lfl: { last30: nn(g?.lfl?.last30), lastQuarter: nn(g?.lfl?.lastQuarter), trend12m: nn(g?.lfl?.trend12m) },
  total: { last30: nn(g?.total?.last30), lastQuarter: nn(g?.total?.lastQuarter), trend12m: nn(g?.total?.trend12m) },
})
export function productGrowthOf(summary, productKey, productGrowthFn) {
  if (typeof productGrowthFn === 'function') { try { const g = productGrowthFn(summary, productKey); if (g) return fixShape(g) } catch { /* fall through */ } }
  return fixShape(localProductGrowth((summary?.skus || []).filter(s => s.product === productKey)))
}

// Category growth: the payload keys are growth.byCategory[cat] = { likeForLike30, total30, likeForLikeQ, totalQ }; falls back to growthBoth's nested shape.
export function categoryGrowth(summary, category) {
  const b = summary?.growth?.byCategory?.[category]
  if (b && ('likeForLike30' in b || 'total30' in b || 'likeForLikeQ' in b || 'totalQ' in b)) {
    return { likeForLike: { last30: nn(b.likeForLike30), lastQuarter: nn(b.likeForLikeQ) }, total: { last30: nn(b.total30), lastQuarter: nn(b.totalQ) } }
  }
  return growthBoth(summary, category)
}

// YoY of one row from summary.yoy: { lfl, total, mixChanged } (null parts when not computable).
const yoyPick = y => (y ? { lfl: nn(y.lfl), total: nn(y.total), mixChanged: !!y.mixChanged, newShare: nn(y.newShare) } : { lfl: null, total: null, mixChanged: false, newShare: null })
// Sales-page units / gross revenue YoY (summary.salesYoY): { unitsYoy, revYoy, unitsThis, unitsLast, revThis, revLast }
const salesPick = g => (g ? { unitsYoy: nn(g.unitsYoy), revYoy: nn(g.revYoy), unitsThis: nn(g.unitsThis), unitsLast: nn(g.unitsLast), revThis: nn(g.revThis), revLast: nn(g.revLast) } : { unitsYoy: null, revYoy: null, unitsThis: null, unitsLast: null, revThis: null, revLast: null })
const salesSku = a => (Array.isArray(a) ? salesPick({ unitsThis: a[0], unitsLast: a[1], revThis: a[2], revLast: a[3], unitsYoy: a[1] > 0 ? a[0] / a[1] - 1 : null, revYoy: a[3] > 0 ? a[2] / a[3] - 1 : null }) : salesPick(null))
export const MIN_OWN_MONTHS = 18
// r30 (item 8): 'YYYY-MM-DD' of the first sale when the row was launched after the last-year window ended (no same period last year), else null. Category rows: null.
const newSinceOf = (summary, firstSales) => {
  const end = summary?.salesYoY?.windows?.lastEnd || null
  const f = (firstSales || []).filter(Boolean).sort()[0]
  return end && f && f > end ? f : null
}

// Rows for the Trends table. level = 'category' | 'product' (= sub-category) | 'sku'.
// Row: { key, label, sub, category, product, season:number[12]|null, seasonOwn, trend12Own, yoy:{lfl,total,mixChanged}, lfl:{last30,lastQuarter}, total:{last30,lastQuarter}, trend12m, rev12m, amp }
// Seasonality / 12-month trend: the product's own when the payload has it (>= 18 months in stock), else the category pattern (own=false -> drawn lighter).
export function trendsRows(summary, level = 'category', { productGrowth } = {}) {
  if (level === 'subcategory') level = 'product'
  const season = summary?.seasonality || {}
  const ownSeason = summary?.seasonalityByProduct || {}
  const ownTrend = summary?.trend12ByProduct || {}
  const Y = summary?.yoy || {}
  const amp = m => (m ? Math.max(...m) - Math.min(...m) : null)
  const catTrend = c => { const v = summary?.seasonalityYoY?.[c]; return v == null || !(v > 0) ? null : v - 1 }
  const seasonOf = (productKey, category) => {
    const m = productKey && Array.isArray(ownSeason[productKey]) && ownSeason[productKey].length === 12 ? ownSeason[productKey] : null
    return m ? { season: m, own: true } : { season: season[category] || null, own: false }
  }
  const trendOf = (productKey, category) => {
    const v = productKey ? nn(ownTrend[productKey]) : null
    return v != null ? { v, own: true } : { v: catTrend(category), own: false }
  }
  const skus = (summary?.skus || []).filter(s => !s.notForSale && !trendsExcluded(s.category))
  const SY = summary?.salesYoY || {}
  const rev = new Map()
  const addRev = (k, v) => rev.set(k, (rev.get(k) || 0) + (v || 0))
  if (level === 'category') {
    for (const s of skus) addRev(s.category, s.rev12m)
    const names = new Set([...Object.keys(season), ...Object.keys(summary?.growth?.byCategory || {}), ...Object.keys(Y.byCategory || {}), ...rev.keys()])
    names.delete(undefined); names.delete(null); for (const c of [...names]) if (trendsExcluded(c)) names.delete(c)
    return [...names].map(category => {
      const gb = categoryGrowth(summary, category), m = season[category] || null
      return { key: category, label: category, sub: '', category, product: null, season: m, seasonOwn: true, histMonths: nn(summary?.seasonMonths?.[category]), trend12Own: true, amp: amp(m), rev12m: rev.get(category) || 0,
        yoy: yoyPick(Y.byCategory?.[category]), sales: salesPick(SY.byCategory?.[category]),
        lfl: { last30: gb.likeForLike.last30, lastQuarter: gb.likeForLike.lastQuarter }, total: { last30: gb.total.last30, lastQuarter: gb.total.lastQuarter }, trend12m: catTrend(category) }
    }).sort((a, b) => b.rev12m - a.rev12m)
  }
  if (level === 'product') {
    const by = new Map()
    for (const s of skus) { addRev(s.product, s.rev12m); if (!by.has(s.product)) by.set(s.product, s) }
    const nameOf = new Map((summary?.products || []).map(p => [p.key, p]))
    return [...by.entries()].map(([key, s]) => {
      const p = nameOf.get(key), g = productGrowthOf(summary, key, productGrowth), se = seasonOf(key, s.category), tr = trendOf(key, s.category)
      return { newSince: newSinceOf(summary, (summary?.skus || []).filter(x => x.product === key && !x.notForSale).map(x => x.firstSale)), key, label: p?.name || s.subCategory || key, sub: s.category, category: s.category, product: key, season: se.season, seasonOwn: se.own, histMonths: se.own ? nn(summary?.productHistory?.[key]?.monthsInStock) : null, trend12Own: tr.own, amp: amp(se.season), rev12m: rev.get(key) || 0,
        yoy: yoyPick(Y.byProduct?.[key]), sales: salesPick(SY.byProduct?.[key]),
        lfl: { last30: g.lfl.last30, lastQuarter: g.lfl.lastQuarter }, total: { last30: g.total.last30, lastQuarter: g.total.lastQuarter }, trend12m: g.lfl.trend12m ?? tr.v }
    }).sort((a, b) => b.rev12m - a.rev12m)
  }
  return skus.map(s => {
    const se = seasonOf(s.product, s.category), tr = trendOf(s.product, s.category)
    return { newSince: newSinceOf(summary, [s.firstSale]), key: s.sku, label: skuLabel(s), sub: s.category, category: s.category, product: s.product, season: se.season, seasonOwn: se.own, histMonths: se.own ? nn(summary?.productHistory?.[s.product]?.monthsInStock) : null, trend12Own: tr.own, amp: amp(se.season), rev12m: s.rev12m || 0,
      yoy: { lfl: nn(s.yoy12), total: null, mixChanged: false, newShare: null }, sales: salesSku(SY.bySku?.[s.sku]),
      lfl: { last30: nn(s.yoy30), lastQuarter: nn(s.yoyQ) }, total: { last30: null, lastQuarter: null }, trend12m: tr.v }
  }).sort((a, b) => b.rev12m - a.rev12m)
}

// Heading line for the YoY windows from summary.yoy.windows.
export function yoyWindowsText(summary) {
  const w = summary?.yoy?.windows
  if (!w?.thisStart) return ''
  return `Demand year-on-year (units per in-stock day, added up over the SKUs): ${w.thisStart} – ${w.thisEnd} compared with ${w.lastStart} – ${w.lastEnd}.`
}

// ---- YoY re-check from weekly history (used by the test and docs/demand/YOY_EXAMPLES.md) ----
// weeksByProduct: Map/obj productKey -> [{w, units, inStockDays}]. A week belongs to the month of its Monday date.
// Days = in-stock days, plus the out-of-stock days of a week that still had sales (the generator also counts days with a sale). Rate = units / days summed over the products of the category; YoY = rate(last 12 complete months) / rate(12 months before) - 1.
export function yoyFromWeeks(weekLists, asOf) {
  const win = yoyWindows(asOf)
  const inR = (ym, [a, b]) => ym >= a && ym <= b
  const mk = () => ({ units: 0, days: 0, months: new Map() })
  const acc = { cur: mk(), prev: mk() }
  for (const weeks of weekLists) for (const x of weeks || []) {
    const ym = String(x.w).slice(0, 7)
    const t = inR(ym, win.cur) ? acc.cur : inR(ym, win.prev) ? acc.prev : null
    if (!t) continue
    const days = (x.inStockDays || 0) + ((x.units || 0) > 0 ? (x.oosDays || 0) : 0), units = x.units || 0
    t.units += units; t.days += days
    const m = t.months.get(ym) || { units: 0, days: 0 }; m.units += units; m.days += days; t.months.set(ym, m)
  }
  // like the generator: a rate per month (units per in-stock day), then the mean of the monthly rates
  const rate = t => { const r = [...t.months.values()].filter(m => m.days > 0).map(m => m.units / m.days); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null }
  const rc = rate(acc.cur), rp = rate(acc.prev)
  const out = t => ({ units: t.units, days: t.days, months: t.months.size })
  return { windows: win, cur: out(acc.cur), prev: out(acc.prev), rateCur: rc, ratePrev: rp, yoy: rc != null && rp ? rc / rp - 1 : null, unitsYoy: acc.prev.units > 0 ? acc.cur.units / acc.prev.units - 1 : null }
}
