import { desktopStatus, channelReturnStatus } from '../../config/metricTargets.js'
import { chLabel } from './overviewDesktopData.js'

// "Needs attention": a few cards built only from numbers the page already has, ranked by severity then ₹ impact.
// Pure function; every threshold comes from config/metricTargets.js except the two named constants below.
export const DROP_MIN_PCT = 10        // a channel is "down" at -10 % or worse vs the previous period
export const GROWTH_MIN_PCT = 15      // proposed: a channel is "growing fast" at +15 % or more
export const DROP_SOFT_PCT = 5       // ...or at -5 % when the rupee loss is at least DROP_SOFT_INR
export const DROP_SOFT_INR = 5e6      // ₹50 L
export const MAX_DROP_CARDS = 2
export const MIN_PREV_SHARE = 0.01    // ignore channels under 1 % of the previous period's gross
export const MAX_CARDS = 5
const SEV = { bad: 0, warn: 1, good: 2 }

export const inr = v => {
  const a = Math.abs(v)
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`
  return `₹${Math.round(v).toLocaleString('en-IN')}`
}

const LOGI = [
  ['delPct', 'lDelPct', 'Delivered', '%'], ['rtoPct', 'lRtoPct', 'RTO', '%'], ['slaBreachPct', 'lSlaPct', 'SLA breach', '%'],
  ['zRtoPct', 'lZRtoPct', 'Zero-attempt RTO', '%'], ['fasr', 'lFasr', 'First-attempt success', '%'],
  ['ndrPct', 'lNdrPct', 'NDR', '%'], ['ndrResolvedPct', 'lNdrResolvedPct', 'NDR resolved', '%'],
]

export function buildAttention({ chMap = {}, prevChMap = {}, chReturn = {}, logistics = null, inv = null, skuRows = [], days = 1, partial = false }) {
  const cards = []
  const prevTotal = Object.values(prevChMap).reduce((s, c) => s + (c?.rev || 0), 0)
  const moves = Object.keys(chMap).map(k => {
    const cur = chMap[k]?.rev || 0, prev = prevChMap[k]?.rev || 0
    return { k, cur, prev, diff: cur - prev, pct: prev > 0 ? (cur - prev) / prev * 100 : null, share: prevTotal > 0 ? prev / prevTotal : 0 }
  }).filter(m => m.pct != null && m.share >= MIN_PREV_SHARE)

  if (!partial) {
    const drops = moves.filter(m => m.pct <= -DROP_MIN_PCT || (m.pct <= -DROP_SOFT_PCT && -m.diff >= DROP_SOFT_INR)).sort((a, b) => a.diff - b.diff)
    drops.slice(0, MAX_DROP_CARDS).forEach(m => cards.push({ id: `drop-${m.k}`, severity: 'bad', impact: -m.diff, title: `${chLabel(m.k)} gross revenue is down ${Math.abs(m.pct).toFixed(1)}%`,
      lines: [`${inr(m.cur)} vs ${inr(m.prev)} in the previous period`, `${inr(-m.diff)} less than before`], link: { page: 'sales', label: 'Open Sales' } }))
  }

  if (inv?.loaded) {
    const n = inv.criticalLowCount || 0
    const top = [...skuRows.reduce((mp, r) => mp.set(r.sku, (mp.get(r.sku) || 0) + (r.rev || 0)), new Map())].sort((a, b) => b[1] - a[1]).slice(0, 50)
    const status = new Map((inv.skus || []).map(s => [String(s.sku).trim().toLowerCase(), s.stockStatus]))
    const risky = top.filter(([sku]) => ['Critical', 'Low', 'Out of Stock'].includes(status.get(String(sku).trim().toLowerCase())))
    const weekly = risky.reduce((s, [, rev]) => s + rev, 0) / Math.max(days, 1) * 7
    if (n > 200 || risky.length) {
      cards.push({ id: 'stock', severity: n > 250 ? 'bad' : 'warn', impact: weekly, title: `${n.toLocaleString('en-IN')} SKUs at stock-out risk`,
        lines: risky.length ? [`${risky.length} of your top 50 sellers are Critical, Low or Out of stock`, `About ${inr(weekly)} of sales a week sits on them`] : ['None of your top 50 sellers are affected'], link: { page: 'inventory', label: 'Open Inventory' } })
    }
  }

  const high = Object.entries(chReturn).filter(([k, v]) => v != null && channelReturnStatus(k, v) === 'bad')
    .map(([k, v]) => ({ k, v, rev: chMap[k]?.rev || 0 })).sort((a, b) => b.rev - a.rev).slice(0, 2)
  if (high.length) {
    cards.push({ id: 'returns', severity: 'bad', impact: high.reduce((s, h) => s + h.rev, 0), title: `Return % is above the limit on ${high.map(h => chLabel(h.k)).join(' and ')}`,
      lines: high.map(h => `${chLabel(h.k)} ${h.v.toFixed(1)}%`), link: { page: 'sales', label: 'Open Sales' } })
  }

  if (logistics) {
    const bad = LOGI.map(([key, prop, label]) => ({ key, label, v: logistics[prop] })).filter(x => x.v != null && desktopStatus(x.key, x.v) === 'bad')
    if (bad.length) cards.push({ id: 'sla', severity: 'bad', impact: 0, title: `${bad.length} delivery measure${bad.length > 1 ? 's are' : ' is'} below target`,
      lines: bad.slice(0, 3).map(x => `${x.label} ${x.v.toFixed(1)}%`), link: { page: 'logistics', label: 'Open Logistics' } })
  }

  if (!partial) {
    moves.filter(m => m.pct >= GROWTH_MIN_PCT && m.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 2).forEach(m =>
      cards.push({ id: `grow-${m.k}`, severity: 'good', impact: m.diff, title: `${chLabel(m.k)} gross revenue is up ${m.pct.toFixed(1)}%`,
        lines: [`${inr(m.cur)} vs ${inr(m.prev)} in the previous period`], link: { page: 'sales', label: 'Open Sales' } }))
  }

  return cards.sort((a, b) => SEV[a.severity] - SEV[b.severity] || b.impact - a.impact).slice(0, MAX_CARDS)
}
