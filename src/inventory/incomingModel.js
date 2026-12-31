// Pure roll-ups for Inventory → Incoming (IncomingPage.jsx). Inputs come from POST /api/inward
// { mode: 'incoming' }: `lines` (open order lines, decoded) and `booked` (POs booked per day ×
// warehouse × source type, columnar). Dates are YYYY-MM-DD strings throughout.
import { addDays } from './inwardUtils.js'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const GRAINS = [
  { value: 'day', label: 'Day', span: 'last 60 days' },
  { value: 'week', label: 'Week', span: 'last 26 weeks' },
  { value: 'month', label: 'Month', span: 'since Apr 25' },
  { value: 'year', label: 'Year', span: 'financial years (Apr–Mar)' },
]

const weekday = d => new Date(d + 'T00:00:00Z').getUTCDay() // 0 = Sunday
// Start of the bucket a date falls in. Weeks start Monday; years are Indian financial years (Apr–Mar).
export function bucketStart(d, grain) {
  if (grain === 'day') return d
  if (grain === 'week') return addDays(d, -((weekday(d) + 6) % 7))
  if (grain === 'month') return `${d.slice(0, 7)}-01`
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7))
  return `${m >= 4 ? y : y - 1}-04-01`
}
function nextBucket(b, grain) {
  if (grain === 'day') return addDays(b, 1)
  if (grain === 'week') return addDays(b, 7)
  const y = Number(b.slice(0, 4)), m = Number(b.slice(5, 7))
  if (grain === 'month') return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  return `${y + 1}-04-01`
}
export function bucketLabel(b, grain) {
  const y = b.slice(2, 4), m = MON[Number(b.slice(5, 7)) - 1], day = Number(b.slice(8, 10))
  if (grain === 'day') return `${day} ${m}`
  if (grain === 'week') return `wk ${day} ${m}`
  if (grain === 'month') return `${m} ${y}`
  return `FY${y}-${String(Number(y) + 1).padStart(2, '0')}`
}

export function decodeBooked(payload) {
  const cols = payload?.bookedCols || []
  return (payload?.booked || []).map(a => Object.fromEntries(cols.map((c, i) => [c, a[i]])))
}

// Booking trend: one point per bucket (empty buckets = 0) with totals and a per-source split.
// Day / week windows end today; month / year run from the first booking.
export function bookingTrend(booked, grain, today) {
  if (!booked.length || !today) return []
  const first = booked.reduce((a, r) => (r.d < a ? r.d : a), today)
  const from = grain === 'day' ? addDays(today, -59) : grain === 'week' ? addDays(today, -7 * 25) : first
  const start = bucketStart(from, grain), end = bucketStart(today, grain)
  const out = new Map()
  for (let b = start; b <= end; b = nextBucket(b, grain)) out.set(b, { date: b, pos: 0, lines: 0, pcs: 0, unclear: 0, bySource: {} })
  for (const r of booked) {
    if (r.d < from || r.d > today) continue
    const p = out.get(bucketStart(r.d, grain))
    if (!p) continue
    p.pos += r.pos; p.lines += r.lines; p.pcs += r.pcs; p.unclear += r.unclear
    const s = (p.bySource[r.sourceType] ||= { pos: 0, lines: 0, pcs: 0 })
    s.pos += r.pos; s.lines += r.lines; s.pcs += r.pcs
  }
  return [...out.values()]
}

// POs booked between two dates (inclusive), summed.
export function bookedBetween(booked, from, to) {
  const t = { pos: 0, lines: 0, pcs: 0 }
  for (const r of booked) if (r.d >= from && r.d <= to) { t.pos += r.pos; t.lines += r.lines; t.pcs += r.pcs }
  return t
}

// Warehouse bars. metric: 'booked' (POs booked since `from`), 'open' (open POs), 'pending' (pieces).
// Top `top` warehouses, the rest folded into "Other (n)".
export function facilityBars({ booked, lines, metric, from, top = 12 }) {
  const m = new Map()
  const add = (f, v) => m.set(f || 'Unknown', (m.get(f || 'Unknown') || 0) + v)
  if (metric === 'booked') {
    for (const r of booked) if (!from || r.d >= from) add(r.facility, r.pos)
  } else if (metric === 'open') {
    const seen = new Map()
    for (const l of lines) if (l.status !== 'full') {
      const f = l.facility || 'Unknown'
      if (!seen.has(f)) seen.set(f, new Set())
      seen.get(f).add(l.po)
    }
    for (const [f, s] of seen) m.set(f, s.size)
  } else {
    for (const l of lines) if (l.status !== 'full' && l.pending) add(l.facility, l.pending)
  }
  const rows = [...m].map(([facility, value]) => ({ facility, value })).filter(r => r.value > 0).sort((a, b) => b.value - a.value)
  if (rows.length <= top) return rows
  const rest = rows.slice(top)
  return [...rows.slice(0, top), { facility: `Other (${rest.length})`, value: rest.reduce((a, r) => a + r.value, 0), other: true }]
}

// Pending pieces by expected week: an "Overdue" bar, the next `weeks` weeks (Monday starts, this
// week first), then "Later". Unit-unclear lines and fully received lines carry no pieces.
export function arrivalsByWeek(lines, today, weeks = 12) {
  const wk0 = bucketStart(today, 'week')
  const buckets = [{ key: 'overdue', label: 'Overdue', pcs: 0, lines: 0, overdue: true }]
  for (let i = 0; i < weeks; i++) {
    const b = addDays(wk0, 7 * i)
    buckets.push({ key: b, label: i === 0 ? 'This wk' : bucketLabel(b, 'week').replace('wk ', ''), pcs: 0, lines: 0 })
  }
  buckets.push({ key: 'later', label: 'Later', pcs: 0, lines: 0 })
  const idx = new Map(buckets.map((b, i) => [b.key, i]))
  const lastWk = addDays(wk0, 7 * (weeks - 1))
  for (const l of lines) {
    if (l.status === 'full' || l.status === 'noeta' || !l.eta) continue
    const key = l.eta < today ? 'overdue' : bucketStart(l.eta, 'week') > lastWk ? 'later' : bucketStart(l.eta, 'week')
    const b = buckets[idx.get(key)]
    if (!b) continue
    b.lines++
    b.pcs += l.pending || 0
  }
  return buckets
}

// Vendor pendency: one row per vendor over open lines, plus 12-month fill rate from vendorPerf.
export function vendorPendency(lines, vendorPerf = {}) {
  const m = new Map()
  for (const l of lines) {
    if (!m.has(l.vendor)) m.set(l.vendor, { vendor: l.vendor, sourceType: l.sourceType, openPos: new Set(), closePos: new Set(), lines: 0,
      pending: 0, due30: 0, later: 0, arriving: 0, stale: 0, noeta: 0, unclear: 0, toClose: 0, maxOverdue: 0, lastGrn: null, nextEta: null })
    const g = m.get(l.vendor)
    if (l.status === 'full') { g.toClose++; g.closePos.add(l.po); continue }
    g.openPos.add(l.po); g.lines++
    if (l.unit === 'unclear') g.unclear++
    else { g.pending += l.pending || 0; if (g[l.status] != null) g[l.status] += l.pending || 0 }
    g.maxOverdue = Math.max(g.maxOverdue, l.overdueDays || 0)
    if (l.lastGrn && (!g.lastGrn || l.lastGrn > g.lastGrn)) g.lastGrn = l.lastGrn
    if (l.eta && (l.status === 'due30' || l.status === 'later') && (!g.nextEta || l.eta < g.nextEta)) g.nextEta = l.eta
  }
  return [...m.values()].map(g => {
    const perf = vendorPerf[g.vendor] || {}
    return { ...g, openPos: g.openPos.size, closePos: g.closePos.size, overdue: g.arriving + g.stale,
      fill: perf.fill ?? null, pos12m: perf.pos12m ?? null, _key: g.vendor }
  })
}

// The same calendar days last month as 1st-of-this-month → today (clipped to last month's length).
export function sameDaysLastMonth(today) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), day = Number(today.slice(8, 10))
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate()
  const from = `${py}-${String(pm).padStart(2, '0')}-01`
  return { from, to: addDays(from, Math.min(day, last) - 1) }
}

// PO date filter (Inventory → POs). Filters by the date a PO was raised. 'all' = no filter.
// Financial year runs April → March.
export const PO_DATE_PRESETS = [['all', 'All dates'], ['mtd', 'This month'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['fy', 'This FY'], ['lastfy', 'Last FY'], ['custom', 'Custom']]
export function poDateRange(preset, today, custom = {}) {
  if (!today || !preset || preset === 'all') return null
  const y = Number(today.slice(0, 4)), fyStart = Number(today.slice(5, 7)) >= 4 ? y : y - 1
  if (preset === 'mtd') return { from: `${today.slice(0, 7)}-01`, to: today }
  if (preset === '30' || preset === '90') return { from: addDays(today, -Number(preset) + 1), to: today }
  if (preset === 'fy') return { from: `${fyStart}-04-01`, to: today }
  if (preset === 'lastfy') return { from: `${fyStart - 1}-04-01`, to: `${fyStart}-03-31` }
  if (preset === 'custom') {
    const from = custom.from || null, to = custom.to || null
    if (!from && !to) return null
    return from && to && from > to ? { from: to, to: from } : { from, to }
  }
  return null
}
export const inPoRange = (d, range) => !range || (!!d && (!range.from || d >= range.from) && (!range.to || d <= range.to))
