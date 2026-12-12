// Pure data for the desktop Channels table. Net always comes from chMap's netRev (never the cached daily `_net`).
import { channelReturnStatus } from '../../config/metricTargets.js'

export const FOLD_UNDER_PCT = 1 // channels with less than 1 % of the total fold into one expandable row

export const channelName = ch => (ch === 'offline_sales' ? 'Offline Sales' : ch === 'Shopify' ? 'D2C' : ch)

// mode: 'gross' | 'net'. The sparkline is the channel's daily gross; in Net mode each day is scaled by the channel's own
// netRev ÷ rev, so it adds back to the Net column.
// tileTotal: the page tile for this basis (Gross tile = totalRev, Net tile = netRevenueCalc). The shares use it as the base, and any
// gap between it and the sum of the channel rows is returned as `adjustment` (shown as its own row), so rows + adjustment == tile.
export function channelRows({ chMap = {}, prevChMap = {}, dailyArr = [], chReturn = {}, mode = 'gross', tileTotal = null }) {
  const val = c => (mode === 'net' ? c?.netRev : c?.rev) || 0
  const keys = Object.keys(chMap).filter(k => (chMap[k]?.rev || 0) > 0)
  const sum = keys.reduce((s, k) => s + val(chMap[k]), 0)
  const total = tileTotal != null && tileTotal > 0 ? tileTotal : sum
  const adjustment = total - sum
  const rows = keys.map(k => {
    const c = chMap[k], p = prevChMap[k]
    const v = val(c), pv = p ? val(p) : 0
    const ratio = c.rev > 0 && c.netRev != null ? c.netRev / c.rev : 1
    return {
      key: k, name: channelName(k), value: v, share: total > 0 ? v / total * 100 : 0,
      delta: pv > 0 ? (v - pv) / pv * 100 : null,
      orders: c.orders || 0, aov: c.orders > 0 ? c.rev / c.orders : null,
      other: mode === 'net' ? c.rev : c.netRev, // the other basis: Net rev in Gross mode, Gross rev in Net mode
      returnPct: chReturn[k] ?? null, returnStatus: channelReturnStatus(k, chReturn[k]),
      spark: dailyArr.map(d => (typeof d[k] === 'number' ? d[k] * (mode === 'net' ? ratio : 1) : null)),
    }
  }).sort((a, b) => b.value - a.value)
  const main = rows.filter(r => r.share >= FOLD_UNDER_PCT)
  const folded = rows.filter(r => r.share < FOLD_UNDER_PCT)
  return { rows: main, folded, foldedTotal: folded.reduce((s, r) => s + r.value, 0), foldedShare: folded.reduce((s, r) => s + r.share, 0), total, sum, adjustment: Math.abs(adjustment) >= 1 ? adjustment : 0, adjustmentShare: total > 0 ? adjustment / total * 100 : 0, count: rows.length }
}
