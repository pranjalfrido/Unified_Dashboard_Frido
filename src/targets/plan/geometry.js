import { rs } from './format.js'

// Pure geometry (tested): cumulative actual points, pace / needed paths for the month burn-up. x = days into the month, y = ₹ net.
export function burnUpGeometry(plan) {
  const { proj, daily, dim } = plan, target = proj.target
  let cum = 0
  const actual = [{ x: 0, y: 0 }, ...(daily || []).map((d, i) => ({ x: i + 1, y: (cum += d.net || 0) }))]
  const last = actual[actual.length - 1]
  const closed = plan.closed
  const pace = closed ? null : [last, { x: dim, y: proj.projected }]
  const need = closed ? null : [last, { x: dim, y: target }]
  const ymax = Math.max(target, proj.projected, last.y) * 1.06
  return { actual, pace, need, ymax, dim, last, target, projected: proj.projected, closed }
}
// Pure geometry (tested): axis floor / ceiling and bars for the waterfall. Axis starts near the lowest value, never at zero.
export function bridgeAxis(steps, target) {
  const vals = steps.filter(s => s.kind === 'start').map(s => s.value).concat(target)
  const lo0 = Math.min(...vals), hi = Math.max(target, ...steps.map(s => (s.from || 0) + (s.kind === 'lever' || s.kind === 'other' || s.kind === 'open' ? s.value : 0)))
  const u = lo0 >= 1e7 ? 1e7 : lo0 >= 1e5 ? 1e5 : 1e3
  const span = hi - lo0
  const lo = Math.max(0, Math.floor((lo0 - Math.max(span * 0.6, lo0 * 0.02)) / u) * u)
  return { lo, hi: hi + (hi - lo) * 0.08, unit: u }
}

export const STATUS = { ahead: { t: 'Ahead', bg: '#e8f2ec', c: '#2f7a55' }, ontrack: { t: 'On track', bg: '#fdf3e1', c: '#b7791f' }, behind: { t: 'Behind target', bg: '#fbe9e7', c: '#c0392b' } }
export const closedStatus = { ahead: 'Beat target', ontrack: 'Close to target', behind: 'Missed target' }

// Verdict sentence for the hero (pure).
export function verdict(plan) {
  const p = plan.proj, pct = Math.round(p.pct), short = p.gap > 0
  if (plan.closed) return `${plan.label} closed ${rs(Math.abs(p.gap))} ${short ? 'short of' : 'above'} its target (${pct}% of target).`
  return `At today's pace ${plan.label} lands ${short ? `${rs(p.gap)} short` : `${rs(-p.gap)} ahead`} (${pct}% of target).`
}

export const peakMonths = year => [...year].sort((a, b) => b.value - a.value).slice(0, 2).map(m => m.label)
export const barTone = pct => (pct == null ? '#b9c2bd' : pct >= 100 ? '#2f7a55' : pct >= 95 ? '#d9a21b' : '#c0392b')
