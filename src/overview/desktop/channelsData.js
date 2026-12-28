// Pure data for the desktop Channels table. Net always comes from chMap's netRev (never the cached daily `_net`).
import { channelReturnStatus } from '../../config/metricTargets.js'
import { CHANNEL_GROUPS, OTHER_GROUP, getChannelGroup } from '../../config/channelGroups.js'

export const FOLD_UNDER_PCT = 1 // channels with less than 1 % of the total fold into one expandable row
export const NEVER_FOLD = new Set(['International']) // always its own row, however small its share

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
      key: k, name: channelName(k), value: v, prev: pv, rev: c.rev || 0, share: total > 0 ? v / total * 100 : 0,
      delta: pv > 0 ? (v - pv) / pv * 100 : null,
      orders: c.orders || 0, aov: c.orders > 0 ? c.rev / c.orders : null,
      other: mode === 'net' ? c.rev : c.netRev, // the other basis: Net rev in Gross mode, Gross rev in Net mode
      returnPct: chReturn[k] ?? null, returnStatus: channelReturnStatus(k, chReturn[k]),
      spark: dailyArr.map(d => (typeof d[k] === 'number' ? d[k] * (mode === 'net' ? ratio : 1) : null)),
    }
  }).sort((a, b) => b.value - a.value)
  const keep = r => r.share >= FOLD_UNDER_PCT || NEVER_FOLD.has(r.key)
  const main = rows.filter(keep)
  const folded = rows.filter(r => !keep(r))
  return { rows: main, folded, foldedTotal: folded.reduce((s, r) => s + r.value, 0), foldedShare: folded.reduce((s, r) => s + r.share, 0), total, sum, adjustment: Math.abs(adjustment) >= 1 ? adjustment : 0, adjustmentShare: total > 0 ? adjustment / total * 100 : 0, count: rows.length }
}

// Groups for the Channels table (mapping in src/config/channelGroups.js). rows: channelRows(...).rows + .folded.
// retParts: channelReturnParts(data), { key: { ret, gross } | null }. Every group figure is recomputed from summed amounts,
// never an average of percentages: value / previous / orders / other basis / daily trend are sums of the children; share =
// value ÷ total; vs prev = Σ value ÷ Σ previous − 1; AOV = Σ gross ÷ Σ orders (as the channel rows); Return % = Σ returned ÷
// Σ gross over children that have return data (null when none do). Each child also gets shareOfGroup. Groups and their
// children are sorted by value (high to low); children never leave their group.
export function channelGroups(rows = [], total = 0, retParts = {}) {
  const byId = new Map()
  for (const r of rows) {
    const g = getChannelGroup(r.key)
    if (!byId.has(g.id)) byId.set(g.id, { g, children: [] })
    byId.get(g.id).children.push(r)
  }
  const order = [...CHANNEL_GROUPS, OTHER_GROUP].map(g => g.id)
  return [...byId.values()].sort((a, b) => order.indexOf(a.g.id) - order.indexOf(b.g.id)).map(({ g, children: kids }) => {
    const add = f => kids.reduce((s, r) => s + (f(r) || 0), 0)
    const value = add(r => r.value), prev = add(r => r.prev), orders = add(r => r.orders), rev = add(r => r.rev)
    const children = kids.map(r => ({ ...r, shareOfGroup: value > 0 ? r.value / value * 100 : 0 })).sort((a, b) => b.value - a.value)
    const ret = kids.map(r => retParts[r.key]).filter(p => p && p.gross > 0)
    const retGross = ret.reduce((s, p) => s + p.gross, 0)
    const len = Math.max(0, ...kids.map(r => r.spark?.length || 0))
    const spark = Array.from({ length: len }, (_, i) => {
      const xs = kids.map(r => r.spark?.[i]).filter(x => typeof x === 'number')
      return xs.length ? xs.reduce((s, x) => s + x, 0) : null
    })
    return {
      key: `group:${g.id}`, groupId: g.id, name: g.label, children, value, prev, rev, orders,
      share: total > 0 ? value / total * 100 : 0,
      delta: prev > 0 ? (value / prev - 1) * 100 : null,
      aov: orders > 0 ? rev / orders : null,
      other: kids.some(r => r.other != null) ? add(r => r.other) : null,
      returnPct: retGross > 0 ? ret.reduce((s, p) => s + p.ret, 0) / retGross * 100 : null,
      returnStatus: null,
      spark,
    }
  }).sort((a, b) => b.value - a.value)
}
