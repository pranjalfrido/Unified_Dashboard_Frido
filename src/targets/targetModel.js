// Net revenue target maths. Pure: nothing here fetches. Docs: navigator_handoff/laptop_polish/net_target/BUILD_PROMPT.md.
// "Net" is the dashboard's net revenue (netRevenueCalc). For a running month it is the Overview's own daily net: each channel's gross × that
// channel's netRev ÷ rev (chMap), i.e. gross × (1 − the expected deduction %) with the same expected-return logic as the Overview, and it
// moves as actual returns land. Only complete days count: today's partial day is left out.
import { TARGET_GROUPS, groupOfChannel } from './targetAccess.js'

const p2 = n => String(n).padStart(2, '0')
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const ymOf = d => String(d).slice(0, 7)
export function monthBounds(ym) {
  const [y, m] = ym.split('-').map(Number)
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { y, m, dim, start: `${ym}-01`, end: `${ym}-${p2(dim)}`, label: MONTH_NAMES[m - 1], short: MONTH_NAMES[m - 1].slice(0, 3) }
}
export const prevYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${p2(m - 1)}` }
export const nextYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${p2(m + 1)}` }
const dayNo = d => Number(String(d).slice(8, 10))
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)

// targets: the /api/targets payload { months: { 'YYYY-MM': ₹ } }. null when there is none for that month.
export const targetFor = (targets, ym) => { const v = targets?.months?.[ym]; return v > 0 ? v : null }

// Which of the card's four states a date range is in.
//  A  starts on the 1st, ends inside the running month, the month has a target        → 'running'
//  B  a whole month that is over, the month has a target                               → 'closed'
//  C  part of one month (at least one complete day), the month has a target            → 'part'
//  D  anything else (no target, several months, future, no complete day)               → null (today's pace card)
export function cardState({ start, end, today, targets }) {
  if (!start || !end || !today || end < start) return { state: 'D' }
  const ym = ymOf(start)
  if (ymOf(end) !== ym) return { state: 'D' }
  const target = targetFor(targets, ym)
  if (target == null) return { state: 'D' }
  const mb = monthBounds(ym)
  const whole = start === mb.start && end === mb.end
  if (whole && end < today) return { state: 'B', ym, target, ...mb }
  if (start === mb.start && ymOf(today) === ym && end <= mb.end) return today > start ? { state: 'A', ym, target, ...mb } : { state: 'D' }
  if (start >= today) return { state: 'D' }
  return { state: 'C', ym, target, ...mb }
}

// rows: dailyRows() output { date, revenue, netRevenue }. netTotal / grossTotal: the payload's KPIs for the same range (used when no partial day is in it).
export function sumRows(rows, from, to, today, f = r => r.netRevenue) {
  let s = 0, k = 0
  for (const r of rows || []) if (r.date >= from && r.date <= to && r.date < today) { s += num(f(r)); k++ }
  return { sum: s, k }
}

// Month to date, projected at the daily run-rate of the complete days. Closed month: projected = actual.
export function monthProjection({ ym, rows, today, target, netTotal, grossTotal, rangeEnd }) {
  const mb = monthBounds(ym)
  const closed = mb.end < today
  const last = closed ? mb.end : rangeEnd && rangeEnd < today ? rangeEnd : (() => { const t = new Date(Date.parse(today) - 86400000); return t.toISOString().slice(0, 10) })()
  const done = sumRows(rows, mb.start, last, today)
  const gross = sumRows(rows, mb.start, last, today, r => r.revenue)
  const partial = (rows || []).some(r => r.date >= today && r.date >= mb.start && r.date <= mb.end)
  const k = closed ? mb.dim : Math.min(done.k, mb.dim)
  const sofar = !partial && netTotal > 0 && (closed || rangeEnd >= last) ? netTotal : done.sum
  const sofarGross = !partial && grossTotal > 0 && (closed || rangeEnd >= last) ? grossTotal : gross.sum
  const runRate = k > 0 ? sofar / k : 0
  const projected = closed ? sofar : runRate * mb.dim
  const daysLeft = closed ? 0 : mb.dim - k
  const gap = target != null ? target - projected : null
  return {
    ym, ...mb, closed, k, daysLeft, sofar, sofarGross, runRate, projected, projectedGross: closed ? sofarGross : (k > 0 ? sofarGross / k * mb.dim : 0),
    target, gap, pct: target > 0 ? projected / target * 100 : null,
    needPerDay: target != null && daysLeft > 0 ? Math.max(0, (target - sofar) / daysLeft) : null,
    netGross: sofarGross > 0 ? sofar / sofarGross * 100 : null,
  }
}

// Card model for the Overview. Returns null for state D (today's card stays).
export function cardModel({ start, end, today, targets, rows, netTotal, grossTotal }) {
  const st = cardState({ start, end, today, targets })
  if (st.state === 'D') return null
  if (st.state === 'C') {
    const sel = daysBetween(start, end), doneDays = sumRows(rows, start, end, today)
    if (doneDays.k <= 0) return null
    const partial = (rows || []).some(r => r.date >= today && r.date >= start && r.date <= end)
    const actual = !partial && netTotal > 0 ? netTotal : doneDays.sum
    const target = st.target * doneDays.k / st.dim
    return { ...st, days: doneDays.k, selected: sel, actual, periodTarget: target, pct: target > 0 ? actual / target * 100 : null, short: target - actual }
  }
  const pr = monthProjection({ ym: st.ym, rows, today, target: st.target, netTotal, grossTotal, rangeEnd: end })
  if (st.state === 'A' && pr.k <= 0) return null
  return { ...st, ...pr, missedBy: st.state === 'B' ? pr.target - pr.sofar : null }
}

// ── Channels ──
// Each group's net by day: that day's money keys (dailyArr columns are chMap keys) × the channel's own netRev ÷ rev.
export function groupDaily(dailyArr, chMap = {}) {
  const ratio = k => (chMap[k]?.rev > 0 && chMap[k]?.netRev != null ? chMap[k].netRev / chMap[k].rev : 1)
  const out = {}
  for (const g of TARGET_GROUPS) out[g.id] = []
  for (const d of dailyArr || []) {
    const row = Object.fromEntries(TARGET_GROUPS.map(g => [g.id, { date: d.date, revenue: 0, netRevenue: 0 }]))
    for (const [k, v] of Object.entries(d)) {
      if (typeof v !== 'number' || k === 'date' || k.endsWith('_o') || k.endsWith('_u') || k.endsWith('_net')) continue
      const r = row[groupOfChannel(k)]; r.revenue += v; r.netRevenue += v * ratio(k)
    }
    for (const g of TARGET_GROUPS) out[g.id].push(row[g.id])
  }
  return out
}
// Share of each group in last-90-days net (chMap.netRev). Shares add to 1.
export function groupShares(chMap90 = {}) {
  const tot = {}; let all = 0
  for (const [k, v] of Object.entries(chMap90)) { const n = Math.max(0, num(v?.netRev)); tot[groupOfChannel(k)] = (tot[groupOfChannel(k)] || 0) + n; all += n }
  return Object.fromEntries(TARGET_GROUPS.map(g => [g.id, all > 0 ? (tot[g.id] || 0) / all : 0]))
}
// Channel targets: real ones (targets.channelTargets[ym][groupId]) replace the split when present; otherwise month target × share.
export function channelTargets({ targets, ym, shares }) {
  const month = targetFor(targets, ym)
  const real = targets?.channelTargets?.[ym]
  return Object.fromEntries(TARGET_GROUPS.map(g => [g.id, real?.[g.id] > 0 ? real[g.id] : month != null ? month * (shares[g.id] || 0) : null]))
}
// One row per group the person may see, worst first (gap ₹ descending). projected via the same run-rate rule as the company.
export function channelPlan({ ym, today, groupRows, targets, shares, visible }) {
  const tg = channelTargets({ targets, ym, shares })
  const mb = monthBounds(ym), closed = mb.end < today
  const rows = TARGET_GROUPS.filter(g => !visible || visible.has(g.id)).map(g => {
    const r = groupRows?.[g.id] || []
    const last = closed ? mb.end : new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    const d = sumRows(r, mb.start, last, today)
    const k = closed ? mb.dim : d.k
    const projected = closed ? d.sum : k > 0 ? d.sum / k * mb.dim : 0
    const target = tg[g.id]
    return { id: g.id, label: g.label, target, sofar: d.sum, projected, pct: target > 0 ? projected / target * 100 : null, gap: target != null ? target - projected : null }
  })
  return rows.filter(r => r.target !== 0).sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity)) // a group with no share has no target row
}
export const biggestGap = rows => rows.find(r => r.gap != null && r.gap > 0) || null

// ── Bridge: today's pace → each lever → still open → target ──
export function bridge({ projected, target, levers, otherValue = 0 }) {
  const gap = Math.max(0, target - projected)
  const steps = [{ id: 'pace', kind: 'start', value: projected }]
  let cum = projected
  for (const l of levers) { steps.push({ id: l.id, kind: 'lever', value: l.value, owner: l.owner, label: l.label, from: cum }); cum += l.value }
  if (otherValue > 0) { steps.push({ id: 'other', kind: 'other', value: otherValue, label: "Other teams' levers", from: cum }); cum += otherValue }
  const open = Math.max(0, target - cum)
  steps.push({ id: 'open', kind: 'open', value: open, from: cum })
  steps.push({ id: 'target', kind: 'end', value: target })
  return { gap, covered: Math.min(gap, cum - projected), open, steps, over: cum > target ? cum - target : 0 }
}

// Levers the person cannot see collapse into ONE grey "Other teams' levers" amount; the bridge still adds up.
export function splitLevers(levers, access) {
  const seen = [], hidden = []
  for (const l of levers) (leverVisible(l, access) ? seen : hidden).push(l)
  return { visible: seen, otherValue: hidden.reduce((s, l) => s + l.value, 0), hiddenCount: hidden.length }
}
// l.needs: 'inventory' | 'ads' | 'pnl' | null;  l.groups: channel groups it acts on (all must be visible).
export function leverVisible(l, access) {
  if (l.needs && !access[l.needs]) return false
  if (l.groups?.length && !l.groups.every(g => access.groupSet.has(g))) return false
  return true
}
