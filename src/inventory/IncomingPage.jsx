// Inventory → Incoming: purchase orders — what was booked, where, what is due, and who owes what.
// Data: POST /api/inward { mode: 'incoming' } (rules in api/_inward_core.js: INCOMING_SQL for open
// order lines, INCOMING_BOOKED_SQL for every PO booked, INCOMING_VENDOR_PERF_SQL for fill rate) +
// Inventory Health's own feed for current stock / DOI (invData), so those match Health exactly.
// Internal POs are excluded server-side; vendors missing from vendor_mapping show as "Unmapped".
// One vendor order appears many times in Unicommerce (per warehouse, per carton lot, -RTD); the server
// folds those into one PO / one order line, so every number here counts each order once.
import { useMemo, useState } from 'react'
import { LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { IC } from './theme.jsx'
import Seg from './Seg.jsx'
import { C, fmtBig } from '../utils.js'
import { usePhone } from './useInward.js'
import { Card, InwardTable, KpiDesk, Legend, InfoTip } from './InwardPage.jsx'
import { stockIndex, attachStock, fmtUnits, fmtDayYear, fmtPct, pctChange, addDays, dayDiff, SOURCE_COLORS, SOURCE_TYPES } from './inwardUtils.js'
import ActionList from '../actions/ActionCard.jsx'
import { usePublishActions } from '../actions/useActions.js'
import { rankActions } from '../actions/actionModel.js'
import { buildIncomingActions } from './inventoryActionRules.js'
import { GRAINS, bucketLabel, decodeBooked, bookingTrend, bookedBetween, facilityBars, arrivalsByWeek, vendorPendency, sameDaysLastMonth } from './incomingModel.js'

const M = C.m

// Status colours: fixed status tiers (not theme accents) — see theme-token rules.
const STATUS_COLOR = { due30: '#0D9E68', later: '#6B7280', arriving: '#D97706', stale: '#B91C1C', noeta: '#6B7280', full: '#2563EB' }
const OVERDUE_COLOR = '#B91C1C'

function StatusTag({ status, label }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: IC.t2 }}>
      <span style={{ width: 7, height: 7, borderRadius: 4, background: STATUS_COLOR[status] || IC.t3, flexShrink: 0 }} />{label}
    </span>
  )
}

function KpiPhone({ label, value, sub }) {
  return (
    <div style={{ background: M.card, borderRadius: M.radius.card, padding: '10px 12px', boxShadow: M.cardShadow, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: M.muted }}>{label}</span>
      <span style={{ fontSize: 18, fontWeight: 700, color: M.ink, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      {sub && <span style={{ fontSize: 11, color: M.muted, lineHeight: 1.35 }}>{sub}</span>}
    </div>
  )
}

function TipBox({ title, rows, foot }) {
  return (
    <div style={{ background: '#fff', border: `1px solid ${IC.border2}`, borderRadius: 10, padding: '8px 12px', fontSize: 12, boxShadow: '0 4px 14px rgba(0,0,0,.08)', minWidth: 190 }}>
      <div style={{ fontWeight: 700, color: IC.t1, marginBottom: 4 }}>{title}</div>
      {rows.map(r => (
        <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 6, color: IC.t2, lineHeight: 1.7 }}>
          {r.color && <span style={{ width: 10, height: 10, borderRadius: 3, background: r.color, flexShrink: 0 }} />}
          <span>{r.label}</span>
          <span style={{ marginLeft: 'auto', paddingLeft: 12, fontWeight: r.bold ? 700 : 600, color: IC.t1, fontVariantNumeric: 'tabular-nums' }}>{r.value}</span>
        </div>
      ))}
      {foot && <div style={{ borderTop: `1px solid ${IC.border}`, marginTop: 4, paddingTop: 4, fontSize: 11, color: IC.t3 }}>{foot}</div>}
    </div>
  )
}

const TREND_METRICS = [{ value: 'pos', label: 'POs' }, { value: 'lines', label: 'Order lines' }, { value: 'pcs', label: 'Pieces' }]
const FAC_METRICS = [{ value: 'booked', label: 'POs booked' }, { value: 'open', label: 'Open POs' }, { value: 'pending', label: 'Pending pcs' }]
const FAC_PERIODS = [{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '12 months' }, { value: 'all', label: 'All' }]

const qtyText = (l, key) => (l.unit === 'unclear' ? 'unit unclear' : fmtUnits(l[key]))
const hit = (q, ...vals) => vals.some(v => String(v || '').toLowerCase().includes(q))

export default function IncomingPage({ data, loading, error, invData, invLoading }) {
  const { isPhone, width } = usePhone()
  const [source, setSource] = useState('all')
  const [q, setQ] = useState('')
  const [grain, setGrain] = useState('month')
  const [trendMetric, setTrendMetric] = useState('pos')
  const [facMetric, setFacMetric] = useState('booked')
  const [facPeriod, setFacPeriod] = useState('90')
  const [vendor, setVendor] = useState(null)

  const today = data?.today
  const statuses = useMemo(() => data?.statuses || [], [data])
  const labelOf = useMemo(() => Object.fromEntries(statuses.map(s => [s.id, s.label])), [statuses])
  const allLines = useMemo(() => {
    const cols = data?.lineCols || []
    const skus = data?.skus || {}
    return (data?.lines || []).map(a => {
      const l = Object.fromEntries(cols.map((c, i) => [c, a[i]]))
      const s = skus[l.sku] || {}
      return { ...l, name: s.name || l.sku, category: s.category, subCategory: s.subCategory, _key: `${l.po}|${l.sku}` }
    })
  }, [data])
  const allBooked = useMemo(() => decodeBooked(data), [data])
  const sources = useMemo(() => {
    const have = new Set([...allBooked.map(r => r.sourceType), ...allLines.map(l => l.sourceType)])
    return [...SOURCE_TYPES, 'Unmapped'].filter(s => have.has(s))
  }, [allBooked, allLines])

  // Source filter: everything. Search: the future-PO and vendor tables only.
  const lines = useMemo(() => (source === 'all' ? allLines : allLines.filter(l => l.sourceType === source)), [allLines, source])
  const booked = useMemo(() => (source === 'all' ? allBooked : allBooked.filter(r => r.sourceType === source)), [allBooked, source])
  const needle = q.trim().toLowerCase()
  const searched = useMemo(() => (needle ? lines.filter(l => hit(needle, l.po, l.sku, l.name, l.vendor, l.facility, l.subCategory)) : lines), [lines, needle])

  // Late POs (expected date passed): this tab is the one that loads expected dates. All sources, whatever the source filter says.
  const actions = useMemo(() => rankActions(buildIncomingActions({ lines: allLines, vendorPerf: data?.vendorPerf })), [allLines, data?.vendorPerf])
  usePublishActions('inventory-incoming', actions, today ? `open POs to ${fmtDayYear(today)}` : '')

  const kpi = useMemo(() => {
    if (!today) return null
    const open = lines.filter(l => l.status !== 'full')
    const sum = ls => ls.reduce((a, l) => a + (l.pending || 0), 0)
    const pos = ls => new Set(ls.map(l => l.po)).size
    const prevRange = sameDaysLastMonth(today)
    const mtd = bookedBetween(booked, `${today.slice(0, 7)}-01`, today), prev = bookedBetween(booked, prevRange.from, prevRange.to)
    const due30 = open.filter(l => l.status === 'due30'), overdue = open.filter(l => l.status === 'arriving' || l.status === 'stale')
    const full = lines.filter(l => l.status === 'full')
    return {
      mtd, prev, mtdDelta: pctChange(mtd.pos, prev.pos),
      openPos: pos(open), openLines: open.length, pending: sum(open), unclear: open.filter(l => l.unit === 'unclear').length,
      due30: sum(due30), due30Lines: due30.length, overdue: sum(overdue), stale: sum(open.filter(l => l.status === 'stale')),
      toClosePos: pos(full), toCloseLines: full.length,
    }
  }, [lines, booked, today])

  const trend = useMemo(() => bookingTrend(booked, grain, today), [booked, grain, today])
  const trendSources = useMemo(() => sources.filter(s => trend.some(p => p.bySource[s]?.[trendMetric] > 0)), [sources, trend, trendMetric])
  const trendData = useMemo(() => trend.map(p => ({ ...p, value: p[trendMetric], ...Object.fromEntries(trendSources.map(s => [`s_${s}`, p.bySource[s]?.[trendMetric] || 0])) })), [trend, trendMetric, trendSources])
  const showSourceLines = source === 'all' && trendSources.length > 1

  const facFrom = facPeriod === 'all' || !today ? null : addDays(today, -Number(facPeriod) + 1)
  const facRows = useMemo(() => facilityBars({ booked, lines, metric: facMetric, from: facFrom }), [booked, lines, facMetric, facFrom])
  const arrivals = useMemo(() => (today ? arrivalsByWeek(lines, today) : []), [lines, today])

  const vendorRows = useMemo(() => vendorPendency(searched, data?.vendorPerf), [searched, data])
  const vendorLines = useMemo(() => (vendor ? searched.filter(l => l.vendor === vendor) : []), [searched, vendor])

  const idx = useMemo(() => stockIndex(invData), [invData])
  const futureRows = useMemo(() => {
    const fut = searched.filter(l => l.status === 'due30' || l.status === 'later')
    const stock = new Map(attachStock([...new Set(fut.map(l => l.sku))].map(sku => ({ sku })), idx).map(r => [r.sku, r]))
    return fut.map(l => {
      const s = stock.get(l.sku) || {}
      return { ...l, daysToGo: dayDiff(today, l.eta), stock: s.stock ?? null, avgSale: s.avgSale ?? null, doi: s.doi ?? null }
    })
  }, [searched, idx, today])

  const num = (key, label, extra) => ({ key, label, num: true, text: r => fmtUnits(r[key]), csv: r => r[key] ?? '', ...extra })
  const dateCol = (key, label) => ({ key, label, text: r => fmtDayYear(r[key]), csv: r => r[key] || '' })
  const days = v => (v ? `${v} d` : '—')

  const vendorCols = [
    { key: 'vendor', label: 'Vendor', maxWidth: 240 },
    { key: 'sourceType', label: 'Type' },
    num('openPos', 'Open POs'),
    num('lines', 'Open lines'),
    num('pending', 'Pending pcs'),
    num('due30', 'Due ≤30d'),
    num('later', 'Due later'),
    num('arriving', 'Overdue, arriving'),
    num('stale', 'Overdue, stale'),
    num('maxOverdue', 'Most days overdue', { text: r => days(r.maxOverdue) }),
    dateCol('nextEta', 'Next expected'),
    dateCol('lastGrn', 'Last GRN'),
    num('unclear', 'Unit-unclear lines'),
    num('closePos', 'POs to close'),
    num('fill', 'Fill rate 12m', { text: r => (r.fill == null ? '—' : fmtPct(r.fill * 100, 0)), csv: r => (r.fill == null ? '' : r.fill.toFixed(3)) }),
  ]
  const lineCols = [
    { key: 'po', label: 'PO' },
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Product', maxWidth: 220 },
    { key: 'facility', label: 'Warehouse' },
    dateCol('raised', 'Raised'),
    dateCol('eta', 'Expected'),
    { key: 'status', label: 'Status', text: r => labelOf[r.status] || r.status, render: r => <StatusTag status={r.status} label={labelOf[r.status] || r.status} /> },
    num('ordered', 'Ordered', { text: r => qtyText(r, 'ordered') }),
    num('received', 'Received'),
    num('pending', 'Pending', { text: r => qtyText(r, 'pending') }),
    num('overdueDays', 'Days overdue', { text: r => days(r.overdueDays) }),
    dateCol('lastGrn', 'Last GRN'),
  ]
  const futureCols = [
    dateCol('eta', 'Expected date'),
    num('daysToGo', 'Days to go', { text: r => (r.daysToGo === 0 ? 'today' : `${r.daysToGo} d`) }),
    { key: 'po', label: 'PO' },
    { key: 'vendor', label: 'Vendor', maxWidth: 200 },
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Product', maxWidth: 220 },
    { key: 'facility', label: 'Warehouse' },
    dateCol('raised', 'Raised'),
    num('ordered', 'Ordered', { text: r => qtyText(r, 'ordered') }),
    num('received', 'Received'),
    num('pending', 'Pending', { text: r => qtyText(r, 'pending') }),
    num('stock', 'Current stock', { text: r => (r.stock == null ? (invLoading ? '…' : '—') : fmtUnits(r.stock)) }),
    num('doi', 'DOI', { text: r => (r.doi == null || !(r.avgSale > 0) ? '—' : `${r.doi} d`), sort: r => (r.avgSale > 0 && r.doi != null ? r.doi : null) }),
  ]

  const gap = isPhone ? 12 : 16
  const kpiCols = isPhone ? 2 : width >= 1280 ? 6 : 3
  const grainInfo = GRAINS.find(g => g.value === grain)
  const metricLabel = TREND_METRICS.find(m => m.value === trendMetric).label
  const sourceLabel = source === 'all' ? 'all sources' : source
  const axis = { tick: { fontSize: 12, fill: IC.t3 }, axisLine: false, tickLine: false }
  const note = data && (
    <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <li>Unicommerce POs since Apr 25{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}.</li>
      <li>Each order counted once across warehouse / carton copies. Received = GRNs.</li>
      <li>Carton lines without a confirmed piece count show as "unit unclear" (no pieces).</li>
      <li>Internal POs excluded. Vendors missing from the vendor mapping show as Unmapped.</li>
      <li>Inhouse includes monthly production-plan POs (plan quantities).</li>
      {data.unresolved?.lines ? <li>{fmtUnits(data.unresolved.lines)} open raw-material / unmapped-SKU lines not shown.</li> : null}
    </ul>
  )
  const skel = h => <div aria-busy="true" style={{ height: h, borderRadius: isPhone ? M.radius.card : 16, background: isPhone ? '#ebe8e1' : IC.surface, opacity: 0.7 }} />
  const Kpi = isPhone ? KpiPhone : KpiDesk

  return (
    <div style={{ background: isPhone ? M.bg : IC.page, flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
      padding: isPhone ? '12px 16px 96px' : width >= 1280 ? '14px 24px 40px' : '14px 20px 40px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: isPhone ? gap : 18 }}>
      {error && !data && <div role="alert" style={{ padding: '12px 14px', borderRadius: 12, background: C.red.bg, border: `1px solid ${C.red.bd}`, color: C.red.tx, fontSize: 12.5 }}>⚠ {error}</div>}
      {data && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: isPhone ? 0 : 6 }}>
          {/* Notes behind an ⓘ at the row's right end (phone: beside the source picker). */}
          <div style={{ order: isPhone ? 1 : 3, marginLeft: isPhone ? 0 : 'auto' }}>
            <InfoTip text={note} label="About this data" width={340} />
          </div>
          {isPhone ? (
            <select value={source} onChange={e => setSource(e.target.value)} aria-label="Source"
              style={{ order: 0, flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, padding: '0 10px', borderRadius: 9, border: `1px solid ${M.line}`, background: '#fff', color: M.ink, fontFamily: 'var(--font)' }}>
              <option value="all">All sources</option>
              {sources.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          ) : (
            <Seg label="Source" value={source} onChange={setSource} options={[{ value: 'all', label: 'All sources' }, ...sources.map(s => ({ value: s, label: s }))]} />
          )}
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search PO, SKU, product, vendor, warehouse" aria-label="Search incoming"
            title="Filters the Future POs and vendor tables"
            style={{ order: 2, width: isPhone ? '100%' : 300, boxSizing: 'border-box', minHeight: isPhone ? 44 : 32, fontSize: isPhone ? 16 : 12.5, padding: '0 12px', borderRadius: 9,
              border: `1px solid ${q ? IC.accBorder : (isPhone ? M.line : IC.border2)}`, background: isPhone ? '#fff' : IC.surface, color: IC.t1, fontFamily: 'var(--font)', outline: 'none' }} />
        </div>
      )}

      {!data && loading ? skel(isPhone ? 260 : 96) : kpi && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${kpiCols}, minmax(0, 1fr))`, gap: 10 }}>
          <Kpi label="POs booked this month" value={fmtUnits(kpi.mtd.pos)} delta={kpi.mtdDelta}
            sub={`${fmtUnits(kpi.prev.pos)} same days last month`} title="POs raised from the 1st of this month to today, vs the same days last month" />
          <Kpi label="Open POs" value={fmtUnits(kpi.openPos)} neutral sub={`${fmtUnits(kpi.openLines)} order lines`} />
          <Kpi label="Pending pieces" value={fmtUnits(kpi.pending)} neutral sub={kpi.unclear ? `+ ${fmtUnits(kpi.unclear)} lines unit unclear` : 'all open lines'} />
          <Kpi label="Due in 30 days" value={fmtUnits(kpi.due30)} neutral sub={`${fmtUnits(kpi.due30Lines)} lines`} />
          <Kpi label="Overdue pieces" value={fmtUnits(kpi.overdue)} neutral sub={`${fmtUnits(kpi.stale)} with no GRN in 30 days`} />
          <Kpi label="POs to close" value={fmtUnits(kpi.toClosePos)} neutral sub={`${fmtUnits(kpi.toCloseLines)} lines received in full`}
            title="Everything ordered has been received but the PO is still open in Unicommerce" />
        </div>
      )}

      {actions.length > 0 && <div className="inc-ac"><style>{'.inc-ac .ac-list{margin:0}'}</style><ActionList actions={actions} title="What to do" phone={isPhone || undefined} /></div>}

      {data && (
        <Card isPhone={isPhone} inlineHeader title="PO booking trend" sub={`${metricLabel} booked per ${grainInfo.label.toLowerCase()}, ${grainInfo.span} · ${sourceLabel}`}
          action={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Seg isPhone={isPhone} label="Metric" value={trendMetric} onChange={setTrendMetric} options={TREND_METRICS} />
              <Seg isPhone={isPhone} label="Grain" value={grain} onChange={setGrain} options={GRAINS} />
            </div>
          }>
          <div style={{ height: isPhone ? 220 : 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={IC.border} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" {...axis} axisLine={{ stroke: IC.border }} tickFormatter={d => bucketLabel(d, grain)} minTickGap={24} />
                <YAxis {...axis} tickFormatter={fmtBig} width={46} allowDecimals={false} />
                <Tooltip cursor={{ stroke: IC.border2, strokeDasharray: '3 3' }} content={({ active, payload }) => {
                  const p = active && payload?.[0]?.payload
                  if (!p) return null
                  return <TipBox title={bucketLabel(p.date, grain)}
                    rows={[{ label: `Total ${metricLabel.toLowerCase()}`, value: fmtUnits(p.value), bold: true },
                      ...(showSourceLines ? trendSources.map(s => ({ label: s, color: SOURCE_COLORS[s], value: fmtUnits(p[`s_${s}`]) })) : [])]}
                    foot={`${fmtUnits(p.pos)} POs · ${fmtUnits(p.lines)} lines${p.unclear ? ` · ${fmtUnits(p.unclear)} lines unit unclear` : ''}`} />
                }} />
                <Line dataKey="value" stroke={IC.t1} strokeWidth={2.25} dot={grain === 'year' ? { r: 3, fill: IC.t1 } : false} activeDot={{ r: 4, fill: IC.t1, stroke: '#fff', strokeWidth: 1.5 }} isAnimationActive={false} />
                {showSourceLines && trendSources.map(s => (
                  <Line key={s} dataKey={`s_${s}`} stroke={SOURCE_COLORS[s]} strokeWidth={1.5} dot={false} activeDot={{ r: 3, fill: SOURCE_COLORS[s], stroke: '#fff' }} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Legend isPhone={isPhone} items={[{ label: 'Total', color: IC.t1, line: true }, ...(showSourceLines ? trendSources.map(s => ({ label: s, color: SOURCE_COLORS[s], line: true })) : [])]} />
        </Card>
      )}

      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: isPhone || width < 1100 ? '1fr' : 'minmax(0,1fr) minmax(0,1fr)', gap }}>
          <Card isPhone={isPhone} title="POs by warehouse"
            sub={facMetric === 'booked' ? `POs booked, ${facPeriod === 'all' ? 'since Apr 25' : `last ${FAC_PERIODS.find(p => p.value === facPeriod).label}`}, at the warehouse of the first copy`
              : facMetric === 'open' ? 'Open POs (not yet fully received) by warehouse' : 'Pending pieces on open POs by warehouse'}
            action={
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Seg isPhone={isPhone} label="Warehouse metric" value={facMetric} onChange={setFacMetric} options={FAC_METRICS} />
                {facMetric === 'booked' && <Seg isPhone={isPhone} label="Period" value={facPeriod} onChange={setFacPeriod} options={FAC_PERIODS} />}
              </div>
            }>
            <div style={{ height: Math.max(160, facRows.length * 28 + 20) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={facRows} layout="vertical" margin={{ top: 0, right: 44, left: 0, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="facility" {...axis} width={isPhone ? 120 : 170} interval={0}
                    tickFormatter={f => (f.length > 22 ? `${f.slice(0, 21)}…` : f)} />
                  <Tooltip cursor={{ fill: IC.page }} content={({ active, payload }) => {
                    const r = active && payload?.[0]?.payload
                    return r ? <TipBox title={r.facility} rows={[{ label: FAC_METRICS.find(m => m.value === facMetric).label, value: fmtUnits(r.value), bold: true }]} /> : null
                  }} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: 'right', fontSize: 11, fill: IC.t2, formatter: fmtBig }}>
                    {facRows.map(r => <Cell key={r.facility} fill={r.other ? IC.t3 : IC.accBorder} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card isPhone={isPhone} title="Expected arrivals" sub="Pending pieces by expected week (open POs with a known unit). Overdue = past its expected date.">
            <div style={{ height: isPhone ? 220 : 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={arrivals} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={IC.border} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" {...axis} axisLine={{ stroke: IC.border }} interval={isPhone ? 'preserveStartEnd' : 0} tick={{ fontSize: 11, fill: IC.t3 }} />
                  <YAxis {...axis} tickFormatter={fmtBig} width={46} />
                  <Tooltip cursor={{ fill: IC.page }} content={({ active, payload }) => {
                    const b = active && payload?.[0]?.payload
                    if (!b) return null
                    const title = b.overdue ? 'Overdue (expected date passed)' : b.key === 'later' ? 'After the next 12 weeks' : `Week of ${fmtDayYear(b.key)}`
                    return <TipBox title={title} rows={[{ label: 'Pending pieces', value: fmtUnits(b.pcs), bold: true }, { label: 'Order lines', value: fmtUnits(b.lines) }]} />
                  }} />
                  <Bar dataKey="pcs" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {arrivals.map(b => <Cell key={b.key} fill={b.overdue ? OVERDUE_COLOR : b.key === 'later' ? IC.t3 : IC.accBorder} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {data && (
        <Card isPhone={isPhone} inlineHeader title="Future POs" sub={`Open order lines expected from today on, soonest first · ${sourceLabel}. Stock and DOI from Inventory Health.`}>
          <InwardTable columns={futureCols} rows={futureRows} isPhone={isPhone} filename="incoming_future_pos" title="Future POs"
            defaultSort={{ key: 'eta', dir: 'asc' }} phoneKeys={['eta', 'sku', 'pending', 'doi']} fixedHeight={440} />
        </Card>
      )}

      {data && (
        <Card isPhone={isPhone} inlineHeader title="Pendency by vendor"
          sub={`Open POs per vendor · ${sourceLabel}. Click a vendor for its open lines. Fill rate = pieces received ÷ ordered on POs closed in the last 12 months.`}>
          <InwardTable columns={vendorCols} rows={vendorRows} isPhone={isPhone} filename="incoming_vendor_pendency" title="Pendency by vendor"
            defaultSort={{ key: 'pending', dir: 'desc' }} phoneKeys={['vendor', 'pending', 'overdue', 'due30']} fixedHeight={440}
            onRowClick={r => setVendor(v => (v === r.vendor ? null : r.vendor))}
            rowStyle={r => (r.vendor === vendor ? { background: isPhone ? '#e9f3ed' : IC.accDim } : {})} />
        </Card>
      )}

      {data && vendor && (
        <Card isPhone={isPhone} inlineHeader title={`Open lines — ${vendor}`} sub={`${fmtUnits(vendorLines.length)} lines, most overdue first`}
          action={<button type="button" onClick={() => setVendor(null)} style={{ minHeight: isPhone ? 44 : 30, padding: '0 12px', borderRadius: 8, border: `1px solid ${IC.border2}`, background: 'transparent', color: IC.t2, fontFamily: 'var(--font)', cursor: 'pointer', fontSize: 12 }}>Close</button>}>
          <InwardTable columns={lineCols} rows={vendorLines} isPhone={isPhone} filename="incoming_vendor_lines" title={`Open lines — ${vendor}`}
            defaultSort={{ key: 'overdueDays', dir: 'desc' }} phoneKeys={['po', 'sku', 'status', 'pending']} />
        </Card>
      )}
    </div>
  )
}
