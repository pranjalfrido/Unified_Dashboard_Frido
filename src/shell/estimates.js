// Shared wording + constants for "estimated / still coming in" data (Round 4, item 8). Pages never show a full-width strip for this;
// they use (a) EstimatedPill in the headline, (b) the header status text, (c) the estimate chart pattern, (d) CardFootNote.
export const EST = {
  word: 'estimated',            // chart label for a day that is filled with an estimate
  comingIn: 'still coming in',   // chart label for a recent day whose data is not complete yet
  fillOpacity: 0.4,              // bars / areas for estimated days (lighter than reported days)
  dash: '4 3',                   // dashed line / divider for estimated stretches
  amber: '#d99a1c', amberSoft: '#fbf0d9', amberText: '#9a6a12', grey: '#76807b',
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

// 'Data till 16 Dec · 4 days estimated'  (dataTill already formatted by the caller, e.g. via fmtDateRangeHuman). Shown only when there is a warning.
export function headerStatusText({ dataTill = null, estimatedDays = 0, comingIn = 0 } = {}) {
  const bits = []
  if (dataTill) bits.push(`Data till ${dataTill}`)
  if (estimatedDays > 0) bits.push(`${plural(estimatedDays, 'day')} estimated`)
  if (comingIn > 0) bits.push(`${plural(comingIn, 'day')} still coming in`)
  const t = bits.join(' · ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
export const headerStatusIsWarn = ({ estimatedDays = 0, comingIn = 0 } = {}) => estimatedDays > 0 || comingIn > 0

export const estimatedPillText = n => `incl. ${plural(n, 'estimated day')}`

// The hover note: what is estimated, up to which date, which tables use reported days only, and the amounts.
export function estimateNote({ what = 'The last days', dataTill, estimatedDays, method = 'a 7-day rolling average', reportedOnly = [], reported = null, total = null } = {}) {
  const parts = []
  parts.push(`${what}: ${plural(estimatedDays, 'day')} after ${dataTill || 'the latest report'} ${estimatedDays === 1 ? 'is' : 'are'} estimated from ${method}, because the channel has not reported them yet.`)
  if (reported != null && total != null) parts.push(`Reported days only: ${reported} of ${total}.`)
  if (reportedOnly.length) parts.push(`${reportedOnly.join(', ')} use reported days only.`)
  return parts.join(' ')
}
export const reportedFootText = (reported, total) => `Reported days only: ${reported} of ${total}`

// (c) Chart pattern. Rows whose isEst(row) is true are drawn lighter (EST.fillOpacity / dashed EST.dash line) and a dashed
// vertical divider with the small label ("estimated" / "still coming in") sits before the first one.
// Returns { rows: [{...row, est}], firstEst: index | -1, label }.
export function markEstimated(rows, isEst, label = EST.word) {
  const out = (rows || []).map(r => ({ ...r, est: !!isEst(r) }))
  return { rows: out, firstEst: out.findIndex(r => r.est), label }
}
export const estOpacity = est => (est ? EST.fillOpacity : 1)
