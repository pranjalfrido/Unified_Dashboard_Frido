// Pure helpers for the Trends tab and the product deep-dive (colour scale, chart series, what-if wiring). No React.
import { planSku, withSkuOverride, addDays } from '../plan.js'

const lerp = (a, b, t) => Math.round(a + (b - a) * t)
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const LO = hex('#f1f4f2'), MID = hex('#cfe3d6'), HI = hex('#2f7a55')

// Seasonality index (1.00 = average month) -> cell colour. 0.5 and below = palest, 1.0 = light green, 1.7+ = deep green.
export function heatColor(v) {
  if (v == null || !Number.isFinite(v)) return { bg: '#f6f7f6', fg: '#9aa39e' }
  const t = Math.max(0, Math.min(1, (v - 0.5) / 1.2))
  const [a, b, tt] = t < 0.42 ? [LO, MID, t / 0.42] : [MID, HI, (t - 0.42) / 0.58]
  const rgb = [0, 1, 2].map(i => lerp(a[i], b[i], tt))
  return { bg: `rgb(${rgb.join(',')})`, fg: t > 0.62 ? '#ffffff' : '#1d2520' }
}

export const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

// Weekly history -> bars + forecast band. weeks: [{w, units, oosDays, inStockDays}], rate = forecast units/day.
// A week is "out of stock" when it had 4+ KNOWN zero-stock days; "no stock data" (unk) when 4+ of its days have unknown stock status
// (before the stock history starts, or days with no inventory page data). Unknown is never out of stock. Forecast covers `horizon` weeks after the last week.
export function buildHistorySeries(weeks, { forecast = 0, low = null, high = null, horizon = 13 } = {}) {
  const bars = (weeks || []).map(x => { const unk = (x.unkDays || 0) >= 4; return { w: x.w, units: x.units || 0, unk, oos: !unk && (x.oosDays || 0) >= 4, soldWhileOos: x.soldWhileOos || 0 } })
  const last = bars.length ? bars[bars.length - 1].w : null
  const fc = []
  if (last && forecast != null) {
    for (let i = 1; i <= horizon; i++) fc.push({ w: addDays(last, 7 * i), mid: forecast * 7, low: (low ?? forecast * 0.8) * 7, high: (high ?? forecast * 1.25) * 7 })
  }
  const max = Math.max(1, ...bars.map(b => b.units), ...fc.map(f => f.high))
  return { bars, fc, max: niceMax(max) }
}

// r30 (O3): the history chart shows up to 104 weeks, but only from the first sale: a young product has fewer. The heading says how much it really shows.
export function historySpanText(nWeeks, maxWeeks = 104) {
  const n = Math.min(Math.max(0, nWeeks || 0), maxWeeks)
  if (!n) return 'no history yet'
  const months = Math.max(1, Math.round((n * 7) / 30.44))
  return n >= maxWeeks ? 'last 24 months' : `last ${months} month${months === 1 ? '' : 's'}`
}

// Legend / caption text of the history charts.
export const STOCK_CHART_CAPTION = 'Grey = out of stock · hatched = no stock data · dashed = forecast'
// "20 Oct" from summary.stockHistoryStart (falls back to stockDataFrom). null when the payload has no stock history date.
export function stockFromText(summary) {
  const s = summary?.stockHistoryStart || summary?.stockDataFrom
  if (!s) return null
  const [, m, d] = String(s).slice(0, 10).split('-')
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return m && d ? `${Number(d)} ${MON[Number(m) - 1]}` : null
}
// Short suffix for the (i) of numbers that rely on stock status. kind: 'rate' | 'season' | 'yoy' | 'days' | 'lost' | 'chart'.
export function stockNote(summary, kind = 'rate') {
  const f = stockFromText(summary)
  if (!f) return ''
  const from = `Stock data from ${f}.`
  if (kind === 'days') return ` ${from} Days before it have no stock status and are left out; days with no data (29-30 Nov) too.`
  if (kind === 'lost' || kind === 'chart') return ` ${from} Before it stock status is unknown: not counted as out of stock, nothing inferred.`
  if (kind === 'season' || kind === 'yoy') return ` ${from} Older sales are still used, without stock status (days with sales count as in stock).`
  return ` ${from} Older sales are still used, without stock status.`
}
export const hatchedBar = b => !!b.unk

export function niceMax(v) {
  if (!(v > 0)) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

// Axis labels: first week of a few evenly spaced months.
export function axisTicks(items, n = 5) {
  if (!items.length) return []
  const out = []
  const step = Math.max(1, Math.floor(items.length / n))
  for (let i = 0; i < items.length; i += step) out.push({ i, w: items[i].w })
  return out
}

// What-ifs for one SKU, each re-plans with the real order maths. Returns order quantities.
export function whatIfs(sku, controls, today, row, summary = null) {
  const base = row || planSku(sku, controls, today, summary)
  const q = patch => planSku(sku, withSkuOverride(controls, sku.sku, patch), today, summary).orderQty
  const lt2 = Math.round(base.lt * 1.25) // "longer lead time" = +25%
  return {
    base: base.orderQty,
    best: q({ method: 'best' }),
    normal: q({ method: 'normal' }),
    longLt: q({ lt: lt2 }),
    longLtDays: lt2,
    air: airShip(base),
  }
}

// Air-ship enough units to cover the gap days (capped at 15 days of demand): saves the sales that would be lost in the gap.
export function airShip(row) {
  const rate = row.forecastRate ?? row.rate ?? 0
  const gap = row.gapDays || 0
  if (!(gap > 0) || !(rate > 0)) return { units: 0, days: 0, saves: 0 }
  const days = Math.min(15, Math.ceil(gap))
  const units = Math.ceil(rate * days)
  return { units, days, saves: rate * days * (row.asp || 0) }
}

// Growth text helper: 0.41 -> '+41%'.
export function growthText(x, digits = 0) {
  if (x == null || !Number.isFinite(x)) return '–'
  return `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(digits)}%`
}

// Offline-only demo history (VITE_DEMAND_FIXTURE=1): ~2 years of weekly units around the product's Normal rate with a seasonal swing and two stock-out gaps.
export function demoHistory(key, summary, today) {
  const skus = (summary?.skus || []).filter(s => s.product === key)
  const normal = skus.reduce((a, s) => a + (s.rates?.normal || 0), 0) || 5
  const weeks = []
  const first = addDays(today, -7 * 110)
  for (let i = 0; i < 110; i++) {
    const w = addDays(first, 7 * i)
    const season = 1 + 0.25 * Math.sin((i / 52) * 2 * Math.PI) + (i / 110) * 0.3
    const noise = 0.85 + 0.3 * (((i * 7919) % 100) / 100)
    const oos = (i >= 44 && i < 50) || (i >= 78 && i < 82) || i >= 108
    const base = normal * 7 * season * noise
    weeks.push({ w, units: Math.round(oos ? base * 0.12 : base), oosDays: oos ? 6 : 0, inStockDays: oos ? 1 : 7, soldWhileOos: 0, price: null })
  }
  const total = skus.reduce((a, s) => a + (s.channels90?.D2C || 0), 0)
  const amz = skus.reduce((a, s) => a + (s.channels90?.Amazon || 0), 0)
  const wh = {}
  for (const s of skus) for (const [k, v] of Object.entries(s.stockByWh || {})) wh[k] = (wh[k] || 0) + v
  return { key, weeks, channels90: { D2C: total, Amazon: amz }, warehouses: wh, lastGrn: skus[0] ? { date: skus[0].lastGrn, qty: skus[0].lastGrnQty } : null, adPushes: [] }
}

// Share of each key in an object as sorted [{k, v, pct}] (for the channel / warehouse split text).
export function splitShares(obj) {
  const e = Object.entries(obj || {}).filter(([, v]) => v > 0)
  const t = e.reduce((a, [, v]) => a + v, 0)
  return e.sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, pct: t ? v / t : 0 }))
}

// Demand-weighted YoY (in-stock demand per day, last 30 days vs same period LY) of a category from the plan SKUs.
export function categoryYoy(summary) {
  const m = new Map()
  for (const s of summary?.skus || []) {
    if (s.notForSale || s.yoy30 == null) continue
    const w = Math.max(1, s.rev12m || 0)
    const c = m.get(s.category) || { w: 0, y: 0 }
    c.w += w; c.y += s.yoy30 * w; m.set(s.category, c)
  }
  return Object.fromEntries([...m].map(([k, c]) => [k, c.y / c.w]))
}

// Short variant name inside one product: the SKU without the part every variant shares (FR-3DEM-B1 -> B1).
export function variantTag(rows, sku) {
  const list = rows.map(r => r.sku)
  if (list.length < 2) return sku
  let a = list[0]
  for (const x of list) { let k = 0; while (k < a.length && k < x.length && a[k] === x[k]) k++; a = a.slice(0, k) }
  const cut = a.lastIndexOf('-') + 1
  return sku.slice(cut) || sku
}
