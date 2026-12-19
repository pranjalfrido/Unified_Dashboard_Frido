// Pure data helpers for the right column of the desktop Overview. Nothing here fetches.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = m => MONTHS[m - 1]
const ymd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return { y, m, d } }
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()

// '2026-12-01' → '2026-11-01' / '2026-11-30'
export function prevMonthOf(start) {
  const { y, m } = ymd(start)
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
  const dim = daysInMonth(py, pm), p2 = n => String(n).padStart(2, '0')
  return { y: py, m: pm, start: `${py}-${p2(pm)}-01`, end: `${py}-${p2(pm)}-${p2(dim)}` }
}

// Month pace is shown only for a range that starts on the 1st and sits inside the current month (India date).
export function paceApplies(start, end, today) {
  if (!start || !end || !today) return false
  const a = ymd(start), b = ymd(end), t = ymd(today)
  return a.d === 1 && a.y === t.y && a.m === t.m && b.y === t.y && b.m === t.m && end >= start
}

// rows: daily rows (revenue per day). Only complete days count: a row dated today is dropped.
// totalRev: the Gross KPI for the whole range. With no partial day, "so far" IS that number (the tile, header and
// breakdown show it); the sum of the daily rows can differ slightly.
export function monthPace({ start, end, rows, today, totalRev, momRev, lastTotal, lastDaily }) {
  if (!paceApplies(start, end, today)) return null
  const done = rows.filter(r => r.date < today)
  const k = done.length
  if (k <= 0) return null
  const { y, m } = ymd(start), dim = daysInMonth(y, m)
  const partial = rows.length > k
  const sofar = !partial && totalRev > 0 ? totalRev : done.reduce((s, r) => s + (r.revenue || 0), 0)
  const runRate = sofar / k
  const projected = runRate * dim
  const prevM = prevMonthOf(start)
  // "Last month at this point": the payload's momRev (same number of days as the range) when today is not in the
  // range; with a partial day, the first k days of last month from last month's own file when it has loaded.
  let atPoint = !partial && momRev > 0 ? momRev : null
  if (atPoint == null && lastDaily?.length >= k) atPoint = lastDaily.slice(0, k).reduce((s, v) => s + (v || 0), 0)
  return {
    month: m, monthLabel: monthName(m), prevMonthLabel: monthName(prevM.m), prevMonthShort: monthName(prevM.m).slice(0, 3),
    sofar, k, dim, runRate, projected, atPoint: atPoint > 0 ? atPoint : null, lastTotal: lastTotal > 0 ? lastTotal : null,
    vsLast: lastTotal > 0 ? (projected - lastTotal) / lastTotal * 100 : null,
    vsAtPoint: atPoint > 0 ? (sofar - atPoint) / atPoint * 100 : null,
    fillPct: projected > 0 ? Math.min(100, sofar / projected * 100) : 0,
    markPct: projected > 0 && atPoint > 0 ? Math.min(100, atPoint / projected * 100) : null,
  }
}

// Where gross revenue goes. The parts add up to gross exactly: the fourth is what is left after net, cancelled, RTO
// and returns (GST and other adjustments). Returned and cancelled revenue carry their own GST, so this is not the
// "GST collected" figure.
export function breakdownParts(data) { return grossBreakdown(data).parts }

// Share change per part vs the previous period, in percentage points (this share − previous share).
export function shareChanges(parts, prevParts) {
  if (!prevParts?.length) return null
  const prev = Object.fromEntries(prevParts.map(p => [p.key, p.pct]))
  return Object.fromEntries(parts.map(p => [p.key, prev[p.key] != null ? p.pct - prev[p.key] : null]))
}

export function grossBreakdown(data) {
  const gross = data?.totalRev || 0
  const net = data?.netRevenueCalc || 0
  const cancelled = data?.cancellRev || 0
  // Offline credit notes (inc. GST) sit inside returnRev (the Return % numerator); show them on their own line, so RTO & returns
  // keeps only the e-commerce part. Same total, nothing deducted twice. Credit notes are booked on the credit-note date.
  const cn = Math.min(Math.max(data?.chMap?.offline_sales?.returnRev || 0, 0), Math.max(data?.returnRev || 0, 0))
  const rto = (data?.rtoRevDirect || 0) + (data?.returnRev || 0) - cn
  const cir = data?.cirRev || 0
  const adj = gross - net - cancelled - rto - cn - cir
  const parts = [
    { key: 'net', label: 'Net revenue', value: net },
    { key: 'gst', label: 'GST & adjustments', value: adj },
    { key: 'cancel', label: 'Cancelled', value: cancelled },
    { key: 'rto', label: 'RTO & returns', value: rto },
    { key: 'cn', label: 'Credit notes', value: cn },
    { key: 'cir', label: 'Customer returns (CIR)', value: cir },
  ].map(p => ({ ...p, pct: gross > 0 ? p.value / gross * 100 : 0 }))
  return { gross, parts, negativeBalance: adj < 0 }
}
