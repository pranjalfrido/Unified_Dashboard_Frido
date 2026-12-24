import { useMemo, useState } from 'react'
import { SkeletonStack, CardError } from '../../../shell/Skeleton.jsx'
import { fmtUnits, fmtDay, fmtDayYear, fmtPct, addDays } from '../../inwardUtils.js'
import { Card, Seg, Tile, Info, ExportMenu, SplitBox, XChart, HBars, Legend, StatusDot, G } from '../shared/ivKit.jsx'
import { fmtUnitsShort } from '../shared/ivFormat.js'
import IwTable from '../inward/IwTable.jsx'
import { NDelta } from '../inward/IwBits.jsx'
import { downloadCsv } from '../inward/iwDownload.js'
import { IW_CSS } from '../inward/iwCss.js'
import { TabControls } from '../frame/InventoryFrameV2.jsx'
import { useIncomingView } from '../../useIncomingView.js'
import { GRAINS, bucketLabel, bookingTrend, facilityBars } from '../../incomingModel.js'
import ActionList from '../../../actions/ActionCard.jsx'
import { usePublishActions } from '../../../actions/useActions.js'
import { rankActions } from '../../../actions/actionModel.js'
import { buildIncomingActions } from '../../inventoryActionRules.js'

// Inventory → Incoming, new desktop layout (≥ 1024 px). Same data and numbers as IncomingPage (both read useIncomingView);
// drawn with the Inventory desktop kit, so it matches Health / Sales & allocation / Inward: green chart palette, framed tables, Export menu.

// Status tiers: overdue reads as bad / watch, everything else stays in the greens and greys.
const STATUS_COLOR = { due30: G.g2, later: G.g4, arriving: G.watch, stale: G.bad, noeta: '#8a948f', full: G.g3 }
// Sources in a stacked bar: the green ramp, darkest first (Import and Inhouse need different shades here).
const SOURCE_SHADE = { Domestic: G.g, Import: G.g3, Inhouse: G.g4, Unmapped: G.g5 }

const TREND_METRICS = [['pos', 'POs'], ['lines', 'Order lines'], ['pcs', 'Pieces']]
const FAC_METRICS = [['booked', 'POs booked'], ['open', 'Open POs'], ['pending', 'Pending pcs']]
const FAC_PERIODS = [['30', '30 days'], ['90', '90 days'], ['365', '12 months'], ['all', 'All']]

const INC_CSS = `
.iv-in-t tr.sel td{background:#eaf2ed}
.iv-inc-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.iv-inc-x{all:unset;cursor:pointer;color:var(--mu);font-size:12px;padding:0 4px}
`

const u = v => (v == null || Number.isNaN(v) ? '' : fmtUnits(v))
const days = v => (v ? `${v} d` : '—')
const qty = (r, key) => (r.unit === 'unclear' ? <span className="iv-mu2" title="Carton line without a confirmed piece count">unit unclear</span> : u(r[key]))
const qtyCsv = (r, key) => (r.unit === 'unclear' ? 'unit unclear' : r[key] ?? '')

export default function IncomingDesktopV2({ data, loading, error, invData, invLoading, v2 }) {
  const [source, setSource] = useState('all')
  const [q, setQ] = useState('')
  const [grain, setGrain] = useState('month')
  const [trendMetric, setTrendMetric] = useState('pos')
  const [facMetric, setFacMetric] = useState('booked')
  const [facPeriod, setFacPeriod] = useState('90')
  const [vendor, setVendor] = useState(null)

  const { today, labelOf, allLines, sources, lines, booked, kpi, arrivals, vendorRows, vendorLines, futureRows } = useIncomingView({ data, invData, source, q, vendor })

  const acts = useMemo(() => rankActions(buildIncomingActions({ lines: allLines, vendorPerf: data?.vendorPerf })), [allLines, data?.vendorPerf])
  usePublishActions('inventory-incoming', acts, today ? `open POs to ${fmtDayYear(today)}` : '')

  // Booking trend: stacked by source when every source is shown, else one bar. The current bucket is still filling, so it is faded.
  const trend = useMemo(() => bookingTrend(booked, grain, today), [booked, grain, today])
  const trendSources = useMemo(() => sources.filter(s => trend.some(p => p.bySource[s]?.[trendMetric] > 0)), [sources, trend, trendMetric])
  const stacked = source === 'all' && trendSources.length > 1
  const trendData = useMemo(() => trend.map((p, i, a) => ({
    label: bucketLabel(p.date, grain), value: p[trendMetric], partial: i === a.length - 1,
    ...Object.fromEntries(trendSources.map(s => [s, p.bySource[s]?.[trendMetric] || 0])),
  })), [trend, grain, trendMetric, trendSources])
  const trendBars = stacked ? trendSources.map(s => ({ key: s, name: s, color: SOURCE_SHADE[s] || G.g3 })) : [{ key: 'value', name: TREND_METRICS.find(m => m[0] === trendMetric)[1] }]

  const facFrom = facPeriod === 'all' || !today ? null : addDays(today, -Number(facPeriod) + 1)
  const facRows = useMemo(() => facilityBars({ booked, lines, metric: facMetric, from: facFrom }), [booked, lines, facMetric, facFrom])

  const arrivalLabels = useMemo(() => arrivals.map(b => ({ ...b, label: b.overdue ? 'Late' : b.key === 'later' ? '12 wk+' : `${Number(b.key.slice(8, 10))}/${Number(b.key.slice(5, 7))}`, week: b.key })), [arrivals])
  const grainInfo = GRAINS.find(g => g.value === grain)
  const metricLabel = TREND_METRICS.find(m => m[0] === trendMetric)[1]
  const sourceLabel = source === 'all' ? 'all sources' : source

  // ── Tables ──
  const statusCell = r => <StatusDot color={STATUS_COLOR[r.status] || '#8a948f'} label={labelOf[r.status] || r.status} />
  const futureCols = [
    { key: 'eta', label: 'Expected', num: true, w: 8, render: r => fmtDay(r.eta), sort: r => r.eta },
    { key: 'daysToGo', label: 'In', title: 'Days to go', num: true, w: 5, render: r => (r.daysToGo === 0 ? 'today' : `${r.daysToGo} d`) },
    { key: 'po', label: 'PO', w: 12, render: r => <b>{r.po}</b>, text: r => r.po },
    { key: 'vendor', label: 'Vendor', w: 10, text: r => r.vendor },
    { key: 'sku', label: 'SKU', w: 10, render: r => <b className="iv-in-sku">{r.sku}</b>, text: r => r.sku },
    { key: 'name', label: 'Product', w: 11, render: r => <span className="iv-mu2">{r.name}</span>, text: r => r.name },
    { key: 'facility', label: 'Warehouse', w: 9, text: r => r.facility },
    { key: 'raised', label: 'Raised', num: true, w: 6, render: r => fmtDay(r.raised), sort: r => r.raised },
    { key: 'ordered', label: 'Ordered', num: true, w: 6, render: r => qty(r, 'ordered') },
    { key: 'received', label: 'Received', num: true, w: 6, text: r => u(r.received) },
    { key: 'pending', label: 'Pending', num: true, w: 6, render: r => (r.unit === 'unclear' ? qty(r, 'pending') : <b>{u(r.pending)}</b>) },
    { key: 'stock', label: 'Stock now', num: true, w: 6, render: r => (r.stock == null ? (invLoading ? '…' : '—') : fmtUnits(r.stock)), title: 'Current stock, Inventory Health 7-day feed' },
    { key: 'doi', label: 'DOI', num: true, w: 5, render: r => (r.doi == null || !(r.avgSale > 0) ? '—' : `${r.doi}d`), sort: r => (r.avgSale > 0 && r.doi != null ? r.doi : null), title: 'Days of inventory' },
  ]
  const vendorCols = [
    { key: 'vendor', label: 'Vendor', w: 13, render: r => <b title={r.vendor}>{r.vendor}</b>, text: r => r.vendor },
    { key: 'sourceType', label: 'Type', w: 7, render: r => (r.sourceType === 'Unmapped' ? <span className="iv-ac bad">Unmapped</span> : r.sourceType), text: r => r.sourceType },
    { key: 'openPos', label: 'POs', title: 'Open POs', num: true, w: 5, text: r => u(r.openPos) },
    { key: 'lines', label: 'Lines', title: 'Open order lines', num: true, w: 6, text: r => u(r.lines) },
    { key: 'pending', label: 'Pending', title: 'Pending pieces', num: true, w: 8, render: r => <b>{u(r.pending)}</b>, text: r => u(r.pending) },
    { key: 'due30', label: 'Due ≤30d', num: true, w: 7, text: r => u(r.due30) },
    { key: 'later', label: 'Later', title: 'Due later (after 30 days)', num: true, w: 7, text: r => u(r.later) },
    { key: 'arriving', label: 'Late, arriving', num: true, w: 7, text: r => u(r.arriving), title: 'Overdue, but a GRN came in the last 30 days' },
    { key: 'stale', label: 'Late, stale', num: true, w: 7, cls: r => (r.stale > 0 ? 'red' : ''), text: r => u(r.stale), title: 'Overdue, no GRN in 30 days' },
    { key: 'maxOverdue', label: 'Max late', num: true, w: 5, text: r => days(r.maxOverdue), title: 'Most days overdue' },
    { key: 'nextEta', label: 'Next due', title: 'Next expected date', num: true, w: 6, render: r => (r.nextEta ? fmtDay(r.nextEta) : '—'), sort: r => r.nextEta },
    { key: 'lastGrn', label: 'Last GRN', num: true, w: 6, render: r => (r.lastGrn ? fmtDay(r.lastGrn) : '—'), sort: r => r.lastGrn },
    { key: 'unclear', label: 'Unclear', num: true, w: 5, text: r => u(r.unclear), title: 'Open lines with no confirmed piece count' },
    { key: 'closePos', label: 'To close', num: true, w: 5, text: r => u(r.closePos), title: 'POs received in full but still open' },
    { key: 'fill', label: 'Fill 12m', num: true, w: 6, text: r => (r.fill == null ? '—' : fmtPct(r.fill * 100, 0)), title: 'Pieces received ÷ ordered on POs closed in the last 12 months' },
  ]
  const lineCols = [
    { key: 'po', label: 'PO', w: 13, render: r => <b>{r.po}</b>, text: r => r.po },
    { key: 'sku', label: 'SKU', w: 11, render: r => <b className="iv-in-sku">{r.sku}</b>, text: r => r.sku },
    { key: 'name', label: 'Product', w: 14, render: r => <span className="iv-mu2">{r.name}</span>, text: r => r.name },
    { key: 'facility', label: 'Warehouse', w: 8, text: r => r.facility },
    { key: 'raised', label: 'Raised', num: true, w: 6, render: r => fmtDay(r.raised), sort: r => r.raised },
    { key: 'eta', label: 'Expected', num: true, w: 6, render: r => (r.eta ? fmtDay(r.eta) : '—'), sort: r => r.eta },
    { key: 'status', label: 'Status', w: 13, render: statusCell, text: r => labelOf[r.status] || r.status },
    { key: 'ordered', label: 'Ordered', num: true, w: 6, render: r => qty(r, 'ordered') },
    { key: 'received', label: 'Received', num: true, w: 6, text: r => u(r.received) },
    { key: 'pending', label: 'Pending', num: true, w: 6, render: r => qty(r, 'pending') },
    { key: 'overdueDays', label: 'Days overdue', num: true, w: 6, text: r => days(r.overdueDays) },
    { key: 'lastGrn', label: 'Last GRN', num: true, w: 5, render: r => (r.lastGrn ? fmtDay(r.lastGrn) : '—'), sort: r => r.lastGrn },
  ]
  const sumOf = (fr, k) => fr.reduce((a, r) => a + (r[k] || 0), 0)
  const vendorTotal = fr => ({ vendor: `Total · ${fr.length}`, ...Object.fromEntries(['lines', 'pending', 'due30', 'later', 'arriving', 'stale', 'unclear'].map(k => [k, sumOf(fr, k)])) })

  // ── Exports (same columns as the old table CSVs) ──
  const csvDate = k => ({ label: k[1], csv: r => r[k[0]] || '' })
  const futureCsv = [csvDate(['eta', 'Expected date']), { label: 'Days to go', key: 'daysToGo' }, { label: 'PO', key: 'po' }, { label: 'Vendor', key: 'vendor' }, { label: 'SKU', key: 'sku' }, { label: 'Product', key: 'name' }, { label: 'Warehouse', key: 'facility' }, csvDate(['raised', 'Raised']), { label: 'Ordered', csv: r => qtyCsv(r, 'ordered') }, { label: 'Received', key: 'received' }, { label: 'Pending', csv: r => qtyCsv(r, 'pending') }, { label: 'Current stock', key: 'stock' }, { label: 'DOI', csv: r => (r.doi == null || !(r.avgSale > 0) ? '' : r.doi) }]
  const vendorCsv = [{ label: 'Vendor', key: 'vendor' }, { label: 'Type', key: 'sourceType' }, ...[['openPos', 'Open POs'], ['lines', 'Open lines'], ['pending', 'Pending pcs'], ['due30', 'Due ≤30d'], ['later', 'Due later'], ['arriving', 'Overdue, arriving'], ['stale', 'Overdue, stale'], ['maxOverdue', 'Most days overdue']].map(([key, label]) => ({ label, key })), csvDate(['nextEta', 'Next expected']), csvDate(['lastGrn', 'Last GRN']), { label: 'Unit-unclear lines', key: 'unclear' }, { label: 'POs to close', key: 'closePos' }, { label: 'Fill rate 12m', csv: r => (r.fill == null ? '' : r.fill.toFixed(3)) }]
  const linesCsv = [{ label: 'PO', key: 'po' }, { label: 'SKU', key: 'sku' }, { label: 'Product', key: 'name' }, { label: 'Warehouse', key: 'facility' }, csvDate(['raised', 'Raised']), csvDate(['eta', 'Expected']), { label: 'Status', csv: r => labelOf[r.status] || r.status }, { label: 'Ordered', csv: r => qtyCsv(r, 'ordered') }, { label: 'Received', key: 'received' }, { label: 'Pending', csv: r => qtyCsv(r, 'pending') }, { label: 'Days overdue', key: 'overdueDays' }, csvDate(['lastGrn', 'Last GRN'])]
  const exFuture = () => downloadCsv(`incoming_future_pos_${today}.csv`, futureCsv, futureRows)
  const exVendors = () => downloadCsv(`incoming_vendor_pendency_${today}.csv`, vendorCsv, vendorRows)
  const exLines = () => downloadCsv(`incoming_vendor_lines_${today}.csv`, linesCsv, vendorLines)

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

  const controls = (
    <div className="iv-in-act-slot">
      {data && <Seg label="Source" value={source} onChange={setSource} options={[['all', 'All sources'], ...sources.map(s => [s, s])]} />}
      {data && <input className="iv-in-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search PO, SKU, product, vendor…" aria-label="Search incoming" title="Filters the Future POs and vendor tables" />}
      {data && <ExportMenu title="Export · Incoming" items={[{ label: 'Future POs (CSV)', onClick: exFuture }, { label: 'Pendency by vendor (CSV)', onClick: exVendors }]} />}
      {note && <Info text={note} label="About this data" />}
    </div>
  )

  const pendingRows = kpi ? [
    { label: labelOf.due30 || 'Due in 30 days', value: kpi.due30, color: STATUS_COLOR.due30 },
    { label: labelOf.later || 'Due later', value: kpi.later, color: STATUS_COLOR.later },
    { label: labelOf.arriving || 'Overdue, still arriving', value: kpi.arriving, color: STATUS_COLOR.arriving },
    { label: labelOf.stale || 'Overdue, no GRN 30d+', value: kpi.stale, color: STATUS_COLOR.stale },
    ...(kpi.noeta ? [{ label: labelOf.noeta || 'No expected date', value: kpi.noeta, color: STATUS_COLOR.noeta }] : []),
  ].map(r => ({ ...r, text: fmtUnits(r.value) })) : []

  return (
    <>
      <style>{IW_CSS}{INC_CSS}</style>
      <TabControls active={v2?.active !== false}>{controls}</TabControls>
      <div className="iv-wrap">
        {error && !data && <CardError retry={v2?.refresh} detail={error} />}
        {error && data && <div role="alert" className="iv-note" style={{ color: 'var(--bad)' }}>⚠ Couldn't refresh: {error} (showing the last result)</div>}
        {!data && !error && <SkeletonStack layout="inventory" label="Loading open POs" />}
        {data && kpi && (
          <div className={loading ? 'iv-fade' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 16, transition: 'opacity .2s' }}>
            <section className="iv-card iv-headcard iv-compact" aria-label="Incoming headline">
              <div className="iv-hero">
                <div>
                  <span className="iv-hl">Pending pieces <Info text="Pieces ordered but not yet received, on open PO lines with a known unit. Lines received in full are left out." label="About Pending pieces" /></span>
                  <div className="iv-big">{fmtUnits(kpi.pending)}</div>
                  <div className="iv-ctx">
                    {fmtUnits(kpi.openPos)} open POs · {fmtUnits(kpi.openLines)} order lines · {sourceLabel}
                    {kpi.unclear ? ` · + ${fmtUnits(kpi.unclear)} lines unit unclear` : ''}{loading ? ' · updating…' : ''}
                  </div>
                </div>
                <SplitBox title="Pending by status" total={fmtUnitsShort(kpi.pending)} rows={pendingRows} />
              </div>
              <div className="iv-krow" style={{ '--n': 5, marginTop: 16 }}>
                <Tile label="POs booked this month" value={fmtUnits(kpi.mtd.pos)} delta={<NDelta pct={kpi.mtdDelta} neutral />} sub={`${fmtUnits(kpi.prev.pos)} same days last month`}
                  info="POs raised from the 1st of this month to today, vs the same days last month." />
                <Tile label="Open POs" value={fmtUnits(kpi.openPos)} sub={`${fmtUnits(kpi.openLines)} order lines`} info="POs with at least one line not yet received in full." />
                <Tile label="Due in 30 days" value={fmtUnits(kpi.due30)} sub={`pieces · ${fmtUnits(kpi.due30Lines)} lines`} info="Pending pieces whose expected date is in the next 30 days." />
                <Tile label="Overdue pieces" value={fmtUnits(kpi.overdue)} sub={`${fmtUnits(kpi.stale)} with no GRN in 30 days`} info="Pending pieces past their expected date." />
                <Tile label="POs to close" value={fmtUnits(kpi.toClosePos)} sub={`${fmtUnits(kpi.toCloseLines)} lines received in full`} info="Everything ordered has been received but the PO is still open in Unicommerce." />
              </div>
              <div className="iv-chartbar">
                <span>Charting <b>{metricLabel} booked</b> per {grainInfo.label.toLowerCase()}, {grainInfo.span} · {sourceLabel}{stacked ? ', by source' : ''} · the latest {grainInfo.label.toLowerCase()} is still filling</span>
                <div className="iv-inc-ctl">
                  <Seg label="Metric" value={trendMetric} onChange={setTrendMetric} options={TREND_METRICS} />
                  <Seg label="Grain" value={grain} onChange={setGrain} options={GRAINS.map(g => [g.value, g.label])} />
                </div>
              </div>
              {stacked && <Legend items={trendBars.map(b => ({ name: b.name, color: b.color }))} />}
              <XChart data={trendData} bars={trendBars} stacked={stacked} height={240} leftFmt={fmtUnitsShort} tipFmt={(v, name) => [fmtUnits(v), name]} dots={false} />
            </section>

            <ActionList actions={acts} title="What to do" />

            <div className="iv-g2">
              <Card title="POs by warehouse"
                sub={facMetric === 'booked' ? `booked, ${facPeriod === 'all' ? 'since Apr 25' : `last ${FAC_PERIODS.find(p => p[0] === facPeriod)[1]}`}` : facMetric === 'open' ? 'open POs' : 'pending pieces on open POs'}
                info={facMetric === 'booked' ? 'A PO booked into several warehouses counts at the warehouse of its first copy.' : undefined}
                ctl={<><Seg label="Warehouse metric" value={facMetric} onChange={setFacMetric} options={FAC_METRICS} />{facMetric === 'booked' && <Seg label="Period" value={facPeriod} onChange={setFacPeriod} options={FAC_PERIODS} />}</>}>
                {facRows.length
                  ? <HBars lw={170} fmtVal={fmtUnits} rows={facRows.map(r => ({ key: r.facility, label: r.facility, value: r.value, color: r.other ? G.g4 : G.g }))} />
                  : <div className="iv-note">Nothing for this view.</div>}
              </Card>
              <Card title="Expected arrivals" sub="pending pieces by expected week (week starting)" info="Open PO lines with a known unit. Late = past its expected date; 12 wk+ = after the next 12 weeks.">
                <Legend items={[{ name: 'Due by week', color: G.g2 }, { name: 'Late (past expected date)', color: G.bad }, { name: 'After 12 weeks', color: G.g4 }]} />
                <XChart data={arrivalLabels} xKey="label" height={330} leftFmt={fmtUnitsShort} tipFmt={(v, name) => [fmtUnits(v), name]}
                  bars={[{ key: 'pcs', name: 'Pending pieces', color: G.g2, colors: arrivalLabels.map(b => (b.overdue ? G.bad : b.key === 'later' ? G.g4 : G.g2)) }]} />
              </Card>
            </div>

            <Card title="Future POs" sub={`${fmtUnits(futureRows.length)} open lines expected from today on · ${sourceLabel}`}
              info="Stock and DOI come from Inventory Health's 7-day feed."
              ctl={<ExportMenu title="Export" items={[{ label: 'Future POs (CSV)', onClick: exFuture }]} />}>
              <IwTable label="Future POs" columns={futureCols} rows={futureRows} defaultSort={{ key: 'eta', dir: 'asc' }} />
            </Card>

            <Card title="Pendency by vendor" sub={`${fmtUnits(vendorRows.length)} vendors · ${sourceLabel} · click a vendor for its open lines`}
              info="Fill rate = pieces received ÷ ordered on POs closed in the last 12 months."
              ctl={<ExportMenu title="Export" items={[{ label: 'Pendency by vendor (CSV)', onClick: exVendors }]} />}>
              <IwTable label="Pendency by vendor" columns={vendorCols} rows={vendorRows} total={vendorTotal} defaultSort={{ key: 'pending', dir: 'desc' }}
                onRowClick={r => setVendor(v => (v === r.vendor ? null : r.vendor))} rowClass={r => (r.vendor === vendor ? 'sel' : '')} />
            </Card>

            {vendor && (
              <Card title={`Open lines · ${vendor}`} sub={`${fmtUnits(vendorLines.length)} lines, most overdue first`}
                ctl={<><ExportMenu title="Export" items={[{ label: 'These lines (CSV)', onClick: exLines }]} /><button type="button" className="iv-btn" onClick={() => setVendor(null)}>Close</button></>}>
                <IwTable key={vendor} label={`Open lines · ${vendor}`} columns={lineCols} rows={vendorLines} defaultSort={{ key: 'overdueDays', dir: 'desc' }} />
              </Card>
            )}

            <div className="iv-in-foot">
              Source: Unicommerce purchase orders and GRNs{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}
              {invData?.asOf ? ` · stock as of ${new Date(invData.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })}` : ''}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
