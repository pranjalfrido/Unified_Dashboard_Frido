import { useMemo, useState } from 'react'
import { SkeletonStack, CardError } from '../../../shell/Skeleton.jsx'
import { fmtUnits, fmtDay, fmtDayYear, addDays, dayDiff } from '../../inwardUtils.js'
import { Card, Seg, Tile, Info, ExportMenu, HBars, Legend, Stands, StatusDot, G } from '../shared/ivKit.jsx'
import { fmtUnitsShort } from '../shared/ivFormat.js'
import IwTable from '../inward/IwTable.jsx'
import { NDelta } from '../inward/IwBits.jsx'
import { downloadCsv } from '../inward/iwDownload.js'
import { IW_CSS } from '../inward/iwCss.js'
import { SALES_CSS } from '../sales/salesCss.js'
import { TabControls } from '../frame/InventoryFrameV2.jsx'
import { bucketLabel, bookingTrend, facilityBars } from '../../incomingModel.js'
import { usePoDate } from '../../usePoDate.js'
import { usePosView } from './usePosView.js'
import { posInsights, warehouseRows, warehouseTakeaway, arrivingGroups, fillTone, warehouseName, pctText, poRangeLabel, MISSPELT_WAREHOUSES } from './posModel.js'
import { PoDateControl, PosFilters, StatusPanel, BookedChart, ArrivalsChart, MixBar } from './PosBits.jsx'
import { T } from './thresholds.js'

// Inventory → POs, desktop layout (≥ 1024 px), in the Inward page's style and kit. The phone view (IncomingMobile) is separate and unchanged.

const STATUS_COLOR = { due30: G.g2, later: G.g4, arriving: G.watch, stale: G.bad, noeta: '#8a948f', full: G.g3 }
const STATUS_ORDER = ['due30', 'later', 'arriving', 'stale', 'noeta']
const MIX = ['due30', 'later', 'arriving', 'stale']
const SOURCE_SHADE = { Domestic: G.g, Import: G.g3, Inhouse: G.g4, Unmapped: G.g5 }
const TREND_METRICS = [['pos', 'POs'], ['lines', 'Order lines'], ['pcs', 'Pieces']]
const TREND_GRAINS = [['mtd', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']]
const FAC_METRICS = [['booked', 'POs booked'], ['open', 'Open POs'], ['pending', 'Pending pcs']]
const FAC_PERIODS = [['30', '30 days'], ['90', '90 days'], ['365', '12 months'], ['all', 'All']]
const GROUP_LINES = 5, TABLE_MAX_H = 440 // Arriving next: fixed-height box (about 10 collapsed POs), scrolls inside

const POS_CSS = `
.iv-in-t tr.sel td{background:#eaf2ed}
.iv-delta.amb{background:#f8ece4;color:#a4552f}
.iv-pos-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.iv-pos-mix{display:flex;height:9px;border-radius:5px;overflow:hidden;background:#eef2f0;width:100%}
.iv-pos-mix i{display:block;height:100%}
.iv-pos-tag{display:inline-block;margin-left:6px;font-size:10.5px;font-weight:700;border-radius:6px;padding:2px 6px;vertical-align:1px;white-space:nowrap}
.iv-pos-tag.bad{background:#fbe5e2;color:#c0392b}.iv-pos-tag.watch{background:#f8ece4;color:#a4552f}
.iv-in-t td.f-good{color:#1f8a4c;font-weight:700}.iv-in-t td.f-watch{color:#a4552f;font-weight:700}.iv-in-t td.f-bad{color:var(--bad);font-weight:700}
.iv-pos-vn{display:flex;align-items:center;min-width:0}.iv-pos-vn b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.iv-pos-leg{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:-4px 0 10px}
.iv-pos-leg .iv-leg{margin:0}
.iv-pos-sum{font-size:12px;color:#3f4944;white-space:nowrap}.iv-pos-sum b{font-weight:700}
.iv-pos-sum .bad{color:var(--bad)}
.iv-pos-take{font-size:12px;color:var(--mu);margin-top:auto;padding-top:12px}.iv-pos-take b{color:#3f4944}
.iv-pos-grp td{background:#fff!important;cursor:pointer;border-bottom:1px solid #eef2f0!important}
.iv-pos-grp:hover td{background:#f7faf8!important}
.iv-pos-gh{display:flex;align-items:center;gap:10px;min-width:0}
.iv-pos-gh>b{font-weight:700;white-space:nowrap}.iv-pos-gh>span{color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}
.iv-pos-chips{display:flex;gap:6px;flex:none}
.iv-pos-chip{background:#fff;border:1px solid #d9e6de;border-radius:7px;padding:2px 8px;font-size:11.5px;font-weight:600;color:#3f4944;white-space:nowrap}
.iv-pos-chip.bad{background:#fbe5e2;border-color:#f3cdc7;color:#c0392b}
.iv-pos-sku{padding-left:26px!important}
.iv-pos-prog{display:flex;align-items:center;gap:6px}.iv-pos-prog span{flex:1;height:6px;background:#e6ece8;border-radius:4px;overflow:hidden;min-width:20px}
.iv-pos-prog i{display:block;height:100%;background:var(--g3)}.iv-pos-prog em{font-style:normal;font-size:11px;color:var(--mu);width:34px;text-align:right}
.iv-pos-oos{background:#fbe5e2;color:#c0392b;border-radius:6px;padding:2px 7px;font-weight:700;font-size:11px;white-space:nowrap}
.iv-in-t tr.oos td{background:#fdf6f4}
.iv-in-t tr.ptot td{background:#fff;font-weight:700;border-top:2px solid var(--g);height:34px}
.iv-in-t th.on{color:var(--g)}
.iv-po .iv-in-tw.sc .iv-tbl{overflow:visible}.iv-po .iv-in-tw.sc th{z-index:3}
.iv-pos-two{display:flex;flex-direction:column;line-height:1.25;min-width:0}.iv-pos-two>span,.iv-pos-two>em{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.iv-in-t td .iv-pos-two>em{margin-left:0;font-size:11.5px}
.iv-po .iv-in-t td:has(.iv-pos-two){height:48px}
.iv-pos-foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:10px;font-size:12px;color:var(--mu)}
.iv-po .iv-ins-g{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:1700px){.iv-po .iv-ins-g{grid-template-columns:repeat(3,minmax(0,1fr))}.iv-po .iv-ins:last-child:nth-child(odd){grid-column:auto}}
`

const u = v => (v == null || Number.isNaN(v) ? '' : fmtUnits(v))
const days = v => (v ? `${v} d` : '—')
const qty = (r, key) => (r.unit === 'unclear' ? <span className="iv-mu2" title="Carton line without a confirmed piece count">unit unclear</span> : u(r[key]))
const qtyCsv = (r, key) => (r.unit === 'unclear' ? 'unit unclear' : r[key] ?? '')
const doiText = r => (r.stock == null ? '—' : r.avgSale > 0 && r.doi != null ? `${r.doi}d` : 'no sales 7d')
const stamp = asOf => new Date(asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
const agoDays = (d, today) => { if (!d || !today) return ''; const n = Math.round((new Date(today) - new Date(d)) / 864e5); return n <= 0 ? 'today' : `${n} d ago` }

export default function IncomingDesktopV2({ data, loading, error, invData, invLoading, v2, isAdmin }) {
  const [sources, setSources] = useState([])
  const [warehouses, setWarehouses] = useState([])
  const [status, setStatus] = useState(null)
  const [grain, setGrain] = useState('mtd')
  const [trendMetric, setTrendMetric] = useState('pos')
  const [arrMode, setArrMode] = useState('pcs')
  const [facMetric, setFacMetric] = useState('booked')
  const [facPeriod, setFacPeriod] = useState('90')
  const [nextView, setNextView] = useState('po')
  const [opened, setOpened] = useState(() => new Set()) // POs start collapsed
  const [wide, setWide] = useState(() => new Set())
  const [vendorQ, setVendorQ] = useState('')
  const [vendor, setVendor] = useState(null)
  const [dqOpen, setDqOpen] = useState(false)
  const poDate = usePoDate(data?.today, 'mtd') // opens on month to date

  const v = usePosView({ data, invData, sources, warehouses, range: poDate.range, status })
  const { today, labelOf, lines, booked, totals, close, pace, shift, arrivals, vendors, future } = v

  // ── Booking chart ──
  // Daily (MTD): one bar per day from the 1st of the chart's last month (this month, or the PO date range's last month) to its last day.
  // With a PO date range of up to 92 days, the daily view shows every day of that range instead.
  const rangeFrom = poDate.range?.from
  const dailyRange = !!rangeFrom && !!poDate.trendEnd && dayDiff(rangeFrom, poDate.trendEnd) < 92
  const monthStart = !poDate.trendEnd ? '' : dailyRange ? rangeFrom : `${poDate.trendEnd.slice(0, 7)}-01`
  const trend = useMemo(() => (grain === 'mtd'
    ? bookingTrend(booked, 'day', poDate.trendEnd).filter(p => p.date >= monthStart)
    : bookingTrend(booked, grain, poDate.trendEnd)), [booked, grain, poDate.trendEnd, monthStart])
  const trendSources = useMemo(() => v.sourceOpts.filter(s => trend.some(p => p.bySource[s]?.[trendMetric] > 0)), [v.sourceOpts, trend, trendMetric])
  const filling = poDate.trendEnd === today
  const trendData = useMemo(() => trend.map((p, i, a) => ({
    label: bucketLabel(p.date, grain === 'mtd' ? 'day' : grain), total: p[trendMetric], partial: filling && i === a.length - 1,
    ...Object.fromEntries(trendSources.map(s => [s, p.bySource[s]?.[trendMetric] || 0])),
  })), [trend, grain, trendMetric, trendSources, filling])
  const trendSeries = trendSources.map(s => ({ key: s, name: s, color: SOURCE_SHADE[s] || G.g3 }))
  const metricLabel = TREND_METRICS.find(m => m[0] === trendMetric)[1]
  const sourceLabel = sources.length ? sources.join(' + ') : 'all sources'
  const grainWord = { mtd: 'day', week: 'week', month: 'month', year: 'financial year' }[grain]
  const since = trend.length ? (grain === 'mtd' ? `${fmtDay(monthStart)} – ${fmtDay(poDate.trendEnd)}${dailyRange ? '' : poDate.range ? ' (last month of the PO date range; pick Monthly for all of it)' : ', month to date'}` : grain === 'week' ? 'last 26 weeks' : `since ${bucketLabel(trend[0].date, 'month')}`) : ''

  // ── Arrivals ──
  const arrData = useMemo(() => arrivals.map(b => ({
    ...b, label: b.overdue ? 'Late' : b.key === 'later' ? '12 wk+' : `${Number(b.key.slice(8, 10))}/${Number(b.key.slice(5, 7))}`,
    title: b.overdue ? 'Late (past expected date)' : b.key === 'later' ? 'After 12 weeks' : `Week of ${fmtDay(b.key)}`,
    color: b.overdue ? G.bad : b.key === 'later' ? G.g4 : G.g2,
  })), [arrivals])

  // ── Warehouses ──
  const facFrom = facPeriod === 'all' || !today ? null : addDays(today, -Number(facPeriod) + 1)
  const fac = useMemo(() => warehouseRows(facilityBars({ booked, lines, metric: facMetric, from: facMetric === 'booked' ? facFrom : null })), [booked, lines, facMetric, facFrom])
  const take = warehouseTakeaway(fac.rows)
  const facWhat = facMetric === 'booked' ? `POs booked ${facPeriod === 'all' ? 'in this view' : `in the last ${FAC_PERIODS.find(p => p[0] === facPeriod)[1]}`}` : facMetric === 'open' ? 'open POs' : 'pending pieces'

  // ── Arriving next ──
  const groups = useMemo(() => (today ? arrivingGroups(future, today) : []), [future, today])
  const weekEnd = today ? addDays(today, 6) : ''
  const dueThisWeek = groups.filter(g => g.eta && g.eta <= weekEnd).length
  const shownGroups = groups
  const closable = groups.filter(g => g.canClose && g.eta && g.eta <= weekEnd)
  const flip = set => po => set(s => { const n = new Set(s); if (n.has(po)) n.delete(po); else n.add(po); return n })
  const toggleGroup = flip(setOpened), toggleWide = flip(setWide)

  // ── Insights ──
  const insights = useMemo(() => (today ? posInsights({
    totals, vendors, arrivals, pace, close, shift,
    fmt: { n: fmtUnits, pct: f => `${Math.round(f * 100)}%`, short: fmtUnitsShort, day: fmtDay },
  }) : []), [today, totals, vendors, arrivals, pace, close, shift])

  // ── Tables ──
  const statusCell = r => <StatusDot color={STATUS_COLOR[r.status] || '#8a948f'} label={labelOf[r.status] || r.status} />
  const stockCell = r => (r.stock == null ? (invLoading ? '…' : '—') : r.stock === 0 ? <span className="iv-pos-oos">0 · out of stock</span> : fmtUnits(r.stock))
  const mixParts = r => MIX.map(k => ({ key: k, value: r[k] || 0, color: STATUS_COLOR[k] }))
  const mixTitle = r => MIX.map(k => `${labelOf[k] || k}: ${fmtUnits(r[k] || 0)}`).join(' · ')
  const vendorCols = [
    { key: 'vendor', label: 'Vendor', w: 21, text: r => r.vendor, render: r => (
      <span className="iv-pos-vn"><b title={r.vendor}>{r.vendor}</b>
        {r.staleTag && <span className="iv-pos-tag bad">{Math.round(r.staleShare * 100)}% of all stale</span>}
        {r.likelyOpen && <span className="iv-pos-tag watch" title={`12-month fill ${pctText(r.fill)}, ${pctText(r.stale / r.pending)} of pending is stale`}>likely just open</span>}
      </span>) },
    { key: 'sourceType', label: 'Type', w: 7, render: r => (r.sourceType === 'Unmapped' ? <span className="iv-ac bad">Unmapped</span> : r.sourceType), text: r => r.sourceType },
    { key: 'openPos', label: 'POs', title: 'Open POs', num: true, w: 4, text: r => u(r.openPos) },
    { key: 'lines', label: 'Lines', title: 'Open order lines', num: true, w: 5, text: r => u(r.lines) },
    { key: 'pending', label: 'Pending', title: 'Pending pieces', num: true, w: 8, render: r => <b>{u(r.pending)}</b>, text: r => u(r.pending) },
    { key: 'mix', label: 'Status mix', w: 9, sort: r => (r.pending ? r.stale / r.pending : null), render: r => <MixBar parts={mixParts(r)} title={mixTitle(r)} />, text: () => '', title: 'Share of pending pieces: due ≤30d / later / late, arriving / late, stale (hover a bar for the numbers)' },
    { key: 'stale', label: 'Stale', num: true, w: 7, cls: r => (r.stale > 0 ? 'red' : ''), text: r => u(r.stale), title: 'Late, stale: overdue with no GRN in 30 days' },
    { key: 'maxOverdue', label: 'Oldest', num: true, w: 6, text: r => days(r.maxOverdue), title: 'Max late: most days overdue on an open line' },
    { key: 'nextEta', label: 'Next due', title: 'Next expected date', num: true, w: 7, render: r => (r.nextEta ? fmtDay(r.nextEta) : '—'), sort: r => r.nextEta },
    { key: 'lastGrn', label: 'Last GRN', num: true, w: 7, render: r => (r.lastGrn ? fmtDay(r.lastGrn) : '—'), sort: r => r.lastGrn },
    { key: 'unclear', label: 'Unclear', num: true, w: 6, text: r => u(r.unclear), title: 'Open lines with no confirmed piece count' },
    { key: 'closePos', label: 'Close', num: true, w: 6, text: r => u(r.closePos), title: 'POs to close: every line received in full, still open' },
    { key: 'fill', label: 'Fill 12m', num: true, w: 7, cls: r => (r.fill == null ? '' : `f-${fillTone(r.fill)}`), text: r => (r.fill == null ? '—' : pctText(r.fill).replace('.0%', '%')), title: 'Pieces received ÷ ordered on POs closed in the last 12 months. Red under 30%, amber 30–79%, green 80%+' },
  ]
  const sumOf = (fr, k) => fr.reduce((a, r) => a + (r[k] || 0), 0)
  const vendorTotal = fr => ({ vendor: `Total · ${fr.length}`, mix: 1, ...Object.fromEntries(['openPos', 'lines', 'pending', 'due30', 'later', 'arriving', 'stale', 'unclear', 'closePos'].map(k => [k, sumOf(fr, k)])) })
  const lineCols = [
    { key: 'po', label: 'PO', w: 13, render: r => <b>{r.po}</b>, text: r => r.po },
    { key: 'sku', label: 'SKU', w: 11, render: r => <b className="iv-in-sku">{r.sku}</b>, text: r => r.sku },
    { key: 'name', label: 'Product', w: 15, render: r => <span className="iv-mu2">{r.name}</span>, text: r => r.name },
    { key: 'facility', label: 'Warehouse', w: 9, text: r => warehouseName(r.facility) },
    { key: 'raised', label: 'Raised', num: true, w: 6, render: r => fmtDay(r.raised), sort: r => r.raised },
    { key: 'eta', label: 'Expected', num: true, w: 6, render: r => (r.eta ? fmtDay(r.eta) : '—'), sort: r => r.eta },
    { key: 'status', label: 'Status', w: 13, render: statusCell, text: r => labelOf[r.status] || r.status },
    { key: 'ordered', label: 'Ordered', num: true, w: 6, render: r => qty(r, 'ordered') },
    { key: 'received', label: 'Received', num: true, w: 6, text: r => u(r.received) },
    { key: 'pending', label: 'Pending', num: true, w: 6, render: r => qty(r, 'pending') },
    { key: 'overdueDays', label: 'Days late', num: true, w: 5, text: r => days(r.overdueDays) },
    { key: 'lastGrn', label: 'Last GRN', num: true, w: 5, render: r => (r.lastGrn ? fmtDay(r.lastGrn) : '—'), sort: r => r.lastGrn },
  ]
  // By line: PO with its vendor and SKU with its product share a cell (two lines), so every column fits from 1280 px up.
  const two = (top, sub, title) => <span className="iv-pos-two" title={title}><span>{top}</span><em>{sub}</em></span>
  const futureCols = [
    { key: 'eta', label: 'Expected', w: 9, sort: r => r.eta, text: r => fmtDay(r.eta), render: r => two(fmtDay(r.eta), r.daysToGo === 0 ? 'today' : `in ${r.daysToGo} d`) },
    { key: 'po', label: 'PO · vendor', w: 18, text: r => r.po, render: r => two(<b>{r.po}</b>, r.vendor, `${r.po} · ${r.vendor}`) },
    { key: 'sku', label: 'SKU · product', w: 25, text: r => r.sku, render: r => two(<b className="iv-in-sku">{r.sku}</b>, r.name, `${r.sku} · ${r.name}`) },
    { key: 'facility', label: 'Warehouse', w: 10, text: r => warehouseName(r.facility) },
    { key: 'ordered', label: 'Ordered', num: true, w: 7, render: r => qty(r, 'ordered') },
    { key: 'received', label: 'Received', num: true, w: 7, text: r => u(r.received) },
    { key: 'pending', label: 'Pending', num: true, w: 7, render: r => (r.unit === 'unclear' ? qty(r, 'pending') : <b>{u(r.pending)}</b>) },
    { key: 'stock', label: 'Stock now', num: true, w: 10, render: r => (r.stock === 0 ? <span className="iv-pos-oos" title="0 in stock">Out of stock</span> : stockCell(r)), title: 'Current stock, Inventory Health 7-day feed' },
    { key: 'doi', label: 'DOI', num: true, w: 7, render: r => (doiText(r) === 'no sales 7d' ? <span className="iv-mu2" title="No sales in the last 7 days, so no DOI">no sales</span> : doiText(r)), sort: r => (r.avgSale > 0 && r.doi != null ? r.doi : null), title: 'Days of inventory (no sales in the last 7 days: no DOI)' },
  ]

  // ── Exports ──
  const csvDate = (key, label) => ({ label, csv: r => r[key] || '' })
  const futureCsv = [csvDate('eta', 'Expected date'), { label: 'Days to go', key: 'daysToGo' }, { label: 'PO', key: 'po' }, { label: 'Vendor', key: 'vendor' }, { label: 'Source', key: 'sourceType' }, { label: 'SKU', key: 'sku' }, { label: 'Product', key: 'name' }, { label: 'Warehouse', csv: r => warehouseName(r.facility) }, { label: 'Warehouse (Unicommerce)', key: 'facility' }, csvDate('raised', 'Raised'), { label: 'Ordered', csv: r => qtyCsv(r, 'ordered') }, { label: 'Received', key: 'received' }, { label: 'Pending', csv: r => qtyCsv(r, 'pending') }, { label: 'Current stock', key: 'stock' }, { label: 'DOI', csv: r => (r.avgSale > 0 && r.doi != null ? r.doi : '') }]
  const vendorCsv = [{ label: 'Vendor', key: 'vendor' }, { label: 'Type', key: 'sourceType' }, ...[['openPos', 'Open POs'], ['lines', 'Open lines'], ['pending', 'Pending pcs'], ['due30', 'Due ≤30d'], ['later', 'Due later'], ['arriving', 'Overdue, arriving'], ['stale', 'Overdue, stale'], ['maxOverdue', 'Most days overdue']].map(([key, label]) => ({ label, key })), csvDate('nextEta', 'Next expected'), csvDate('lastGrn', 'Last GRN'), { label: 'Unit-unclear lines', key: 'unclear' }, { label: 'POs to close', key: 'closePos' }, { label: 'Fill rate 12m', csv: r => (r.fill == null ? '' : r.fill.toFixed(3)) }, { label: 'Share of all stale', csv: r => r.staleShare.toFixed(3) }, { label: 'Likely just open', csv: r => (r.likelyOpen ? 'yes' : '') }]
  const linesCsv = [{ label: 'PO', key: 'po' }, { label: 'Vendor', key: 'vendor' }, { label: 'Source', key: 'sourceType' }, { label: 'SKU', key: 'sku' }, { label: 'Product', key: 'name' }, { label: 'Warehouse', csv: r => warehouseName(r.facility) }, csvDate('raised', 'Raised'), csvDate('eta', 'Expected'), { label: 'Status', csv: r => labelOf[r.status] || r.status }, { label: 'Ordered', csv: r => qtyCsv(r, 'ordered') }, { label: 'Received', key: 'received' }, { label: 'Pending', csv: r => qtyCsv(r, 'pending') }, { label: 'Days overdue', key: 'overdueDays' }, csvDate('lastGrn', 'Last GRN')]
  const exFuture = () => downloadCsv(`pos_arriving_next_${today}.csv`, futureCsv, future)
  const exVendors = () => downloadCsv(`pos_vendor_pendency_${today}.csv`, vendorCsv, vendors)
  const exLines = () => downloadCsv(`pos_open_lines_${today}.csv`, linesCsv, lines)
  const vendorLines = useMemo(() => (vendor ? lines.filter(l => l.vendor === vendor) : []), [lines, vendor])
  const exVendorLines = () => downloadCsv(`pos_vendor_lines_${today}.csv`, linesCsv, vendorLines)

  // ── Data quality (admins) ──
  const nf = data?.nameFix
  const seenWh = useMemo(() => new Set([...v.allLines.map(l => l.facility), ...v.bookedAll.map(r => r.facility)]), [v.allLines, v.bookedAll])
  const misspelt = Object.keys(MISSPELT_WAREHOUSES).filter(w => seenWh.has(w))
  const dqUnclear = useMemo(() => lines.filter(l => l.status !== 'full' && l.unit === 'unclear'), [lines])
  const dqNoEta = useMemo(() => lines.filter(l => l.status === 'noeta'), [lines])
  const dqNames = useMemo(() => {
    const m = new Map()
    for (const l of v.allLines) if (l.nameFixed && !m.has(l.sku)) m.set(l.sku, { _key: l.sku, sku: l.sku, name: l.name, lines: 0 })
    for (const l of v.allLines) if (l.nameFixed) m.get(l.sku).lines++
    return [...m.values()]
  }, [v.allLines])
  const dqItems = isAdmin && data ? [
    totals.unclear > 0 && <span key="u">Lines with an unclear unit: <b>{fmtUnits(totals.unclear)}</b> open lines (carton lines without a confirmed piece count; no pieces counted)</span>,
    totals.noeta > 0 && <span key="e">No expected date: <b>{fmtUnits(totals.noeta)}</b> pieces on {fmtUnits(totals.noetaLines)} lines (left out of Expected arrivals)</span>,
    nf?.broken > 0 && <span key="n">Broken characters in product names: <b>{fmtUnits(nf.broken)}</b> SKUs on {fmtUnits(nf.lines)} order lines (shown repaired: {fmtUnits(nf.decoded)} re-decoded, {fmtUnits(nf.uc)} from the Unicommerce item name, {fmtUnits(nf.repaired)} cleaned)</span>,
    misspelt.length > 0 && <span key="w">Warehouse names misspelt in the source: <b>{misspelt.length}</b> ({misspelt.map(w => `${w} → ${warehouseName(w)}`).join(', ')})</span>,
  ].filter(Boolean) : []

  const note = data && (
    <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <li>Unicommerce POs since Apr 25. Each order counted once across warehouse / carton copies. Received = GRNs.</li>
      <li>Carton lines without a confirmed piece count show as "unit unclear" (no pieces).</li>
      <li>Internal POs excluded. Vendors missing from the vendor mapping show as Unmapped. Inhouse includes monthly production-plan POs.</li>
      {data.unresolved?.lines ? <li>{fmtUnits(data.unresolved.lines)} open raw-material / unmapped-SKU lines not shown.</li> : null}
    </ul>
  )

  const controls = (
    <div className="iv-in-act-slot">
      {data && <PoDateControl state={poDate} today={today} />}
      {data && <PosFilters sourceOpts={v.sourceOpts} warehouseOpts={v.warehouseOpts} sources={sources} setSources={setSources} warehouses={warehouses} setWarehouses={setWarehouses} status={status} setStatus={setStatus} labelOf={labelOf} />}
      {data && <ExportMenu title="Export · POs" items={[{ label: 'Arriving next (CSV)', onClick: exFuture }, { label: 'Pendency by vendor (CSV)', onClick: exVendors }, { label: 'All open lines in view (CSV)', onClick: exLines }]} />}
      {note && <Info text={note} label="About this data" />}
    </div>
  )

  const statusRows = STATUS_ORDER.map(id => ({ id, label: labelOf[id] || id, value: totals[id], lines: totals[`${id}Lines`], color: STATUS_COLOR[id], showLines: id === 'due30' }))
    .filter(r => r.value > 0 || r.lines > 0)
  const share = x => (totals.pending ? x / totals.pending : null)
  const scopeText = [sourceLabel, warehouses.length ? `${warehouses.length} warehouse${warehouses.length > 1 ? 's' : ''}` : '', poDate.range ? `PO date ${poRangeLabel(poDate.range, today)}` : ''].filter(Boolean).join(' · ')
  const statusNote = status ? ` · showing ${labelOf[status] || status}` : ''

  // By-PO table of Arriving next.
  const nextTable = (
    <div className="iv-in-tw sc" style={{ maxHeight: TABLE_MAX_H }}>
      <table className="iv-tbl iv-in-t" aria-label="Arriving next, by PO">
        <colgroup>{[16, 25, 8, 8, 12, 9, 13, 9].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <thead><tr>
          <th>SKU</th><th>Product</th><th className="r">Ordered</th><th className="r">Received</th><th>Progress</th><th className="r on" aria-sort="descending">Pending ▾</th><th className="r" title="Current stock, Inventory Health 7-day feed">Stock now</th><th className="r" title="Days of inventory">DOI</th>
        </tr></thead>
        <tbody>
          {shownGroups.map(g => {
            const open = opened.has(g.po)
            const many = g.lines.length > GROUP_LINES + 1
            return [
              <tr key={`h-${g.po}`} className="iv-pos-grp" onClick={() => toggleGroup(g.po)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleGroup(g.po) } }} tabIndex={0} aria-expanded={open}>
                <td colSpan={8}>
                  <div className="iv-pos-gh">
                    <b>{open ? '▾' : '▸'} {g.po}</b><em className="iv-mu2" style={{ fontStyle: 'normal', fontWeight: 500 }}>{g.lines.length} line{g.lines.length > 1 ? 's' : ''}</em>
                    <span>{g.vendor} · {g.sourceType} · {warehouseName(g.facility)} · raised {fmtDay(g.raised)} ({agoDays(g.raised, today)})</span>
                    <span className="iv-pos-chips" style={{ flex: 'none' }}>
                      {g.eta && <span className="iv-pos-chip">due {fmtDay(g.eta)} · {g.daysToGo === 0 ? 'today' : `in ${g.daysToGo} d`}</span>}
                      {g.ordered > 0 && <span className="iv-pos-chip">{fmtUnits(g.received)} / {fmtUnits(g.ordered)} · {Math.round(g.pct * 100)}%</span>}
                      {g.oos > 0 && <span className="iv-pos-chip bad">{g.oos} SKU out of stock</span>}
                    </span>
                  </div>
                </td>
              </tr>,
              ...(open ? (wide.has(g.po) || !many ? g.lines : g.lines.slice(0, GROUP_LINES)).map(r => (
                <tr key={r._key} className={r.stock === 0 ? 'oos' : undefined}>
                  <td className="iv-pos-sku"><b className="iv-in-sku">{r.sku}</b></td>
                  <td title={r.name}><span className="iv-mu2">{r.name}</span></td>
                  <td className="r">{qty(r, 'ordered')}</td>
                  <td className="r">{u(r.received)}</td>
                  <td>{r.unit === 'unclear' || !r.ordered ? <span className="iv-mu2">—</span> : <span className="iv-pos-prog"><span><i style={{ width: `${Math.min(100, r.received / r.ordered * 100)}%` }} /></span><em>{Math.round(r.received / r.ordered * 100)}%</em></span>}</td>
                  <td className="r">{r.unit === 'unclear' ? qty(r, 'pending') : <b>{u(r.pending)}</b>}</td>
                  <td className="r">{stockCell(r)}</td>
                  <td className="r">{doiText(r)}</td>
                </tr>
              )) : []),
              ...(open && many ? [
                <tr key={`m-${g.po}`}><td colSpan={8} className="iv-pos-sku">
                  <button type="button" className="iv-link" onClick={() => toggleWide(g.po)}>{wide.has(g.po) ? 'Show the top 5 lines only' : `+ ${g.lines.length - GROUP_LINES} more lines`}</button>
                </td></tr>,
              ] : []),
              ...(open ? [
                <tr key={`t-${g.po}`} className="ptot">
                  <td className="iv-pos-sku" colSpan={2}>PO total · {g.lines.length} line{g.lines.length > 1 ? 's' : ''}{g.unclear ? <span className="iv-mu2" style={{ fontWeight: 500 }}> · {g.unclear} with unit unclear</span> : ''}</td>
                  <td className="r">{u(g.ordered)}</td><td className="r">{u(g.received)}</td>
                  <td>{g.ordered > 0 ? <span className="iv-pos-prog"><span><i style={{ width: `${Math.min(100, g.pct * 100)}%` }} /></span><em>{Math.round(g.pct * 100)}%</em></span> : ''}</td>
                  <td className="r">{u(g.pending)}</td><td /><td />
                </tr>,
              ] : []),
            ]
          })}
          {!shownGroups.length && <tr><td colSpan={8} className="iv-in-empty">No open lines expected from today on for these filters</td></tr>}
        </tbody>
      </table>
    </div>
  )

  return (
    <>
      <style>{IW_CSS}{SALES_CSS}{POS_CSS}</style>
      <TabControls active={v2?.active !== false}>{controls}</TabControls>
      <div className="iv-wrap iv-po">
        {error && !data && <CardError retry={v2?.refresh} detail={error} />}
        {error && data && <div role="alert" className="iv-note" style={{ color: 'var(--bad)' }}>⚠ Couldn't refresh: {error} (showing the last result)</div>}
        {!data && !error && <SkeletonStack layout="inventory" label="Loading open POs" />}
        {data && today && (
          <div className={loading ? 'iv-fade' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 16, transition: 'opacity .2s' }}>
            <section className="iv-card iv-headcard iv-compact" aria-label="POs headline">
              <div className="iv-hero">
                <div>
                  <span className="iv-hl">Pending pieces <Info text="Pieces ordered but not yet received, on open PO lines with a known unit. Lines received in full are left out." label="About Pending pieces" /></span>
                  <div className="iv-big">{fmtUnits(totals.pending)}{totals.overdue > 0 && <span className="iv-delta bad">{share(totals.overdue) < 0.01 ? '<1' : Math.round(share(totals.overdue) * 100)}% overdue</span>}</div>
                  <div className="iv-ctx">
                    {fmtUnits(totals.openPos)} open POs · {fmtUnits(totals.openLines)} order lines · {scopeText}
                    {totals.unclear ? ` · + ${fmtUnits(totals.unclear)} lines with unit unclear` : ''}{loading ? ' · updating…' : ''}
                  </div>
                </div>
                <StatusPanel rows={statusRows} total={totals.pending} active={status} onPick={setStatus} />
              </div>
              <div className="iv-krow" style={{ '--n': 5, marginTop: 16 }}>
                <Tile label="POs booked" value={fmtUnits(pace?.mtd.pos)} delta={<NDelta pct={pace?.pct} neutral />} sub={`vs ${fmtUnits(pace?.prev.pos)} last month`}
                  info="POs raised from the 1st of this month to today, vs the same days last month. Follows Source and Warehouse, not the PO date." />
                <Tile label="Open POs" value={fmtUnits(totals.openPos)} sub={`${fmtUnits(totals.openLines)} order lines`} info="POs with at least one line not yet received in full." />
                <Tile label="Due in 30 days" value={fmtUnits(totals.due30)} delta={totals.due30 > 0 ? <span className="iv-delta good">{pctText(share(totals.due30))}</span> : null} sub={`${fmtUnits(totals.due30Lines)} lines`} info="Pending pieces whose expected date is in the next 30 days, and their share of pending." />
                <Tile label="Overdue pieces" value={fmtUnits(totals.overdue)} delta={totals.overdue > 0 ? <span className="iv-delta bad">{pctText(share(totals.overdue))}</span> : null} sub={`${fmtUnits(totals.stale)} stale`} info="Pending pieces past their expected date. Stale = no GRN on the line in the last 30 days." />
                <Tile label="POs to close" value={fmtUnits(close.pos)} delta={close.lines > 0 ? <span className="iv-delta amb">{fmtUnits(close.lines)} lines</span> : null} sub="fully received" info="Every line of the PO has been received in full, but the PO is still open in Unicommerce." />
              </div>
              <div className="iv-chartbar">
                <span>Charting <b>{metricLabel} booked</b> per {grainWord}, {since} · {sourceLabel}{trendSeries.length > 1 ? ', by source' : ''}{filling ? (grain === 'mtd' ? ' · today is still filling' : ` · the latest ${grainWord} is still filling`) : ''}</span>
                <div className="iv-pos-ctl">
                  <Seg label="Metric" value={trendMetric} onChange={setTrendMetric} options={TREND_METRICS} />
                  <Seg label="Grain" value={grain} onChange={setGrain} options={TREND_GRAINS} />
                </div>
              </div>
              {trendSeries.length > 0 && <Legend items={trendSeries.map(s => ({ name: s.name, color: s.color }))} />}
              {trendData.length ? <BookedChart data={trendData} series={trendSeries} unit={metricLabel.toLowerCase()} /> : <div className="iv-note">No POs booked in this view.</div>}
            </section>

            <Stands lines={insights} sub={`${scopeText}${statusNote}`} />

            <div className="iv-g2">
              <Card title="Expected arrivals" sub={`pending ${arrMode === 'pcs' ? 'pieces' : 'lines'} by expected week${statusNote}`} className="iv-pos-eq"
                info="Open PO lines with a known unit, by the week they are expected (week starting Monday). Late = past its expected date. Lines with no expected date are left out."
                ctl={<Seg label="Arrivals metric" value={arrMode} onChange={setArrMode} options={[['pcs', 'Pieces'], ['lines', 'Lines']]} />}>
                <div className="iv-pos-leg">
                  <Legend items={[{ name: 'Due by week', color: G.g2 }, { name: 'Late', color: G.bad }, { name: 'After 12 weeks', color: G.g4 }]} />
                  <span className="iv-pos-sum">
                    {arrMode === 'pcs'
                      ? <>Late <b className="bad">{fmtUnitsShort(arrivals.find(b => b.overdue)?.pcs || 0)}</b> · next 30 days <b>{fmtUnitsShort(totals.due30)}</b> · later <b>{fmtUnitsShort(totals.later)}</b></>
                      : <>Late <b className="bad">{fmtUnits(arrivals.find(b => b.overdue)?.lines || 0)}</b> · next 30 days <b>{fmtUnits(totals.due30Lines)}</b> · later <b>{fmtUnits(totals.laterLines)}</b> lines</>}
                  </span>
                </div>
                <ArrivalsChart data={arrData} valueKey={arrMode} unit={arrMode === 'pcs' ? 'pcs' : 'lines'} labelMin={arrMode === 'pcs' ? T.barLabelPcs : null} />
              </Card>
              <Card title="POs by warehouse" sub={facWhat}
                info={facMetric === 'booked' ? 'A PO booked into several warehouses counts at the warehouse of its first copy. Names are tidied for display; Unicommerce keeps its own.' : 'Names are tidied for display; Unicommerce keeps its own.'}
                ctl={<><Seg label="Warehouse metric" value={facMetric} onChange={setFacMetric} options={FAC_METRICS} />{facMetric === 'booked' && <Seg label="Period" value={facPeriod} onChange={setFacPeriod} options={FAC_PERIODS} />}</>}>
                {fac.rows.length
                  ? <HBars lw={170} fmtVal={fmtUnits} rows={fac.rows.map(r => ({ key: r.facility, label: r.name, value: r.value, color: r.other ? G.g4 : G.g, note: pctText(r.share) }))} />
                  : <div className="iv-note">Nothing for this view.</div>}
                {take && <div className="iv-pos-take"><b>{take.top}</b> has {pctText(take.topShare)} of {facWhat}; the top {take.n} have {pctText(take.top3Share)}.</div>}
              </Card>
            </div>

            <Card title="Arriving next" sub={nextView === 'po' ? `${fmtUnits(groups.length)} POs with lines expected from today on · soonest first${statusNote}` : `${fmtUnits(future.length)} open lines expected from today on${statusNote}`}
              info="Lines due in the next 30 days or later. Stock and DOI come from Inventory Health's 7-day feed; no DOI when the SKU sold nothing in the last 7 days."
              ctl={<><Seg label="Arriving next view" value={nextView} onChange={setNextView} options={[['po', 'By PO'], ['line', 'By line']]} /><ExportMenu title="Export" items={[{ label: 'Arriving next (CSV)', onClick: exFuture }]} /></>}>
              {nextView === 'po' ? (
                <>
                  {nextTable}
                  {groups.length > 0 && (
                    <div className="iv-pos-foot">
                      <span>
                        {fmtUnits(groups.length)} POs · {fmtUnits(dueThisWeek)} due this week · click a PO to open its lines, scroll for more
                      </span>
                      {closable.length > 0 && <span>{closable[0].po}{closable.length > 1 ? ` and ${closable.length - 1} more` : ''} can close after this GRN: {Math.round(T.closeAfterGrn * 100)}% or less left to receive.</span>}
                    </div>
                  )}
                </>
              ) : (
                <IwTable key="lines" label="Arriving next" columns={futureCols} rows={future} defaultSort={{ key: 'eta', dir: 'asc' }} rowClass={r => (r.stock === 0 ? 'oos' : '')} />
              )}
            </Card>

            <Card title="Pendency by vendor" sub={`${fmtUnits(vendors.length)} vendors · ${sourceLabel}${statusNote} · click a vendor for its open lines`}
              info="Status mix = each vendor's pending pieces by status. Fill 12m = pieces received ÷ ordered on POs closed in the last 12 months."
              ctl={<><input className="iv-in-search" type="search" value={vendorQ} onChange={e => setVendorQ(e.target.value)} placeholder="Search vendor…" aria-label="Search vendors" /><ExportMenu title="Export" items={[{ label: 'Pendency by vendor (CSV)', onClick: exVendors }]} /></>}>
              <div className="iv-pos-leg">
                <Legend items={MIX.map(k => ({ name: labelOf[k] || k, color: STATUS_COLOR[k] }))} />
                <span className="iv-note">Status mix: share of the vendor's pending pieces · hover a bar for the numbers</span>
              </div>
              <IwTable label="Pendency by vendor" columns={vendorCols} rows={vendors} total={vendorTotal} defaultSort={{ key: 'pending', dir: 'desc' }}
                q={vendorQ} search={(r, q) => r.vendor.toLowerCase().includes(q)}
                onRowClick={r => setVendor(x => (x === r.vendor ? null : r.vendor))} rowClass={r => (r.vendor === vendor ? 'sel' : '')} />
            </Card>

            {vendor && (
              <Card title={`Open lines · ${vendor}`} sub={`${fmtUnits(vendorLines.length)} lines, most overdue first`}
                ctl={<><ExportMenu title="Export" items={[{ label: 'These lines (CSV)', onClick: exVendorLines }]} /><button type="button" className="iv-btn" onClick={() => setVendor(null)}>Close</button></>}>
                <IwTable key={vendor} label={`Open lines · ${vendor}`} columns={lineCols} rows={vendorLines} defaultSort={{ key: 'overdueDays', dir: 'desc' }} />
              </Card>
            )}

            {dqItems.length > 0 && (
              <Card title="Data quality" sub="Admins only · flagged on this page, nothing is changed in the source"
                ctl={<button type="button" className="iv-btn" aria-expanded={dqOpen} onClick={() => setDqOpen(o => !o)}>{dqOpen ? 'Hide' : 'Show'}</button>}>
                <div className="iv-in-dq">{dqItems}</div>
                {dqOpen && (
                  <>
                    {dqUnclear.length > 0 && <><div className="iv-in-dqh"><b>Lines with an unclear unit</b></div>
                      <IwTable label="Lines with an unclear unit" columns={lineCols} rows={dqUnclear} defaultSort={{ key: 'raised', dir: 'desc' }} /></>}
                    {dqNoEta.length > 0 && <><div className="iv-in-dqh"><b>Lines with no expected date</b></div>
                      <IwTable label="Lines with no expected date" columns={lineCols} rows={dqNoEta} defaultSort={{ key: 'pending', dir: 'desc' }} /></>}
                    {dqNames.length > 0 && <><div className="iv-in-dqh"><b>Product names with broken characters (as shown)</b></div>
                      <IwTable label="Product names repaired" rows={dqNames} defaultSort={{ key: 'lines', dir: 'desc' }}
                        columns={[{ key: 'sku', label: 'SKU', w: 22, render: r => <b className="iv-in-sku">{r.sku}</b>, text: r => r.sku }, { key: 'name', label: 'Name shown', w: 63 }, { key: 'lines', label: 'Lines', num: true, w: 15, text: r => u(r.lines) }]} /></>}
                    {misspelt.length > 0 && <><div className="iv-in-dqh"><b>Warehouse names</b></div>
                      <IwTable label="Warehouse names" rows={[...seenWh].filter(Boolean).map(w => ({ _key: w, raw: w, name: warehouseName(w), bad: MISSPELT_WAREHOUSES[w] ? 'misspelt' : '' }))} defaultSort={{ key: 'bad', dir: 'desc' }}
                        columns={[{ key: 'raw', label: 'In Unicommerce', w: 40 }, { key: 'name', label: 'Shown as', w: 40 }, { key: 'bad', label: 'Note', w: 20, cls: r => (r.bad ? 'red' : '') }]} /></>}
                  </>
                )}
              </Card>
            )}

            <div className="iv-in-foot">
              Source: Unicommerce purchase orders and GRNs{data.asOf ? ` · as of ${fmtDayYear(data.asOf.slice(0, 10))} ${data.asOf.slice(11, 16)}` : ''}
              {invData?.asOf ? ` · stock as of ${stamp(invData.asOf)}` : ''} · stale = past the expected date with no GRN in the last 30 days
            </div>
          </div>
        )}
      </div>
    </>
  )
}
