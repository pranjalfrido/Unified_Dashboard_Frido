// View model of the Overview net-target card (states A, B, C). Pure: no React, no fetching. State D has no model (today's pace card stays).
// Copy and rows follow mockups/card_states.png. `fmt` = the page's money formatter (laptop money.js fmt, phone rsTotal).
import { channelPlan, channelTargets, groupDaily, monthBounds, nextYm, sumRows, targetFor, MONTH_NAMES } from './targetModel.js'
import { TARGET_GROUPS } from './targetAccess.js'

export const TONE = { red: '#c0392b', green: '#1f8a4c', amber: '#b7791f' }
export const SPLIT_NOTE = 'Channel targets: the month target split by each channel\'s last-90-days share of net revenue.'
const pctTone = p => (p >= 100 ? 'green' : p >= 95 ? 'amber' : 'red')
const pctTxt = p => `${Math.round(p)}%`
const shortDay = d => `${Number(d.slice(8))}`
const monShort = d => MONTH_NAMES[Number(d.slice(5, 7)) - 1].slice(0, 3)
export const rangeLabel = (a, b) => `${shortDay(a)}–${shortDay(b)} ${monShort(a)}`

// Channel rows for the card: only groups in `visible` (Set of group ids). null shares (still loading) → rows is null.
function channelRows({ model, groupRows, shares, targets, today, visible }) {
  if (!shares) return null
  if (model.state === 'C') {
    const tg = channelTargets({ targets, ym: model.ym, shares })
    return TARGET_GROUPS.filter(g => !visible || visible.has(g.id)).map(g => {
      const target = tg[g.id] != null ? tg[g.id] * model.days / model.dim : null
      const actual = sumRows(groupRows?.[g.id] || [], model.start || model.ym + '-01', '9999-12-31', today).sum
      return { id: g.id, label: g.label, target, projected: actual, pct: target > 0 ? actual / target * 100 : null, gap: target != null ? target - actual : null }
    }).filter(r => r.target !== 0).sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity))
  }
  return channelPlan({ ym: model.ym, today, groupRows, targets, shares, visible })
}

export function buildCardView({ model, fmt, today, groupRows, shares, targets, visible, grossLast = null, grossLastShort = '', nextTarget = null, start, end }) {
  if (!model) return null
  const st = model.state
  const dash = '—'
  let rows
  if (st === 'C') {
    // the period starts at the selected start: restrict the channel sums to the selected days
    const gr = {}
    for (const g of TARGET_GROUPS) gr[g.id] = (groupRows?.[g.id] || []).filter(r => r.date >= start && r.date <= end)
    rows = channelRows({ model: { ...model, start }, groupRows: gr, shares, targets, today, visible })
  } else rows = channelRows({ model, groupRows, shares, targets, today, visible })
  const noGroups = !!visible && visible.size === 0
  const behind = rows ? rows.find(r => r.gap != null && r.gap > 0) || null : null
  const gapText = noGroups ? null : rows == null ? dash : behind ? `${behind.label} −${fmt(behind.gap)}` : 'None behind'
  const gapTone = behind ? 'red' : null
  const ranked = rows ? rows.filter(r => r.pct != null) : []
  const best = ranked.length ? [...ranked].sort((a, b) => b.pct - a.pct)[0] : null
  const worst = ranked.length ? [...ranked].sort((a, b) => a.pct - b.pct)[0] : null

  if (st === 'A') {
    const ahead = model.gap != null && model.gap <= 0
    const out = [
      { label: ahead ? 'Ahead of target' : 'Gap to target', value: fmt(Math.abs(model.gap)), tone: ahead ? 'green' : 'red' },
      { label: 'Needed / day · now', value: `${fmt(model.needPerDay)} · ${fmt(model.runRate)}` },
    ]
    if (!noGroups) out.push({ label: 'Biggest channel gap', value: gapText, tone: gapTone, title: SPLIT_NOTE })
    out.push({ label: 'Gross pace', value: fmt(model.projectedGross), faint: grossLast != null ? ` (${grossLastShort} ${fmt(grossLast)})` : '' })
    return { state: 'A', title: `${model.label} net target`, link: 'Target plan →', ym: model.ym, big: fmt(model.projected), tag: { text: `${pctTxt(model.pct)} of ${fmt(model.target)}`, tone: pctTone(model.pct) },
      sub: `projected net for ${model.label}`, sofar: model.sofar, projected: model.projected, target: model.target,
      progress: `${fmt(model.sofar)} so far · ${model.k} of ${model.dim} days`, rows: out }
  }
  if (st === 'B') {
    const missed = model.target - model.sofar
    const out = []
    if (!noGroups) {
      out.push({ label: 'Best vs target', value: best ? `${best.label} ${pctTxt(best.pct)}` : dash, tone: best ? (Math.round(best.pct) >= 100 ? 'green' : 'amber') : null, title: SPLIT_NOTE })
      out.push({ label: 'Worst vs target', value: worst ? `${worst.label} ${pctTxt(worst.pct)}` : dash, tone: worst ? (Math.round(worst.pct) >= 100 ? 'green' : 'red') : null, title: SPLIT_NOTE })
    }
    if (model.netGross != null) out.push({ label: 'Net / gross', value: `${model.netGross.toFixed(1)}%` })
    const nm = nextYm(model.ym)
    if (nextTarget != null) { const nb = monthBounds(nm); out.push({ label: `${nb.label} needs`, value: `${fmt(nextTarget / nb.dim)} / day` }) }
    return { state: 'B', title: `${model.label} result`, link: 'Month review →', ym: model.ym, big: fmt(model.sofar), tag: { text: `${pctTxt(model.sofar / model.target * 100)} of ${fmt(model.target)}`, tone: pctTone(model.sofar / model.target * 100) },
      sub: `net revenue · ${missed > 0 ? 'missed' : 'beat'} by ${fmt(Math.abs(missed))}`, sofar: model.sofar, projected: model.sofar, target: model.target, rows: out }
  }
  // C
  const short = model.short
  const out = [{ label: short > 0 ? 'Short by' : 'Ahead by', value: fmt(Math.abs(short)), tone: short > 0 ? 'red' : 'green' }]
  if (!noGroups) out.push({ label: 'Biggest gap', value: gapText, tone: gapTone, title: SPLIT_NOTE })
  return { state: 'C', title: `Net vs target · ${rangeLabel(start, end)}`, link: 'Target plan →', ym: model.ym, big: fmt(model.actual), tag: { text: pctTxt(model.pct), tone: pctTone(model.pct) },
    sub: `target for these ${model.days} days ${fmt(model.periodTarget)}`, sofar: model.actual, projected: model.actual, target: model.periodTarget, rows: out,
    foot: "Target spread evenly over the month's days. Can switch to a weekday pattern later." }
}

// Bar geometry: dark = so far (A) or the whole result (B, C); A adds a light fill to the projection; marker at the target.
export function barView(v) {
  const scale = Math.max(v.target, v.projected, 1)
  const pc = x => Math.max(0, Math.min(100, x / scale * 100))
  return { dark: pc(v.sofar), light: v.state === 'A' ? pc(v.projected) : 0, mark: pc(v.target) }
}

export { groupDaily, targetFor }
