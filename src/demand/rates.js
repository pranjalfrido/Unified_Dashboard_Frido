// Rates and classes. Pure. History maths for the page is precomputed by the nightly generator; these functions mirror it
// (deep-dive what-ifs, tests). `days` = chronological [{ date:'YYYY-MM-DD', stock, units, isSaleDay }].
import { RULES } from './rules.js'
import { resolveSkuRate } from './rateChoice.js'

export const mean = v => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)
export function stdDev(v) {
  if (v.length < 2) return 0
  const m = mean(v)
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))
}
export function trimmedMean(values, pct = RULES.trimPct) {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const k = Math.floor(s.length * pct)
  return mean(s.slice(k, s.length - k))
}
export function percentile(values, p) {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const pos = (s.length - 1) * p, lo = Math.floor(pos), hi = Math.ceil(pos)
  return s[lo] + (s[hi] - s[lo]) * (pos - lo)
}

// Day typing: zero stock and no orders = out of stock (excluded from every average); zero stock but orders placed = sold while
// out of stock (inferred pre-order: counts as demand on the order date); sale-event day = excluded from Normal and Best.
export function typeDay({ stock, units, isSaleDay }) {
  const u = units || 0
  if ((stock || 0) <= 0) return u > 0 ? 'soldOos' : 'oos'
  return isSaleDay ? 'sale' : 'instock'
}
export const typeDays = days => days.map(d => ({ ...d, type: typeDay(d) }))
const withType = days => (days.length && days[0].type ? days : typeDays(days))

const usableForNow = d => d.type !== 'oos'
const usableForBase = d => d.type === 'instock' || d.type === 'soldOos'

export function nowRate(days, rules = RULES) {
  const u = withType(days).filter(usableForNow).slice(-rules.nowDays)
  return mean(u.map(d => d.units || 0))
}
export function normalRate(days, rules = RULES) {
  const u = withType(days).filter(usableForBase).slice(-rules.normalDays)
  return trimmedMean(u.map(d => d.units || 0), rules.trimPct)
}
// r15 Best = best sales window (mirrors the generator): over rolling calendar windows of 7 / 15 / 30 days in the last 12 months,
// window rate = units sold in the window / in-stock days in the window (stock unknown = counts as in stock); a window qualifies with enough
// in-stock days (BEST_MIN_DAYS); Best N-day = the highest qualifying window, with its dates. excludeSale drops sale-event days from the window.
export const BEST_MIN_DAYS = { 7: 5, 15: 10, 30: 20 }
export function bestWindow(days, n, { excludeSale = false, lookbackDays = RULES.bestLookbackDays ?? 365 } = {}) {
  if (!days.length) return { rate: 0, start: null, end: null, days: 0 }
  const last = Date.parse(days[days.length - 1].date)
  const d = days.filter(x => (last - Date.parse(x.date)) / 864e5 < lookbackDays)
  let best = { rate: 0, start: null, end: null, days: 0 }
  for (let i = 0; i + n <= d.length; i++) {
    const w = d.slice(i, i + n).filter(x => !(excludeSale && x.isSaleDay))
    const ins = w.filter(x => x.stock == null || x.stock > 0).length
    if (ins < (BEST_MIN_DAYS[n] ?? n)) continue
    const rate = w.reduce((a, x) => a + (x.units || 0), 0) / ins
    if (rate > best.rate) best = { rate, start: d[i].date, end: d[i + n - 1].date, days: ins }
  }
  return best
}
export const bestRate = (days, opts) => bestWindow(days, 30, opts)

export function seasonalityIndex(monthly) {
  const by = Array.from({ length: 12 }, () => [])
  for (const m of monthly || []) if (m.month >= 1 && m.month <= 12 && Number.isFinite(m.rate)) by[m.month - 1].push(m.rate)
  const avg = by.map(a => (a.length ? mean(a) : null))
  const have = avg.filter(x => x != null)
  const overall = mean(have)
  if (!overall) return Array(12).fill(1)
  return avg.map(x => (x == null ? 1 : x / overall))
}

export const trendOf = (now, normal) => (normal > 0 ? now / normal - 1 : 0)
export function trendFactor(trend, rules = RULES) {
  const f = 1 + (trend || 0) * rules.trendDamp
  return Math.min(rules.trendCap[1], Math.max(rules.trendCap[0], f))
}
// Forecast = Normal x month seasonality x damped trend, with a low / high range from daily volatility.
export function forecastRate({ normal, seasonIdx = 1, trend = 0, sigma = 0 }, rules = RULES) {
  const rate = Math.max(0, normal * seasonIdx * trendFactor(trend, rules))
  let rel = 0.2
  if (rate > 0 && sigma > 0) rel = Math.min(RULES.forecastRangeMax, Math.max(RULES.forecastRangeMin, (1.28 * sigma) / (rate * Math.sqrt(14))))
  return { rate, low: rate * (1 - rel), high: rate * (1 + rel) }
}

export const PLAN_METHODS = ['forecast', 'now', 'normal', 'best', 'custom']
// Kept for callers/tests: the page itself uses resolveSkuRate (rateChoice.js), which this calls.
export const planningRate = (sku, method = 'forecast', customRate = null) => resolveSkuRate(sku, { method: 'custom' === method && !(customRate !== null && customRate !== '' && Number.isFinite(Number(customRate))) ? 'forecast' : method, window: 30, excludeSale: false }, {}, { customRate }).rate

export const coefVar = weekly => { const m = mean(weekly); return m > 0 ? stdDev(weekly) / m : 0 }
export function xyzClass(cv, rules = RULES) { return cv < rules.xyzCut[0] ? 'X' : cv <= rules.xyzCut[1] ? 'Y' : 'Z' }
// A = top 80% of revenue, B = next 15%, C = last 5% (the item that crosses a cut stays in the better class).
export function abcClasses(items, rules = RULES) {
  const total = items.reduce((a, b) => a + Math.max(0, b.rev || 0), 0)
  const out = {}
  let cum = 0
  for (const it of [...items].sort((a, b) => (b.rev || 0) - (a.rev || 0))) {
    const rev = Math.max(0, it.rev || 0)
    out[it.id] = total > 0 && rev > 0 ? (cum / total < rules.abcCut[0] ? 'A' : cum / total < rules.abcCut[1] ? 'B' : 'C') : 'C'
    cum += rev
  }
  return out
}

// Lifecycle from Now vs Normal, YoY and days since first sale.
export function lifecycleOf({ daysSinceFirstSale = 999, now = 0, normal = 0, yoy = null, trend = null, seasonAmp = 0, lastSaleDays = 0, abc = 'B', stock = 0 }, rules = RULES) {
  if ((lastSaleDays ?? 0) > RULES.dormantNoSaleDays || normal <= 0) return 'Dormant'
  if (daysSinceFirstSale < rules.newProductDays) return 'New'
  const t = trend ?? trendOf(now, normal)
  if ((abc === 'A' || abc === 'B') && stock > 0 && now <= normal * (1 - rules.fallenStarDrop)) return 'Fallen star'
  if (seasonAmp >= RULES.seasonAmpForSeasonal) return 'Seasonal'
  const y = yoy ?? t
  if (y <= RULES.decliningYoY || t <= RULES.decliningYoY) return 'Declining'
  if (y >= RULES.growingYoY || t >= RULES.growingYoY) return 'Growing'
  return 'Stable'
}

// supply-limited: no stock / thin cover. demand-limited: in-stock days still sell >15% below normal. both: both true.
export function whyBelowNormal({ now = 0, normal = 0, stock = 0, cover = null }, rules = RULES) {
  const c = cover ?? (normal > 0 ? stock / normal : Infinity)
  const supply = stock <= 0 || c <= rules.coverOkDays
  const demand = normal > 0 && now < normal * 0.85
  return supply && demand ? 'both' : supply && normal > 0 ? 'supply' : demand ? 'demand' : null
}
