// Inventory → Incoming, phone / tablet view. Built from the shared phone kit, like Inward and the other phone pages:
// a green master card for the open position, the booking trend in a second master card, list cards with "View all"
// (FullScreenList). Same numbers as the desktop pages: everything comes from useIncomingView.
import { useMemo, useState } from 'react'
import { C } from '../../utils.js'
import MasterTrendCard from '../../responsive/MasterTrendCard.jsx'
import FullScreenList from '../../responsive/FullScreenList.jsx'
import { Card, ShowAllButton, Chips } from '../../responsive/CardKit.jsx'
import ActionList from '../../actions/ActionCard.jsx'
import { usePublishActions } from '../../actions/useActions.js'
import { rankActions } from '../../actions/actionModel.js'
import { CardState } from '../../shell/Skeleton.jsx'
import { buildIncomingActions } from '../inventoryActionRules.js'
import { InfoTip } from '../InwardPage.jsx'
import { useIncomingView } from '../useIncomingView.js'
import { bookingTrend, facilityBars } from '../incomingModel.js'
import { fmtUnits, fmtDayYear, fmtPct, pctChange, addDays } from '../inwardUtils.js'

const M = C.m
// Status colours on phone: greens for "on time", amber / red for late (the phone kit's own tokens).
const STATUS_COLOR = { due30: M.green, later: M.g3, arriving: M.amber, stale: M.down, noeta: M.g4, full: M.g2 }
const GRAN_TO_MODEL = { daily: 'day', weekly: 'week', monthly: 'month' }
const GRAN_OPTIONS = [{ id: 'daily', label: 'Last 60 days' }, { id: 'weekly', label: 'Last 26 weeks' }, { id: 'monthly', label: 'Since Apr 25' }]
const FAC_OPTIONS = [{ id: 'booked', label: 'Booked · 90 days' }, { id: 'open', label: 'Open POs' }, { id: 'pending', label: 'Pending pcs' }]
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dm = d => (d ? `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}` : '—')
const pcsText = (l, key) => (l.unit === 'unclear' ? 'unit unclear' : fmtUnits(l[key]))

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

// Pending pieces by status: one split bar + a two-column legend with the pieces.
function StatusSplit({ rows }) {
  const total = rows.reduce((a, r) => a + r.value, 0) || 1
  return (
    <div style={{ marginTop: 6 }}>
      <div role="img" aria-label="Pending pieces by status" style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: M.line }}>
        {rows.map(r => <i key={r.id} style={{ width: `${(r.value / total) * 100}%`, background: r.color }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 3, fontSize: 12, color: M.muted, marginTop: 6 }}>
        {rows.map(r => (
          <span key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
            <i style={{ width: 9, height: 9, borderRadius: 2, background: r.color, flex: 'none' }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{r.label}</span>
            <b style={{ marginLeft: 'auto', color: M.ink, fontVariantNumeric: 'tabular-nums' }}>{fmtUnits(r.value)}</b>
          </span>
        ))}
      </div>
    </div>
  )
}

// Expected arrivals: one bar per week (late first in red, after 12 weeks light), three ticks, fixed height.
function ArrivalBars({ buckets }) {
  const max = Math.max(1, ...buckets.map(b => b.pcs))
  const n = buckets.length
  const tick = i => (buckets[i].overdue ? 'Late' : buckets[i].key === 'later' ? '12 wk+' : dm(buckets[i].key))
  const ticks = [0, Math.floor(n / 2), n - 1]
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

export default function IncomingMobile({ data, loading, error, invData, invLoading, onRetry, layout = 'phone' }) {
  const [source, setSource] = useState('all')
  const [gran, setGran] = useState('monthly')
  const [facMetric, setFacMetric] = useState('booked')
  const [vendor, setVendor] = useState(null)
  const [fullFuture, setFullFuture] = useState(false)
  const [fullVendors, setFullVendors] = useState(false)

  const { today, labelOf, allLines, sources, lines, booked, kpi, arrivals, vendorRows, vendorLines, futureRows } = useIncomingView({ data, invData, source, q: '', vendor })

  const actions = useMemo(() => rankActions(buildIncomingActions({ lines: allLines, vendorPerf: data?.vendorPerf })), [allLines, data?.vendorPerf])
  usePublishActions('inventory-incoming', actions, today ? `open POs to ${fmtDayYear(today)}` : '')

  const groupTrend = useMemo(() => (_rows, g) => bookingTrend(booked, GRAN_TO_MODEL[g] || 'month', today), [booked, today])
  const facRows = useMemo(() => facilityBars({ booked, lines, metric: facMetric, from: today ? addDays(today, -89) : null }), [booked, lines, facMetric, today])
  const facMax = Math.max(1, ...facRows.map(r => r.value))
  const futureTop = useMemo(() => [...futureRows].sort((a, b) => (a.eta < b.eta ? -1 : a.eta > b.eta ? 1 : (b.pending || 0) - (a.pending || 0))).slice(0, 5), [futureRows])
  const vendorTop = useMemo(() => [...vendorRows].sort((a, b) => b.pending - a.pending).slice(0, 5), [vendorRows])
  const sourceLabel = source === 'all' ? 'all sources' : source

  if (error && !data) return <CardState m error={error} retry={onRetry} shape="hero" />
  if (!data || !kpi) return loading || !data ? <CardState m loading shape="hero" height={300} label="Loading open POs" /> : null

  const statusRows = [
    { id: 'due30', label: labelOf.due30 || 'Due in 30 days', value: kpi.due30 },
    { id: 'later', label: labelOf.later || 'Due later', value: kpi.later },
    { id: 'arriving', label: 'Late, still arriving', value: kpi.arriving },
    { id: 'stale', label: 'Late, no GRN 30d+', value: kpi.stale },
    ...(kpi.noeta ? [{ id: 'noeta', label: labelOf.noeta || 'No expected date', value: kpi.noeta }] : []),
  ].map(r => ({ ...r, color: STATUS_COLOR[r.id] }))

  const openMetrics = [
    { key: 'pending', label: 'Pending pieces', value: fmtUnits(kpi.pending), sub: `${fmtUnits(kpi.openPos)} open POs · ${sourceLabel}${kpi.unclear ? ` · + ${fmtUnits(kpi.unclear)} lines unit unclear` : ''}`,
      def: 'Pieces ordered but not yet received, on open PO lines with a known unit.' },
    { key: 'open', label: 'Open POs', value: fmtUnits(kpi.openPos), sub: `${fmtUnits(kpi.openLines)} order lines`, def: 'POs with at least one line not yet received in full.' },
    { key: 'due30', label: 'Due in 30 days', value: fmtUnits(kpi.due30), sub: `pieces · ${fmtUnits(kpi.due30Lines)} lines`, def: 'Pending pieces expected in the next 30 days.' },
    { key: 'overdue', label: 'Overdue pieces', value: fmtUnits(kpi.overdue), valueColor: kpi.overdue > 0 ? M.down : undefined, sub: `${fmtUnits(kpi.stale)} no GRN in 30 days`, def: 'Pending pieces past their expected date.' },
    { key: 'close', label: 'POs to close', value: fmtUnits(kpi.toClosePos), sub: `${fmtUnits(kpi.toCloseLines)} lines received in full`, def: 'Everything ordered has been received but the PO is still open in Unicommerce.' },
  ]
  const bookMetrics = [
    { key: 'pos', label: 'POs booked this month', tileLabel: 'POs booked', value: fmtUnits(kpi.mtd.pos), delta: kpi.mtdDelta, deltaNeutral: true, sub: `${fmtUnits(kpi.prev.pos)} same days last month`,
      point: r => r.pos, fmtPoint: fmtUnits, def: 'POs raised from the 1st of this month to today, vs the same days last month. Chart: POs booked per period.' },
    { key: 'lines', label: 'Order lines booked this month', tileLabel: 'Lines booked', value: fmtUnits(kpi.mtd.lines), delta: pctChange(kpi.mtd.lines, kpi.prev.lines), deltaNeutral: true,
      sub: `${fmtUnits(kpi.prev.lines)} same days last month`, point: r => r.lines, fmtPoint: fmtUnits, def: 'Order lines on POs booked this month.' },
    { key: 'pcs', label: 'Pieces booked this month', tileLabel: 'Pieces booked', value: fmtUnits(kpi.mtd.pcs), delta: pctChange(kpi.mtd.pcs, kpi.prev.pcs), deltaNeutral: true,
      sub: `${fmtUnits(kpi.prev.pcs)} same days last month`, point: r => r.pcs, fmtPoint: fmtUnits, def: 'Pieces on POs booked this month (lines with a known unit).' },
  ]

  const note = (
    <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <li>Unicommerce POs since Apr 25{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}.</li>
      <li>Each order counted once across warehouse / carton copies. Received = GRNs.</li>
      <li>Carton lines without a confirmed piece count show as "unit unclear" (no pieces).</li>
      <li>Internal POs excluded. Vendors missing from the vendor mapping show as Unmapped.</li>
      <li>Inhouse includes monthly production-plan POs (plan quantities).</li>
      {data.unresolved?.lines ? <li>{fmtUnits(data.unresolved.lines)} open raw-material / unmapped-SKU lines not shown.</li> : null}
    </ul>
  )

  const futureSorts = [
    { key: 'eta', label: 'Soonest', value: l => -Number(String(l.eta).replace(/-/g, '')), format: l => pcsText(l, 'pending') },
    { key: 'pending', label: 'Pending', value: l => l.pending || 0, format: l => pcsText(l, 'pending') },
    { key: 'doi', label: 'Lowest DOI', value: l => (l.doi == null || !(l.avgSale > 0) ? -1e9 : -l.doi), format: l => (l.doi == null || !(l.avgSale > 0) ? 'DOI —' : `DOI ${l.doi}d`) },
  ]
  const futureSub = l => `${dm(l.eta)} · ${l.daysToGo === 0 ? 'today' : `in ${l.daysToGo} d`} · ${l.vendor} · ${l.po}`
  const vendorSorts = [
    { key: 'pending', label: 'Pending', value: v => v.pending, format: v => fmtUnits(v.pending) },
    { key: 'overdue', label: 'Late', value: v => v.overdue, format: v => fmtUnits(v.overdue) },
    { key: 'openPos', label: 'Open POs', value: v => v.openPos, format: v => fmtUnits(v.openPos) },
  ]
  const vendorSub = v => `${v.sourceType} · ${fmtUnits(v.openPos)} POs · ${fmtUnits(v.lines)} lines${v.fill != null ? ` · fill ${fmtPct(v.fill * 100, 0)}` : ''}`
  const lineSorts = [
    { key: 'overdueDays', label: 'Most late', value: l => l.overdueDays || 0, format: l => pcsText(l, 'pending') },
    { key: 'pending', label: 'Pending', value: l => l.pending || 0, format: l => pcsText(l, 'pending') },
  ]

  return (
    <>
      <Chips label="Source" value={source} onChange={setSource} options={[{ id: 'all', label: 'All sources' }, ...sources.map(s => ({ id: s, label: s }))]} />

      <MasterTrendCard metrics={openMetrics} layout={layout} summary={<StatusSplit rows={statusRows} />} />

      {actions.length > 0 && <div className="inc-ac"><style>{'.inc-ac .ac-list{margin:0}'}</style><ActionList actions={actions} title="What to do" phone /></div>}

      <MasterTrendCard key={gran} metrics={bookMetrics} rawRows={booked} groupTrend={groupTrend} start={booked.length ? booked.reduce((a, r) => (r.d < a ? r.d : a), today) : today} end={today}
        layout={layout} fillLast granularity={gran} windowMenu={{ title: 'Show (daily / weekly / monthly)', options: GRAN_OPTIONS, value: gran, onChange: setGran }} />

      <Card title="Expected arrivals" sub="Pending pieces by expected week · red = past its expected date">
        <ArrivalBars buckets={arrivals} />
      </Card>

      <Card title="POs by warehouse">
        <Chips label="Warehouse metric" value={facMetric} onChange={setFacMetric} options={FAC_OPTIONS} />
        {facRows.map((r, i) => <Row key={r.facility} first={i === 0} title={r.facility} value={fmtUnits(r.value)} bar={(r.value / facMax) * 100} />)}
        {!facRows.length && <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>Nothing for this view.</div>}
      </Card>

      <Card title="Future POs" sub={`${fmtUnits(futureRows.length)} open lines expected from today on · soonest first`}>
        {futureTop.map((l, i) => (
          <Row key={l._key} first={i === 0} title={`${l.sku} · ${l.name}`} sub={futureSub(l)} value={pcsText(l, 'pending')}
            small={l.stock == null ? (invLoading ? 'stock …' : 'pending') : `stock ${fmtUnits(l.stock)}${l.avgSale > 0 && l.doi != null ? ` · ${l.doi}d` : ''}`} />
        ))}
        {futureRows.length > 5 && <ShowAllButton onClick={() => setFullFuture(true)}>View all {fmtUnits(futureRows.length)} lines →</ShowAllButton>}
      </Card>

      <Card title="Pendency by vendor" sub={`${fmtUnits(vendorRows.length)} vendors · tap a vendor for its open lines`}>
        {vendorTop.map((v, i) => (
          <Row key={v.vendor} first={i === 0} title={v.vendor} sub={vendorSub(v)} value={fmtUnits(v.pending)} onClick={() => setVendor(v.vendor)}
            small={v.overdue > 0 ? `${fmtUnits(v.overdue)} late` : 'none late'} smallColor={v.overdue > 0 ? M.down : undefined} />
        ))}
        {vendorRows.length > 5 && <ShowAllButton onClick={() => setFullVendors(true)}>View all {fmtUnits(vendorRows.length)} vendors →</ShowAllButton>}
      </Card>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: M.muted, padding: '0 4px' }}>
        <span>Source: Unicommerce purchase orders and GRNs{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}</span>
        <InfoTip text={note} label="About this data" width={300} />
      </div>

      <FullScreenList open={fullFuture} onClose={() => setFullFuture(false)} title="Future POs" noun="lines" items={futureRows} sorts={futureSorts} initialSort="eta"
        name={l => `${l.sku} · ${l.name}`} sub={futureSub} searchText={l => `${l.sku} ${l.name} ${l.po} ${l.vendor} ${l.facility}`} />
      <FullScreenList open={fullVendors} onClose={() => setFullVendors(false)} title="Pendency by vendor" noun="vendors" items={vendorRows} sorts={vendorSorts} initialSort="pending"
        name={v => v.vendor} sub={vendorSub} searchText={v => `${v.vendor} ${v.sourceType}`} valueColor={(v, k) => (k === 'overdue' && v.overdue > 0 ? M.down : undefined)}
        onSelect={v => { setFullVendors(false); setVendor(v.vendor) }} />
      <FullScreenList open={!!vendor} onClose={() => setVendor(null)} title={vendor || ''} noun="open lines" items={vendorLines} sorts={lineSorts} initialSort="overdueDays"
        name={l => `${l.sku} · ${l.name}`} searchText={l => `${l.sku} ${l.name} ${l.po}`}
        sub={l => `${labelOf[l.status] || l.status}${l.overdueDays ? ` · ${l.overdueDays} d late` : ''} · due ${dm(l.eta)} · ${l.po}`}
        valueColor={l => (l.status === 'stale' ? M.down : l.status === 'arriving' ? M.amber : undefined)} />
    </>
  )
}
