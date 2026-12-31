// Inventory → POs, phone / tablet view. Built from the shared phone kit, like Inward and the other phone pages:
// a green master card for the open position, the booking trend in a second master card, list cards with "View all"
// (FullScreenList). Same numbers and rules as the desktop page: everything comes from usePosView / posModel.
import { useMemo, useState } from 'react'
import { C } from '../../utils.js'
import MasterTrendCard from '../../responsive/MasterTrendCard.jsx'
import FullScreenList from '../../responsive/FullScreenList.jsx'
import { Card, ShowAllButton, Chips, ChipRow } from '../../responsive/CardKit.jsx'
import FilterSheet from '../../responsive/FilterSheet.jsx'
import { CardState } from '../../shell/Skeleton.jsx'
import { InfoTip } from '../InwardPage.jsx'
import { usePosView } from '../desktop/incoming/usePosView.js'
import { posInsights, warehouseRows, arrivingGroups, fillTone, warehouseName, poRangeLabel } from '../desktop/incoming/posModel.js'
import { fmtUnitsShort } from '../desktop/shared/ivFormat.js'
import { bookingTrend, facilityBars, bucketLabel } from '../incomingModel.js'
import { fmtUnits, fmtDay, fmtDayYear, fmtPct, pctChange, addDays, dayDiff } from '../inwardUtils.js'

const M = C.m
// Status colours on phone: greens for "on time", amber / red for late (the phone kit's own tokens).
const STATUS_COLOR = { due30: M.green, later: M.g3, arriving: M.amber, stale: M.down, noeta: M.g4, full: M.g2 }
const NONE = []
const TONE_COLOR = { bad: M.down, watch: M.amber, good: M.green }
const FILL_COLOR = { good: M.green, watch: M.amber, bad: M.down }
const GRAN_OPTIONS = [{ id: 'day', label: 'Daily' }, { id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }]
const BOOK_METRICS = [{ id: 'pos', label: 'POs' }, { id: 'lines', label: 'Lines' }, { id: 'pcs', label: 'Pieces' }]
const FAC_OPTIONS = [{ id: 'booked', label: 'Booked · 90 days' }, { id: 'open', label: 'Open POs' }, { id: 'pending', label: 'Pending pcs' }]
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dm = d => (d ? `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}` : '—')
const pcsText = (l, key) => (l.unit === 'unclear' ? 'unit unclear' : fmtUnits(l[key]))
const pct0 = f => (f > 0 && f < 0.01 ? '<1%' : `${Math.round(f * 100)}%`)
const nPos = n => `${fmtUnits(n)} PO${n === 1 ? '' : 's'}`
const inDays = n => (n == null ? '' : n === 0 ? 'today' : `in ${n} d`)
const plainRich = s => String(s).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((t, i) => (t.startsWith('**') ? <b key={i}>{t.slice(2, -2)}</b> : <span key={i}>{t}</span>))

// List row: title + grey sub on the left, value + small line on the right; a button when tappable.
function Row({ title, sub, value, small, smallColor, onClick, first, bar }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, rowGap: 4, alignItems: 'start', width: '100%', minHeight: 52, padding: '9px 0',
        border: 'none', borderTop: first ? 'none' : `1px solid ${M.line}`, background: 'transparent', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: onClick ? 'pointer' : 'default', boxSizing: 'border-box' }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 600, lineHeight: '17px', overflowWrap: 'anywhere' }}>{title}</span>
        {sub && <span style={{ display: 'block', fontSize: 12, lineHeight: '16px', color: M.muted, marginTop: 1 }}>{sub}</span>}
      </span>
      <span style={{ textAlign: 'right' }}>
        <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        {small && <span style={{ display: 'block', fontSize: 12, lineHeight: '16px', whiteSpace: 'nowrap', color: smallColor || M.muted, fontVariantNumeric: 'tabular-nums' }}>{small}</span>}
      </span>
      {bar != null && <span aria-hidden="true" style={{ gridColumn: '1 / -1', height: 4, background: M.line, borderRadius: 2, overflow: 'hidden' }}>
        <i style={{ display: 'block', height: '100%', width: `${Math.max(1, Math.min(100, bar))}%`, background: M.green, borderRadius: 2 }} />
      </span>}
    </Tag>
  )
}

// Small coloured tag next to a vendor name.
const Tag = ({ color, children }) => (
  <span style={{ display: 'inline-block', marginLeft: 6, padding: '1px 6px', borderRadius: 8, fontSize: 11, fontWeight: 600, lineHeight: '15px', color, border: `1px solid ${color}`, whiteSpace: 'nowrap', verticalAlign: 1 }}>{children}</span>
)

// Pending pieces by status: one split bar + a legend; tap a status to filter the lists below (tap again to clear).
function StatusSplit({ rows, value, onChange }) {
  const total = rows.reduce((a, r) => a + r.value, 0) || 1
  return (
    <div style={{ marginTop: 6 }}>
      <div role="img" aria-label="Pending pieces by status" style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: M.line }}>
        {rows.map(r => <i key={r.id} style={{ width: `${(r.value / total) * 100}%`, background: r.color, opacity: value && value !== r.id ? 0.35 : 1 }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 0, marginTop: 4 }}>
        {rows.map(r => {
          const on = value === r.id
          return (
            <button key={r.id} type="button" aria-pressed={on} onClick={() => onChange(on ? null : r.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, minHeight: 28, padding: '0 6px', margin: '0 -6px', border: 'none', borderRadius: 6,
                background: on ? M.soft : 'transparent', fontFamily: 'var(--font)', fontSize: 12, color: M.muted, textAlign: 'left', cursor: 'pointer', opacity: value && !on ? 0.6 : 1 }}>
              <i style={{ width: 9, height: 9, borderRadius: 2, background: r.color, flex: 'none' }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, fontWeight: on ? 700 : 400, color: on ? M.ink : M.muted }}>{r.label}</span>
              <b style={{ marginLeft: 'auto', color: M.ink, fontVariantNumeric: 'tabular-nums' }}>{fmtUnits(r.value)}</b>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Expected arrivals: one bar per week (late first in red, after 12 weeks light), three ticks, fixed height.
function ArrivalBars({ buckets }) {
  const max = Math.max(1, ...buckets.map(b => b.pcs))
  const n = buckets.length
  if (!n) return <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>Nothing pending in this view.</div>
  const tick = i => (buckets[i].overdue ? 'Late' : buckets[i].key === 'later' ? '12 wk+' : dm(buckets[i].key))
  const ticks = [...new Set([0, Math.floor(n / 2), n - 1])]
  return (
    <div>
      <div role="img" aria-label="Pending pieces by expected week" style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 96 }}>
        {buckets.map(b => (
          <i key={b.key} title={`${b.label}: ${fmtUnits(b.pcs)} pcs`} style={{ flex: '1 1 0', minWidth: 0, height: `${b.pcs > 0 ? Math.max(4, (b.pcs / max) * 100) : 2}%`, borderRadius: '3px 3px 0 0',
            background: b.pcs > 0 ? (b.overdue ? M.down : b.key === 'later' ? M.g3 : M.green) : M.line }} />
        ))}
      </div>
      <div aria-hidden="true" style={{ position: 'relative', height: 16, marginTop: 4, fontSize: 12, color: M.muted }}>
        {ticks.map(i => <span key={i} style={{ position: 'absolute', whiteSpace: 'nowrap', ...(i === 0 ? { left: 0 } : i === n - 1 ? { right: 0 } : { left: `${((i + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }) }}>{tick(i)}</span>)}
      </div>
    </div>
  )
}

// phoneCtl (from InventoryPage): the PO date range from the header date pill ({ start, end }), the filters from the header
// filter icon ({ source: [], warehouse: [], status: [one] }) and that sheet's open state. Without it (tests) the page keeps
// its own state and opens on month to date.
// Booked over time: one bar per day / week / month (the bucket still filling drawn lighter). Tap a bar for its value.
function BookedBars({ points, metric, grain, partialLast }) {
  const [sel, setSel] = useState(null)
  const n = points.length
  if (!n) return <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>No POs booked in this view.</div>
  const vals = points.map(p => p[metric] || 0)
  const max = Math.max(1, ...vals)
  const total = vals.reduce((a, b) => a + b, 0)
  const unit = metric === 'pos' ? 'POs' : metric === 'lines' ? 'lines' : 'pieces'
  const i = sel != null && sel < n ? sel : null
  const ticks = [...new Set([0, Math.floor(n / 2), n - 1])]
  return (
    <div>
      <div style={{ fontSize: 13, color: M.muted, minHeight: 20, marginBottom: 6 }} aria-live="polite">
        {i != null
          ? <><b style={{ color: M.ink }}>{bucketLabel(points[i].date, grain)}</b> · <b style={{ color: M.ink }}>{fmtUnits(vals[i])}</b> {unit}{partialLast && i === n - 1 ? ' so far' : ''}</>
          : <><b style={{ color: M.ink }}>{fmtUnits(total)}</b> {unit} in {n} {grain === 'day' ? 'day' : grain === 'week' ? 'week' : 'month'}{n === 1 ? '' : 's'} · tap a bar</>}
      </div>
      <div role="img" aria-label={`${unit} booked per ${grain}`} style={{ display: 'flex', alignItems: 'flex-end', gap: n > 40 ? 1 : 3, height: 110 }}>
        {points.map((p, k) => (
          <button key={p.date} type="button" onClick={() => setSel(k === i ? null : k)} aria-label={`${bucketLabel(p.date, grain)}: ${fmtUnits(vals[k])} ${unit}`}
            style={{ flex: '1 1 0', minWidth: 0, height: '100%', padding: 0, border: 'none', background: 'transparent', display: 'flex', alignItems: 'flex-end', cursor: 'pointer' }}>
            <i style={{ display: 'block', width: '100%', height: `${vals[k] > 0 ? Math.max(3, (vals[k] / max) * 100) : 1.5}%`, borderRadius: '3px 3px 0 0',
              background: vals[k] > 0 ? (k === i ? M.greenDark : M.green) : M.line, opacity: partialLast && k === n - 1 && k !== i ? 0.45 : 1 }} />
          </button>
        ))}
      </div>
      <div aria-hidden="true" style={{ position: 'relative', height: 16, marginTop: 4, fontSize: 12, color: M.muted }}>
        {ticks.map(k => <span key={k} style={{ position: 'absolute', whiteSpace: 'nowrap', ...(k === 0 ? { left: 0 } : k === n - 1 ? { right: 0 } : { left: `${((k + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }) }}>{bucketLabel(points[k].date, grain)}</span>)}
      </div>
    </div>
  )
}

export default function IncomingMobile({ data, loading, error, invData, invLoading, onRetry, layout = 'phone', phoneCtl = null }) {
  const [ownFilters, setOwnFilters] = useState({})
  const [ownSheet, setOwnSheet] = useState(false)
  const filters = phoneCtl?.filters || ownFilters, setFilters = phoneCtl?.setFilters || setOwnFilters
  const sheetOpen = phoneCtl ? phoneCtl.sheetOpen : ownSheet, setSheetOpen = phoneCtl?.setSheetOpen || setOwnSheet
  const status = filters.status?.[0] || null
  const setStatus = id => setFilters(f => { const n = { ...f }; if (id) n.status = [id]; else delete n.status; return n })
  const [gran, setGran] = useState('day')
  const [bookMetric, setBookMetric] = useState('pos')
  const [facMetric, setFacMetric] = useState('booked')
  const [vendor, setVendor] = useState(null)
  const [poOpen, setPoOpen] = useState(null)
  const [fullFuture, setFullFuture] = useState(false)
  const [fullVendors, setFullVendors] = useState(false)
  const dToday = data?.today
  const dStart = phoneCtl?.dates?.start, dEnd = phoneCtl?.dates?.end
  const range = useMemo(() => (dStart ? { from: dStart, to: dEnd || dToday } : dToday ? { from: `${dToday.slice(0, 7)}-01`, to: dToday } : null), [dStart, dEnd, dToday])
  const trendEnd = range?.to && dToday && range.to < dToday ? range.to : dToday
  const sources = filters.source || NONE, warehouses = filters.warehouse || NONE
  const v = usePosView({ data, invData, sources, warehouses, range, status })
  const { today, labelOf, sourceOpts, warehouseOpts, lines, booked, totals, close, pace, shift, arrivals, vendors, future } = v

  // Booking chart. Daily = one bar per day from the 1st of the chart's last month (or every day of a PO date range up to 92 days).
  const rangeFrom = range?.from
  const dailyRange = !!rangeFrom && !!trendEnd && dayDiff(rangeFrom, trendEnd) < 92
  const monthStart = !trendEnd ? '' : dailyRange ? rangeFrom : `${trendEnd.slice(0, 7)}-01`
  const trend = useMemo(() => (gran === 'day'
    ? bookingTrend(booked, 'day', trendEnd).filter(p => p.date >= monthStart)
    : bookingTrend(booked, gran, trendEnd)), [booked, gran, trendEnd, monthStart])
  const fac = useMemo(() => warehouseRows(facilityBars({ booked, lines, metric: facMetric, from: facMetric === 'booked' && today ? addDays(today, -89) : null })), [booked, lines, facMetric, today])
  const facMax = Math.max(1, ...fac.rows.map(r => r.value))
  const groups = useMemo(() => (today ? arrivingGroups(future, today) : []), [future, today])
  const vendorTop = useMemo(() => [...vendors].sort((a, b) => b.pending - a.pending).slice(0, 5), [vendors])
  const vendorLines = useMemo(() => (vendor ? lines.filter(l => l.vendor === vendor && l.status !== 'full') : []), [lines, vendor])
  const poGroup = groups.find(g => g.po === poOpen)
  const insights = useMemo(() => (today ? posInsights({
    totals, vendors, arrivals, pace, close, shift,
    fmt: { n: fmtUnits, pct: f => `${Math.round(f * 100)}%`, short: fmtUnitsShort, day: fmtDay },
  }) : []), [today, totals, vendors, arrivals, pace, close, shift])

  if (error && !data) return <CardState m error={error} retry={onRetry} shape="hero" />
  if (!data || !today) return loading || !data ? <CardState m loading shape="hero" height={300} label="Loading open POs" /> : null

  const sourceLabel = sources.length ? sources.join(' + ') : 'all sources'
  const statusName = status ? (labelOf[status] || status) : ''
  const scopeText = `PO date ${poRangeLabel(range, today)} · ${sourceLabel}${warehouses.length ? ` · ${warehouses.length === 1 ? warehouseName(warehouses[0]) : `${warehouses.length} warehouses`}` : ''}${status ? ` · ${statusName}` : ''}`
  const STATUS_IDS = ['due30', 'later', 'arriving', 'stale', 'noeta']
  const sheetRows = [
    { key: 'source', label: 'Source', noun: 'sources', options: sourceOpts.map(x => ({ value: x })), selected: sources },
    { key: 'warehouse', label: 'Warehouse', noun: 'warehouses', options: warehouseOpts.map(x => ({ value: x, label: warehouseName(x) })), selected: warehouses },
    { key: 'status', label: 'Status', noun: 'statuses', multi: false, options: STATUS_IDS.map(x => ({ value: x, label: labelOf[x] || x })), selected: filters.status || [] },
  ].map(r => ({ ...r, set: r.selected.length > 0, summary: !r.selected.length ? 'All' : r.options.find(o => o.value === r.selected[0])?.label || r.selected[0],
    onApply: vals => setFilters(f => { const n = { ...f }; if (vals?.length) n[r.key] = vals; else delete n[r.key]; return n }) }))
  if (sheetRows[0].selected.length > 1) sheetRows[0].summary = `${sources[0]} +${sources.length - 1}`
  if (sheetRows[1].selected.length > 1) sheetRows[1].summary = `${warehouseName(warehouses[0])} +${warehouses.length - 1}`
  const statusRows = [
    { id: 'due30', label: labelOf.due30 || 'Due in 30 days', value: totals.due30 },
    { id: 'later', label: labelOf.later || 'Due later', value: totals.later },
    { id: 'arriving', label: 'Late, still arriving', value: totals.arriving },
    { id: 'stale', label: 'Late, no GRN 30d+', value: totals.stale },
    ...(totals.noeta ? [{ id: 'noeta', label: labelOf.noeta || 'No expected date', value: totals.noeta }] : []),
  ].map(r => ({ ...r, color: STATUS_COLOR[r.id] }))
  const overdueShare = totals.pending > 0 ? totals.overdue / totals.pending : 0

  const mtd = pace?.mtd || { pos: 0, lines: 0, pcs: 0 }, prev = pace?.prev || { pos: 0, lines: 0, pcs: 0 }
  // Booked tiles: this month to date, with the change vs the same days last month next to the value.
  const bookTile = (k, label, tileLabel, def) => {
    const d = pctChange(mtd[k], prev[k])
    return { key: `book-${k}`, label, tileLabel, value: fmtUnits(mtd[k]), def: `${def} Same days last month: ${fmtUnits(prev[k])}.`,
      tileValue: <>{fmtUnits(mtd[k])}{d != null && Number.isFinite(d) && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 600, color: M.muted }}>{d >= 0 ? '▲' : '▼'}{Math.abs(d).toFixed(Math.abs(d) < 1 ? 1 : 0)}%</span>}</> }
  }
  const openMetrics = [
    { key: 'pending', label: 'Pending pieces', value: fmtUnits(totals.pending),
      sub: `${totals.pending > 0 ? `${pct0(overdueShare)} overdue · ` : ''}${fmtUnits(totals.openPos)} open POs · PO date ${poRangeLabel(range, today)}${totals.unclear ? ` · + ${fmtUnits(totals.unclear)} lines unit unclear` : ''}`,
      def: 'Pieces ordered but not yet received, on open PO lines with a known unit. Tap a status below to filter the lists.' },
    { key: 'open', label: 'Open POs', value: fmtUnits(totals.openPos), sub: `${fmtUnits(totals.openLines)} order lines`, def: 'POs with at least one line not yet received in full.' },
    { key: 'due30', label: 'Due in 30 days', value: fmtUnits(totals.due30), sub: `pieces · ${fmtUnits(totals.due30Lines)} lines`, def: 'Pending pieces expected in the next 30 days.' },
    { key: 'overdue', label: 'Overdue pieces', value: fmtUnits(totals.overdue), valueColor: totals.overdue > 0 ? M.down : undefined, sub: `${fmtUnits(totals.stale)} no GRN in 30 days`, def: 'Pending pieces past their expected date.' },
    { key: 'close', label: 'POs to close', value: fmtUnits(close.pos), sub: `${fmtUnits(close.lines)} lines, all received in full`, def: 'Every line of the PO has been received in full, but the PO is still open in Unicommerce.' },
    bookTile('pos', 'POs booked this month', 'POs booked MTD', 'POs raised from the 1st of this month to today, vs the same days last month (not filtered by the PO date).'),
    bookTile('pcs', 'Pieces booked this month', 'Pieces booked MTD', 'Pieces on POs raised this month to date (lines with a known unit), vs the same days last month.'),
  ]

  const note = (
    <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <li>Unicommerce POs since Apr 25{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}.</li>
      <li>Each order counted once across warehouse / carton copies. Received = GRNs.</li>
      <li>Carton lines without a confirmed piece count show as "unit unclear" (no pieces).</li>
      <li>Internal POs excluded. Vendors missing from the vendor mapping show as Unmapped.</li>
      <li>Inhouse includes monthly production-plan POs (plan quantities).</li>
      <li>POs to close: every line of the PO received in full, PO still open.</li>
      {data.unresolved?.lines ? <li>{fmtUnits(data.unresolved.lines)} open raw-material / unmapped-SKU lines not shown.</li> : null}
    </ul>
  )

  const groupSub = g => `${g.vendor} · due ${dm(g.eta)}${g.daysToGo != null ? ` (${inDays(g.daysToGo)})` : ''} · ${fmtUnits(g.lines.length)} line${g.lines.length === 1 ? '' : 's'}${g.pct != null ? ` · ${pct0(g.pct)} received` : ''}`
  const groupSmall = g => (g.oos > 0 ? `${fmtUnits(g.oos)} out of stock` : g.unclear ? `+ ${fmtUnits(g.unclear)} unit unclear` : 'pending pcs')
  const groupSorts = [
    { key: 'eta', label: 'Soonest', value: g => -Number(String(g.eta || '9999-12-31').replace(/-/g, '')), format: g => fmtUnits(g.pending) },
    { key: 'pending', label: 'Pending', value: g => g.pending, format: g => fmtUnits(g.pending) },
    { key: 'oos', label: 'Out of stock', value: g => g.oos, format: g => `${fmtUnits(g.oos)} OOS` },
  ]
  const poLineSorts = [
    { key: 'pending', label: 'Pending', value: l => l.pending || 0, format: l => pcsText(l, 'pending') },
    { key: 'doi', label: 'Lowest DOI', value: l => (l.doi == null || !(l.avgSale > 0) ? -1e9 : -l.doi), format: l => (l.doi == null || !(l.avgSale > 0) ? 'DOI —' : `DOI ${l.doi}d`) },
  ]
  const stockText = l => (l.stock == null ? (invLoading ? 'stock …' : 'stock —') : l.stock === 0 ? 'Out of stock' : `stock ${fmtUnits(l.stock)}${l.avgSale > 0 && l.doi != null ? ` · ${l.doi}d` : l.stock > 0 ? ' · no sales' : ''}`)
  const poLineSub = l => `${l.sku} · ${fmtUnits(l.received || 0)} of ${pcsText(l, 'ordered')} received · ${stockText(l)}`

  const vendorTitle = r => (
    <>{r.vendor}{r.staleTag && <Tag color={M.down}>{Math.round(r.staleShare * 100)}% of all stale</Tag>}{r.likelyOpen && <Tag color={M.amber}>likely just open</Tag>}</>
  )
  const vendorSub = r => {
    const tone = fillTone(r.fill)
    return <>{r.sourceType} · {nPos(r.openPos)} · {fmtUnits(r.lines)} line{r.lines === 1 ? '' : 's'}{r.closePos ? ` · ${fmtUnits(r.closePos)} to close` : ''}{r.fill != null && <> · fill <b style={{ color: FILL_COLOR[tone] || M.muted, fontWeight: 600 }}>{fmtPct(r.fill * 100, 0)}</b></>}</>
  }
  const vendorSubText = r => `${r.sourceType} · ${nPos(r.openPos)} · ${fmtUnits(r.lines)} line${r.lines === 1 ? '' : 's'}${r.staleTag ? ` · ${Math.round(r.staleShare * 100)}% of all stale` : ''}${r.likelyOpen ? ' · likely just open' : ''}${r.fill != null ? ` · fill ${fmtPct(r.fill * 100, 0)}` : ''}`
  const vendorSorts = [
    { key: 'pending', label: 'Pending', value: r => r.pending, format: r => fmtUnits(r.pending) },
    { key: 'stale', label: 'Stale', value: r => r.stale, format: r => fmtUnits(r.stale) },
    { key: 'openPos', label: 'Open POs', value: r => r.openPos, format: r => fmtUnits(r.openPos) },
  ]
  const lineSorts = [
    { key: 'overdueDays', label: 'Most late', value: l => l.overdueDays || 0, format: l => pcsText(l, 'pending') },
    { key: 'pending', label: 'Pending', value: l => l.pending || 0, format: l => pcsText(l, 'pending') },
  ]

  return (
    <>
      <MasterTrendCard metrics={openMetrics} layout={layout} summary={<StatusSplit rows={statusRows} value={status} onChange={setStatus} />} />


      {insights.length > 0 && (
        <Card title="What stands out" sub={scopeText}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {insights.map(l => (
              <li key={l.id} style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: '18px', padding: '5px 0', color: M.ink }}>
                <i style={{ width: 7, height: 7, borderRadius: '50%', background: TONE_COLOR[l.tone] || M.green, marginTop: 6, flex: '0 0 auto' }} />
                <span style={{ minWidth: 0 }}>{plainRich(l.text)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="POs booked" sub={gran === 'day' ? `${fmtDay(monthStart)} – ${fmtDay(trendEnd)}${dailyRange ? '' : ', month to date'}` : gran === 'week' ? 'Last 26 weeks, in the PO date range' : 'By month, in the PO date range'}>
        <ChipRow>
          <Chips label="Grain" inline value={gran} onChange={setGran} options={GRAN_OPTIONS} />
          <Chips label="Measure" inline value={bookMetric} onChange={setBookMetric} options={BOOK_METRICS} />
        </ChipRow>
        <BookedBars key={`${gran}|${bookMetric}`} points={trend} metric={bookMetric} grain={gran} partialLast={trendEnd === today} />
      </Card>

      <Card title="Expected arrivals" sub={`Pending pieces by expected week · red = past its expected date${status ? ` · ${statusName}` : ''}`}>
        <ArrivalBars buckets={arrivals} />
      </Card>

      <Card title="POs by warehouse">
        <Chips label="Warehouse metric" value={facMetric} onChange={setFacMetric} options={FAC_OPTIONS} />
        {fac.rows.map((r, i) => <Row key={r.facility} first={i === 0} title={r.name} value={fmtUnits(r.value)} small={fac.total ? pct0(r.share) : null} bar={(r.value / facMax) * 100} />)}
        {!fac.rows.length && <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>Nothing for this view.</div>}
      </Card>

      <Card title="Arriving next" sub={`${nPos(groups.length)} expected from today on · soonest first · tap a PO for its lines`}>
        {groups.slice(0, 5).map((g, i) => (
          <Row key={g.po} first={i === 0} title={g.po} sub={groupSub(g)} value={fmtUnits(g.pending)} onClick={() => setPoOpen(g.po)}
            small={groupSmall(g)} smallColor={g.oos > 0 ? M.down : undefined} />
        ))}
        {!groups.length && <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>Nothing expected from today on in this view.</div>}
        {groups.length > 5 && <ShowAllButton onClick={() => setFullFuture(true)}>View all {fmtUnits(groups.length)} POs →</ShowAllButton>}
      </Card>

      <Card title="Pendency by vendor" sub={`${fmtUnits(vendors.length)} vendors · tap a vendor for its open lines`}>
        {vendorTop.map((r, i) => (
          <Row key={r.vendor} first={i === 0} title={vendorTitle(r)} sub={vendorSub(r)} value={fmtUnits(r.pending)} onClick={() => setVendor(r.vendor)}
            small={r.overdue > 0 ? `${fmtUnits(r.overdue)} late` : 'none late'} smallColor={r.overdue > 0 ? M.down : undefined} />
        ))}
        {!vendors.length && <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>No open lines in this view.</div>}
        {vendors.length > 5 && <ShowAllButton onClick={() => setFullVendors(true)}>View all {fmtUnits(vendors.length)} vendors →</ShowAllButton>}
      </Card>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: M.muted, padding: '0 4px' }}>
        <span>Source: Unicommerce purchase orders and GRNs{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}</span>
        <InfoTip text={note} label="About this data" width={300} />
      </div>

      <FullScreenList open={fullFuture} onClose={() => setFullFuture(false)} title="Arriving next" noun="POs" items={groups} sorts={groupSorts} initialSort="eta"
        name={g => g.po} sub={groupSub} searchText={g => `${g.po} ${g.vendor} ${warehouseName(g.facility)} ${g.lines.map(l => `${l.sku} ${l.name}`).join(' ')}`}
        valueColor={(g, k) => (k === 'oos' && g.oos > 0 ? M.down : undefined)} onSelect={g => { setFullFuture(false); setPoOpen(g.po) }} />
      <FullScreenList open={!!poGroup} onClose={() => setPoOpen(null)} title={poGroup ? `${poGroup.po} · ${poGroup.vendor}` : ''} noun="lines" items={poGroup?.lines || []} sorts={poLineSorts} initialSort="pending"
        name={l => l.name} sub={poLineSub} searchText={l => `${l.sku} ${l.name}`} valueColor={(l, k) => (k === 'pending' && l.stock === 0 ? M.down : undefined)} />
      <FullScreenList open={fullVendors} onClose={() => setFullVendors(false)} title="Pendency by vendor" noun="vendors" items={vendors} sorts={vendorSorts} initialSort="pending"
        name={r => r.vendor} sub={vendorSubText} searchText={r => `${r.vendor} ${r.sourceType}`} valueColor={(r, k) => (k === 'stale' && r.stale > 0 ? M.down : undefined)}
        onSelect={r => { setFullVendors(false); setVendor(r.vendor) }} />
      <FullScreenList open={!!vendor} onClose={() => setVendor(null)} title={vendor || ''} noun="open lines" items={vendorLines} sorts={lineSorts} initialSort="overdueDays"
        name={l => `${l.sku} · ${l.name}`} searchText={l => `${l.sku} ${l.name} ${l.po}`}
        sub={l => `${labelOf[l.status] || l.status}${l.overdueDays ? ` · ${l.overdueDays} d late` : ''} · due ${dm(l.eta)} · ${l.po} · ${warehouseName(l.facility)}`}
        valueColor={l => (l.status === 'stale' ? M.down : l.status === 'arriving' ? M.amber : undefined)} />
      <FilterSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="PO filters" rows={sheetRows} resetLabel="Reset all" doneLabel="Show results"
        onReset={() => { setFilters({}); setSheetOpen(false) }} />
    </>
  )
}
