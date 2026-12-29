// Inventory → POs, desktop only: pure roll-ups on top of incomingModel.js. The phone view keeps useIncomingView's numbers;
// nothing here is used by it. Lines are the decoded open order lines of POST /api/inward { mode: 'incoming' }.
import { T } from './thresholds.js'
import { addDays, dayDiff } from '../../inwardUtils.js'
import { bucketStart, vendorPendency, bookedBetween, sameDaysLastMonth, inPoRange } from '../../incomingModel.js'

export const OPEN_STATUSES = ['due30', 'later', 'arriving', 'stale', 'noeta']
const isOpen = l => l.status !== 'full'
// Share as text; anything above 0 but under 0.1% reads "<0.1%".
export const pctText = f => (f == null || !Number.isFinite(f) ? '—' : f > 0 && f < 0.001 ? '<0.1%' : `${(f * 100).toFixed(1)}%`)
const sum = (ls, k = 'pending') => ls.reduce((a, l) => a + (l[k] || 0), 0)

// ── Warehouse names ── The source names stay as they are; these are display names only.
const WAREHOUSE_NAMES = {
  Frido_Manufaturing: 'Frido Manufacturing',
  Bangalore_Kadubesanhli_DS: 'Bangalore Kadubeesanahalli DS',
  Hexalog_GGN2: 'Hexalog Gurgaon 2',
  Gurgaon_Hexalog: 'Hexalog Gurgaon',
  'myfrido-BLR_Hexalog': 'Hexalog Bangalore',
  'myfrido-RTD': 'Vadgaon RTD',
  Beyond_Mum: 'Beyond Mumbai',
  Aaj_Kol_Item: 'AAJ Kolkata',
  Wareiq_HYD_item: 'WareIQ Hyderabad',
  Frido_store1: 'Frido store 1',
  Frido_0009: 'Frido store 0009',
}
// Names spelt wrong in Unicommerce (Data quality lists the ones on screen).
export const MISSPELT_WAREHOUSES = { Frido_Manufaturing: 'Manufacturing', Bangalore_Kadubesanhli_DS: 'Kadubeesanahalli' }
export function warehouseName(raw) {
  if (!raw) return 'Unknown'
  if (WAREHOUSE_NAMES[raw]) return WAREHOUSE_NAMES[raw]
  return String(raw).replace(/^myfrido-/i, '').replace(/[_-]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

// ── Filters ── sources / warehouses: arrays (empty = all); range: PO raised date (poDateRange); status: one status id or null.
export function filterLines(lines, { sources = [], warehouses = [], range = null, status = null } = {}) {
  return lines.filter(l => (!sources.length || sources.includes(l.sourceType))
    && (!warehouses.length || warehouses.includes(l.facility || 'Unknown'))
    && inPoRange(l.raised, range)
    && (!status || l.status === status))
}
export function filterBooked(booked, { sources = [], warehouses = [], range = null } = {}) {
  return booked.filter(r => (!sources.length || sources.includes(r.sourceType)) && (!warehouses.length || warehouses.includes(r.facility || 'Unknown')) && inPoRange(r.d, range))
}

// ── Headline ── Pieces and lines per status (unit-unclear lines add lines, not pieces).
export function statusTotals(lines) {
  const open = lines.filter(isOpen)
  const t = { pending: sum(open), openLines: open.length, openPos: new Set(open.map(l => l.po)).size, unclear: open.filter(l => l.unit === 'unclear').length }
  for (const s of OPEN_STATUSES) {
    const ls = open.filter(l => l.status === s)
    t[s] = sum(ls); t[`${s}Lines`] = ls.length
  }
  t.overdue = t.arriving + t.stale
  t.overdueLines = t.arrivingLines + t.staleLines
  return t
}

// POs to close: every line of the PO is received in full, yet the PO is still open in Unicommerce.
// (A PO with one full line and other open lines is not ready.) Per vendor too.
export function closeOut(lines) {
  const byPo = new Map()
  for (const l of lines) {
    const p = byPo.get(l.po) || { po: l.po, vendor: l.vendor, lines: 0, full: 0 }
    p.lines++; if (l.status === 'full') p.full++
    byPo.set(l.po, p)
  }
  const ready = [...byPo.values()].filter(p => p.full === p.lines)
  const byVendor = new Map()
  for (const p of ready) byVendor.set(p.vendor, (byVendor.get(p.vendor) || 0) + 1)
  return { pos: ready.length, lines: ready.reduce((a, p) => a + p.lines, 0), byVendor, poSet: new Set(ready.map(p => p.po)) }
}

// Booked this month to date vs the same days last month.
export function bookingPace(booked, today) {
  const prevR = sameDaysLastMonth(today)
  const mtd = bookedBetween(booked, `${today.slice(0, 7)}-01`, today), prev = bookedBetween(booked, prevR.from, prevR.to)
  return { mtd, prev, pct: prev.pos ? (mtd.pos - prev.pos) / prev.pos * 100 : null }
}

// ── Vendors ── vendorPendency (shared) plus the desktop columns: "to close" by the all-lines rule, share of all stale, tags.
export function vendorTable(lines, vendorPerf, close) {
  const rows = vendorPendency(lines, vendorPerf)
  const staleAll = rows.reduce((a, r) => a + r.stale, 0)
  return rows.filter(r => r.lines > 0 || close.byVendor.get(r.vendor)).map(r => {
    const staleShare = staleAll > 0 ? r.stale / staleAll : 0
    const likelyOpen = r.fill != null && r.fill >= T.likelyOpenFill && r.pending > 0 && r.stale / r.pending > T.likelyOpenStale
    return { ...r, closePos: close.byVendor.get(r.vendor) || 0, staleShare, staleTag: staleShare >= T.staleTagShare, likelyOpen }
  })
}
export const fillTone = f => (f == null ? '' : f >= T.fillGood ? 'good' : f >= T.fillBad ? 'watch' : 'bad')

// ── Warehouses ── facilityBars rows with display names and shares, plus the one-line takeaway.
export function warehouseRows(rows) {
  const total = rows.reduce((a, r) => a + r.value, 0)
  return { total, rows: rows.map(r => ({ ...r, name: r.other ? r.facility : warehouseName(r.facility), share: total ? r.value / total : 0 })) }
}
export function warehouseTakeaway(rows) {
  const named = rows.filter(r => !r.other)
  if (named.length < 2) return null
  const top3 = named.slice(0, 3).reduce((a, r) => a + r.share, 0)
  return { top: named[0].name, topShare: named[0].share, top3Share: top3, n: Math.min(3, named.length) }
}

// ── Arriving next ── future lines (due in 30 days / later) grouped by PO, soonest expected date first.
// Each group: ordered / received / pending over its future lines with a known unit, and how many SKUs are out of stock now.
export function arrivingGroups(rows, today) {
  const m = new Map()
  for (const r of rows) {
    const g = m.get(r.po) || { po: r.po, vendor: r.vendor, sourceType: r.sourceType, facility: r.facility, raised: r.raised, eta: r.eta, lines: [], ordered: 0, received: 0, pending: 0, oos: 0, unclear: 0 }
    g.lines.push(r)
    if (r.eta && (!g.eta || r.eta < g.eta)) g.eta = r.eta
    if (r.raised && (!g.raised || r.raised < g.raised)) g.raised = r.raised
    if (r.unit === 'unclear') g.unclear++
    else { g.ordered += r.ordered || 0; g.received += r.received || 0; g.pending += r.pending || 0 }
    if (r.stock === 0) g.oos++
    m.set(r.po, g)
  }
  return [...m.values()].map(g => ({
    ...g, _key: g.po, daysToGo: g.eta ? dayDiff(today, g.eta) : null,
    pct: g.ordered > 0 ? g.received / g.ordered : null,
    canClose: g.ordered > 0 && g.pending / g.ordered <= T.closeAfterGrn,
    lines: g.lines.sort((a, b) => (b.pending || 0) - (a.pending || 0)),
  })).sort((a, b) => (a.eta || '9999').localeCompare(b.eta || '9999') || b.pending - a.pending)
}

// ── Source shift ── share of POs booked by source, last financial year vs this one (to date).
export function sourceShift(booked, today) {
  const fy = bucketStart(today, 'year'), lastFy = `${Number(fy.slice(0, 4)) - 1}-04-01`
  const mix = (from, to) => {
    const by = {}
    let all = 0
    for (const r of booked) if (r.d >= from && r.d <= to) { by[r.sourceType] = (by[r.sourceType] || 0) + r.pos; all += r.pos }
    return { by, all }
  }
  const a = mix(lastFy, addDays(fy, -1)), b = mix(fy, today)
  if (!a.all || !b.all) return null
  const srcs = [...new Set([...Object.keys(a.by), ...Object.keys(b.by)])]
  if (srcs.length < 2) return null
  const moves = srcs.map(s => ({ source: s, from: (a.by[s] || 0) / a.all, to: (b.by[s] || 0) / b.all }))
    .map(x => ({ ...x, pts: (x.to - x.from) * 100 })).sort((x, y) => Math.abs(y.pts) - Math.abs(x.pts))
  if (Math.abs(moves[0].pts) < T.sourceShiftPts) return null
  return { lastFy, fy, moves: moves.filter(x => Math.abs(x.pts) >= T.sourceShiftPts).slice(0, 2), lastAll: a.all, thisAll: b.all }
}

// ── What stands out ── each box only when its rule fires; numbers are formatted by the caller (fmt = { n, pct, short, day }).
export function posInsights({ totals, vendors, arrivals, pace, close, shift, fmt }) {
  const out = []
  const { n, pct, short, day } = fmt
  if (totals.pending > 0 && totals.overdue / totals.pending >= T.overdueShare) {
    out.push({ id: 'overdue', tone: 'bad', text: `**${pct(totals.overdue / totals.pending)}** of pending pieces are overdue (**${short(totals.overdue)}** pcs). **${short(totals.stale)}** of them have had no GRN for 30+ days.` })
  }
  const top = [...vendors].sort((a, b) => b.pending - a.pending)[0]
  if (top && totals.pending > 0 && top.pending / totals.pending >= T.vendorShare) {
    out.push({ id: 'vendor', tone: 'bad', text: `**${top.vendor}** holds **${pct(top.pending / totals.pending)}** of all pending pieces${totals.stale > 0 && top.stale > 0 ? ` and **${pct(top.stale / totals.stale)}** of the stale ones` : ''}${top.fill != null ? `; its 12-month fill is **${pct(top.fill)}**` : ''}.` })
  }
  const weeks = arrivals.filter(b => !b.overdue && b.key !== 'later')
  const big = weeks.reduce((a, b) => (b.pcs > (a?.pcs || 0) ? b : a), null)
  if (big) {
    const due30 = vendors.reduce((a, v) => a + v.due30, 0)
    const lead = [...vendors].sort((a, b) => b.due30 - a.due30)[0]
    out.push({ id: 'week', tone: 'good', text: `Biggest week ahead: **week of ${day(big.key)}**, **${short(big.pcs)}** pcs on ${n(big.lines)} line${big.lines === 1 ? '' : 's'}.${lead && due30 > 0 && lead.due30 > 0 ? ` **${lead.vendor}** brings **${pct(lead.due30 / due30)}** of the next 30 days.` : ''}` })
  }
  if (pace && (pace.mtd.pos || pace.prev.pos)) {
    const up = pace.mtd.pos >= pace.prev.pos
    out.push({ id: 'pace', tone: up ? 'good' : 'watch', text: `**${n(pace.mtd.pos)} POs** booked this month so far, vs **${n(pace.prev.pos)}** on the same days last month${pace.pct != null ? ` (${up ? 'up' : 'down'} **${Math.abs(pace.pct).toFixed(0)}%**)` : ''}.` })
  }
  const likely = vendors.filter(v => v.likelyOpen)
  if (close.pos > 0 || likely.length) {
    const a = close.pos > 0 ? `**${n(close.pos)} POs** are received in full but still open (${n(close.lines)} lines): close them in Unicommerce.` : ''
    const likelyPcs = likely.reduce((s, v) => s + v.stale, 0)
    const b = likely.length ? `${a ? ' ' : ''}**${n(likely.length)} vendor${likely.length === 1 ? '' : 's'}** ${likely.length === 1 ? 'looks' : 'look'} likely just open: 12-month fill ${pct(T.likelyOpenFill)} or more, but most pending is stale (**${short(likelyPcs)}** pcs).` : ''
    out.push({ id: 'close', tone: 'watch', text: a + b })
  }
  if (shift) {
    const parts = shift.moves.map(m => `**${m.source}** ${pct(m.from)} → **${pct(m.to)}**`)
    out.push({ id: 'shift', tone: 'watch', text: `Source mix of POs booked, last FY vs this FY: ${parts.join(', ')}.` })
  }
  return out
}

// ── PO date control ──
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dLabel = (d, withYear) => `${Number(d.slice(8, 10))} ${MON3[Number(d.slice(5, 7)) - 1]}${withYear ? ` ${d.slice(2, 4)}` : ''}`
// "1 Dec – 28 Dec", with the year when the range is not all in the current year.
export function poRangeLabel(range, today) {
  if (!range) return 'All dates'
  const from = range.from, to = range.to || today
  if (!from) return `Until ${dLabel(to, true)}`
  const yr = from.slice(0, 4) !== to.slice(0, 4) || to.slice(0, 4) !== today?.slice(0, 4)
  return from === to ? dLabel(from, yr) : `${dLabel(from, yr)} – ${dLabel(to, yr)}`
}
// Presets, as explicit ranges (financial year = April to March).
export function poPresets(today) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), fy = m >= 4 ? y : y - 1
  const back = n => addDays(today, -n)
  const lmEnd = addDays(`${today.slice(0, 7)}-01`, -1)
  return [
    ['MTD', { from: `${today.slice(0, 7)}-01`, to: today }],
    ['Last month', { from: `${lmEnd.slice(0, 7)}-01`, to: lmEnd }],
    ['Last 7 days', { from: back(6), to: today }],
    ['Last 30 days', { from: back(29), to: today }],
    ['Last 90 days', { from: back(89), to: today }],
    ['This FY', { from: `${fy}-04-01`, to: today }],
    ['Last FY', { from: `${fy - 1}-04-01`, to: `${fy}-03-31` }],
  ]
}

