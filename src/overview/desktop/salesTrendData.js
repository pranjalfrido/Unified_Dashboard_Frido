import { CHANNEL_IDS, chSummary } from '../../sales/desktop/channelView.js'
import { pctChange } from '../../responsive/format.js'
import { groupHeroTrend, salesMetrics } from '../overviewMetrics.js'
import { grossBreakdown } from './paceData.js'

// Pure data helpers for the desktop Sales trend. Nothing here fetches.

// Today's date in India (YYYY-MM-DD). The default range ends yesterday, so "today" only matters for custom ranges.
export const todayIST = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)

const isMoney = k => k !== 'date' && !k.endsWith('_o') && !k.endsWith('_u') && !k.endsWith('_net')

// Daily gross / net / orders / units. Net is NOT read from the cached `_net` keys (they use one constant ratio per
// channel and overstate recent days, see docs/BACKLOG.md); it is each channel's gross times that channel's own
// netRev ÷ rev from chMap, so it adds back to the Net KPI. A channel missing from chMap uses the overall ratio.
export function dailyRows(dailyArr, chMap = {}, netTotal, grossTotal) {
  const overall = grossTotal > 0 && netTotal != null ? netTotal / grossTotal : 1
  const ratio = {}
  for (const k of Object.keys(chMap)) ratio[k] = chMap[k]?.rev > 0 && chMap[k]?.netRev != null ? chMap[k].netRev / chMap[k].rev : overall
  return (dailyArr || []).map(d => {
    let revenue = 0, netRevenue = 0, orders = 0, units = 0
    for (const [k, v] of Object.entries(d)) {
      if (typeof v !== 'number') continue
      if (k.endsWith('_o')) orders += v
      else if (k.endsWith('_u')) units += v
      else if (isMoney(k)) { revenue += v; netRevenue += v * (ratio[k] ?? overall) }
    }
    return { date: d.date, revenue, netRevenue, orders, units }
  })
}

// Number of complete days to compare. A range that ends today has one partial day (the last row).
export function completeDays(rows, end, today, includeToday = false) {
  const partial = !!end && end >= today && rows.length > 0 && rows[rows.length - 1].date === today
  return { partial, k: partial && !includeToday ? rows.length - 1 : rows.length }
}

// Tile values for the previous period, kept small so they can be cached for the session.
export function prevSummary(d, range) {
  // `ch` (the Sales channel tabs): the same small summary for each channel of that period
  const ch = Object.fromEntries(CHANNEL_IDS.map(id => { try { return [id, chSummary(d, id)] } catch { return [id, null] } }))
  const m = salesMetrics(d)
  return {
    range, totalRev: m.totalRev, netRevenueCalc: m.netRevenueCalc, nOrders: m.nOrders, totalQty: m.totalQty,
    blendedAOV: m.blendedAOV, blendedASP: m.blendedASP, totalReturnPct: m.totalReturnPct,
    daily: dailyRows(d.dailyArr, d.chMap, m.netRevenueCalc, m.totalRev),
    parts: grossBreakdown(d).parts.map(({ key, pct }) => ({ key, pct })),
    // kept for the Sales page (region / tier changes, SKU movers): small copies of the previous period's own rows
    regionRows: (d.regionRows || []).map(({ region, rev }) => ({ region, rev })), tierRows: (d.tierRows || []).map(({ tier, rev }) => ({ tier, rev })),
    ch,
    skuRev: (d.skuRows || []).reduce((m, r) => { const k = r.sku || 'Unknown'; m[k] = (m[k] || 0) + (r.rev || 0); return m }, {}),
  }
}

const sum = (a, f, k) => a.slice(0, k).reduce((s, r) => s + (f(r) || 0), 0)
const ratio = (a, b) => (b > 0 ? a / b : null)

// ▲/▼ for the seven tiles. Whole range vs the whole previous period, except while today is partial: then the first
// k complete days against the first k days of the previous period, so a half-finished day never reads as a drop.
// Return % has no daily series, so it is left blank in that mode.
export function tileDeltas({ totals, prev, rows, prevRows, k, partial, includeToday }) {
  if (!prev) return null
  if (!partial || includeToday) {
    return {
      gross: pctChange(totals.gross, prev.totalRev), net: pctChange(totals.net, prev.netRevenueCalc), orders: pctChange(totals.orders, prev.nOrders),
      units: pctChange(totals.units, prev.totalQty), aov: pctChange(totals.aov, prev.blendedAOV), asp: pctChange(totals.asp, prev.blendedASP),
      returns: totals.returnPct != null && prev.totalReturnPct != null ? totals.returnPct - prev.totalReturnPct : null, // percentage points
    }
  }
  const cg = sum(rows, r => r.revenue, k), pg = sum(prevRows, r => r.revenue, k)
  const cn = sum(rows, r => r.netRevenue, k), pn = sum(prevRows, r => r.netRevenue, k)
  const co = sum(rows, r => r.orders, k), po = sum(prevRows, r => r.orders, k)
  const cu = sum(rows, r => r.units, k), pu = sum(prevRows, r => r.units, k)
  if (k <= 0) return { gross: null, net: null, orders: null, units: null, aov: null, asp: null, returns: null }
  return {
    gross: pctChange(cg, pg), net: pctChange(cn, pn), orders: pctChange(co, po), units: pctChange(cu, pu),
    aov: pctChange(ratio(cg, co), ratio(pg, po)), asp: pctChange(ratio(cg, cu), ratio(pg, pu)), returns: null,
  }
}

// Rows for the chart: current period + the previous period aligned by day index, then grouped.
export function trendSeries({ rows, prevGross, prevRows, groupBy }) {
  const merged = rows.map((r, i) => ({
    ...r,
    prevRevenue: prevGross?.[i]?.rev ?? prevRows?.[i]?.revenue ?? null,
    prevNetRevenue: prevRows?.[i]?.netRevenue ?? null, prevUnits: prevRows?.[i]?.units ?? null, prevOrders: prevRows?.[i]?.orders ?? null,
  }))
  return groupHeroTrend(merged, groupBy)
}

export const isWeekend = date => { const g = new Date(`${date}T00:00:00Z`).getUTCDay(); return g === 0 || g === 6 }

export const defaultGroupBy = (start, end) => {
  const days = start && end ? (Date.parse(end) - Date.parse(start)) / 86400000 : 0
  return days > 180 ? 'monthly' : days > 90 ? 'weekly' : 'daily'
}
