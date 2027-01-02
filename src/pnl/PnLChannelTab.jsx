import { useState, useRef, useEffect, useMemo } from 'react'
import { C, fmtN, pct } from '../utils.js'
import { fmtSigned as fmt } from './pnlUtils.js'
import { useIsMobile } from '../responsive/useBreakpoint.js'
import { KPICard, Card, GROUP_OPTS, getGroupKey, ComposedChart, AreaChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, chartLegendProps } from '../components.jsx'
import PnLFinancialTable from './PnLFinancialTable.jsx'
import InfoPopover from '../responsive/InfoPopover.jsx'
import { buildFinancialRows } from './financialRows.js'
import { useMarginRules } from '../responsive/useMarginRules.js'
import WatchlistCard from '../responsive/WatchlistCard.jsx'
import MarginMatrix from '../responsive/MarginMatrix.jsx'
import BiggestFixes from '../responsive/BiggestFixes.jsx'
import PnLMobileView from './PnLMobileView.jsx'

// value === NOT_AVAILABLE (a card with no number): no sparkline, compact muted text that fits a 375px row.
// One wording per meaning on the KPI cards (fix/pnl-data): "Not available" = no number can be shown
// (no data source, tab in progress, or an input it needs is missing); "—" only on ▲/▼ badges
// (nothing to compare).
const NOT_AVAILABLE = 'Not available'

function PnLSparkKpiCard({ label, value, sparkData = [], accent }) {
  const unavailable = value === NOT_AVAILABLE
  if (unavailable) sparkData = []
  const pts = sparkData.slice(-14).map(v => (v == null || isNaN(v)) ? null : v)
  const valid = pts.filter(v => v !== null)
  const min = valid.length ? Math.min(...valid) : 0
  const max = valid.length ? Math.max(...valid) : 0
  const range = max - min || 1
  const W = 52, H = 24
  const flat = max === min
  const coords = pts.reduce((acc, v, i) => {
    if (v === null) return acc
    const x = pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * W
    const y = flat ? H / 2 : H - ((v - min) / range) * (H - 4) - 2
    acc.push([+x.toFixed(1), +y.toFixed(1)])
    return acc
  }, [])
  const spark = C.acc
  const gid = `pnlsg${label.replace(/[^a-zA-Z0-9]/g, '')}`
  const path = coords.length > 1 ? coords.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x},${y}`
    const [px, py] = coords[i - 1]
    const cpx = (px + x) / 2
    return `${d} C${cpx},${py} ${cpx},${y} ${x},${y}`
  }, '') : ''
  const fill = (!flat && path) ? `${path} L${coords[coords.length-1][0]},${H} L${coords[0][0]},${H} Z` : ''
  return (
    <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, padding: '0 14px', display: 'flex', alignItems: 'center', height: 45, gap: 0 }}>
      <div style={{ flex: 1, fontSize: 13, fontWeight: 700, color: C.t2, letterSpacing: '.03em', textTransform: 'uppercase' }}>{label}</div>
      {coords.length > 1
        ? <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'hidden', flexShrink: 0, borderRadius: 4 }}>
            <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={spark} stopOpacity="0.28" /><stop offset="100%" stopColor={spark} stopOpacity="0.02" /></linearGradient></defs>
            {fill && <path d={fill} fill={`url(#${gid})`} />}
            <path d={path} fill="none" stroke={spark} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        : <div style={{ width: W, flexShrink: 0 }} />}
      <div style={unavailable
        ? { width: 90, fontSize: 12, fontWeight: 600, color: C.t3, lineHeight: 1.1, textAlign: 'right', paddingLeft: 8, whiteSpace: 'nowrap' }
        : { width: 90, fontSize: 15, fontWeight: 800, color: accent || C.t1, lineHeight: 1.1, textAlign: 'right', paddingLeft: 8, whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  )
}
// Metric registry for the trend chart's slicer — order here is the canonical order everywhere
// (legend, tooltip, checklist) so it always matches PnLFinancialTable.jsx's column order
// (Gross(Inc) → Gross(Ex) → Units → Returns% → COGS% → GM% → SnD% → CM1% → CM2%). `axis: 'rev'`
// (₹, left axis) / `'units'` (right axis) / `'pct'` (%, hidden right axis) groups lines with
// compatible scales — a %-metric plotted against a ₹-axis would look flat/invisible next to
// crore-sized numbers, so each axis only ever holds metrics of the same kind.
const TREND_METRICS = [
  { key: 'rev', label: 'Gross Revenue', axis: 'rev', color: null, isArea: true }, // color resolved to grossColor at render time
  { key: 'excRev', label: 'Net Revenue', axis: 'rev', color: C.blue.tx, isArea: true, dash: '4 2' },
  { key: 'units', label: 'Units', axis: 'units', color: '#2E74CC' },
  { key: 'returnPct', label: 'Returns %', axis: 'pct', color: '#B91C1C' },
  { key: 'cogsPct', label: 'COGS %', axis: 'pct', color: C.t2, dash: '5 2' },
  { key: 'gmPct', label: 'GM %', axis: 'pct', color: '#0D9E68', dash: '4 2' },
  { key: 'sndPct', label: 'SnD %', axis: 'pct', color: '#E8930A' },
  { key: 'cm1Pct', label: 'CM1 %', axis: 'pct', color: '#9B56B6', dash: '2 2' },
  { key: 'cm2Pct', label: 'CM2 %', axis: 'pct', color: '#CC4078', dash: '6 2' },
]
const DEFAULT_METRIC_KEYS = ['rev', 'excRev', 'units', 'sndPct', 'gmPct', 'cm1Pct', 'cm2Pct']

// Compact multi-select checklist dropdown — click to open, click outside to close, checkboxes
// toggle individual metrics. Kept local to this file since it's PnL-trend-specific (metric
// labels/keys), not a generic reusable dropdown the rest of the app would want.
function MetricPicker({ options, selected, onToggle, onSelectAll, onClearAll, compact }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const onClick = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])
  const btnStyle = { fontSize: compact ? 10 : 11, padding: compact ? '2px 6px' : '3px 10px', borderRadius: 6, border: `1px solid ${C.border2}`, background: C.card, color: C.t1, outline: 'none', fontFamily: 'var(--font)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }
  const allSelected = options.length > 0 && options.every(m => selected.includes(m.key))
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button style={btnStyle} onClick={() => setOpen(o => !o)}>
        Metrics ({selected.length}) <span style={{ fontSize: 9, color: C.t3 }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.12)', padding: 6, zIndex: 20, minWidth: 150 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 7px', borderRadius: 5, fontSize: 12, fontWeight: 600, color: C.t1, cursor: 'pointer', userSelect: 'none', borderBottom: `1px solid ${C.border}`, marginBottom: 3 }}
            onMouseEnter={e => e.currentTarget.style.background = C.bg} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <input type="checkbox" checked={allSelected} onChange={() => (allSelected ? onClearAll() : onSelectAll())} style={{ accentColor: C.acc, cursor: 'pointer' }} />
            Select All
          </label>
          {options.map(m => (
            <label key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 7px', borderRadius: 5, fontSize: 12, color: C.t1, cursor: 'pointer', userSelect: 'none' }}
              onMouseEnter={e => e.currentTarget.style.background = C.bg} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              <input type="checkbox" checked={selected.includes(m.key)} onChange={() => onToggle(m.key)} style={{ accentColor: C.acc, cursor: 'pointer' }} />
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: m.color || C.acc, flexShrink: 0 }} />
              {m.label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

// Contribution waterfall — Gross → Returns → Net Revenue → COGS → Gross Margin → SnD → CM1 →
// Mktg Spend → CM2, the same whole-range KPI-card figures already shown above (no new data,
// purely a different view of numbers this tab already computes), as a single bar-to-scale step
// chain so "where does revenue actually leak" reads at a glance instead of requiring someone to
// read 8 separate % tiles and do the subtraction mentally. Same visual language (bars scaled to
// the Gross/top-of-waterfall value, cost lines in a muted tone, total lines in the accent/red)
// as the Breakeven ROAS Calculator / PO Approval Checker's own waterfall-style cost breakdowns —
// reused here for visual consistency rather than inventing a third bar-chart style in this file.
// A GM/CM1/CM2 figure can be null (no cost data at all for this channel/range) — that step is
// skipped entirely rather than drawn as a zero-width bar, so the chain only shows the steps this
// channel actually has real numbers for. Trimmed to just these 5 headline steps (not every
// intermediate cost line) per explicit request — Returns/COGS/SnD/Mktg Spend stay visible in
// their own KPI tiles above, this card is the five-figure summary view only.
// actualNet (optional): Net Revenue with product detail, when part of the period is an estimate
// (Flipkart/Myntra late reports) — shown as its own step, and the % after it is measured on it, the
// same base the margin cards use.
// pcts: the KPI cards' own GM% / CM1% / CM2% (fix/pnl-data item 2) — printed as-is so the waterfall
// and the cards can never disagree (each % has its own covered-net base in kpiSummary).
// creditNotes (Offline): the deduction between Gross and Net as its own step (% of Gross, as the card).
// marginInfo (Offline): an ⓘ on the GM and CM1 steps explaining how credit notes were allocated.
function PnLWaterfallCard({ gross, net, gm, cm1, cm2, showMarketing, actualNet = null, pcts = {}, creditNotes = null, marginInfo = null }) {
  const steps = [
    { label: 'Gross Revenue', value: gross, tone: 'start' },
    creditNotes != null && { label: 'Credit notes', value: -creditNotes, tone: 'cost', pct: gross > 0 ? -(creditNotes / gross * 100) : 0 },
    { label: 'Net Revenue', value: net, tone: 'subtotal' },
    actualNet != null && { label: 'Net Revenue, actual (product detail)', value: actualNet, tone: 'subtotal' },
    gm != null && { label: 'Gross Margin', value: gm, tone: 'subtotal', pct: pcts.gm, info: marginInfo },
    cm1 != null && { label: 'CM1', value: cm1, tone: 'subtotal', pct: pcts.cm1, info: marginInfo },
    showMarketing && cm2 != null && { label: 'CM2', value: cm2, tone: 'total', pct: pcts.cm2 },
  ].filter(Boolean)
  const scaleMax = Math.max(gross, 1)
  return (
    <Card fill title="Contribution Waterfall" style={{ width: '100%' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', justifyContent: 'center' }}>
        {steps.map((s, i) => {
          const barPct = Math.max(Math.abs(s.value) > 0 ? 3 : 0, Math.min(100, (Math.abs(s.value) / scaleMax) * 100))
          const negative = s.value < 0
          const color = s.tone === 'cost' ? C.t3 : s.tone === 'total' ? (s.value < 0 ? C.red.tx : C.green.tx) : s.tone === 'subtotal' ? C.acm : C.acc
          // Vertical light-to-dark gradient fill per bar (matches the reference chart's shaded-bar
          // look) rather than a flat tone — top edge lightened toward the card background, bottom
          // edge deepened toward near-black, same tone hue throughout so bars stay color-coded by
          // step type (cost/subtotal/total) while reading as solid, dimensional columns.
          const gradient = `linear-gradient(180deg, ${color}CC 0%, ${color} 55%, ${color}E6 100%)`
          // % shown next to each value is relative to Net Revenue (= 100%), per explicit request —
          // Gross Revenue therefore reads as >100% (it's larger than Net), while bars themselves
          // stay scaled to Gross (scaleMax above) so bar LENGTH still reflects true relative size;
          // only the printed %, not the bar width, changes basis.
          const base = actualNet != null ? actualNet : net
          const pctOfNet = s.pct != null ? s.pct : base > 0 ? (s.value / base * 100) : 0
          return (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: s.tone === 'start' || s.tone === 'total' ? 12.5 : 11.5, fontWeight: s.tone === 'start' || s.tone === 'total' ? 700 : 500, color: s.tone === 'start' || s.tone === 'total' ? C.t1 : C.t2 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{s.label}{s.info && <InfoPopover title="Credit notes" text={s.info} style={{ width: 20, height: 20, margin: '-4px 0' }} />}</span>
                <span style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  {s.tone !== 'start' && <span style={{ fontSize: 10.5, fontWeight: 600, color: C.t3 }}>{pctOfNet.toFixed(1)}%</span>}
                  <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: negative ? C.red.tx : C.t1 }}>{negative ? '−' : ''}{fmt(Math.abs(s.value))}</span>
                </span>
              </div>
              <div style={{ position: 'relative', height: 14, background: C.bg, borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${barPct}%`, background: gradient, borderRadius: 4, transition: 'width 120ms ease-out' }} />
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// Trend chart for PnL only — same Gross/Net/Units base as the shared TrendAnalysisCard
// (deliberately NOT extending that component: it's shared with the Sales tab, and adding %-based
// margin lines there would risk changing Sales tab charts too) plus a metric slicer letting the
// user pick any combination of Gross/Net/Returns%/COGS%/GM%/SnD%/CM1%/CM2%/Units to plot, auto-
// split across ₹/units/% axes by metric type. dailyPnL (day-wise settlement/stock-movement
// attribution — see amzSC.dailyPnLBySku / amzVCMatrix.dailyPnLBySku in api/bq.js) supplies the
// %-based metrics; only Amazon populates it today, so the %-metric checkboxes are simply absent
// (not shown, not just disabled) for any channel without it — nothing to slice that doesn't exist.
function PnLTrendCard({ title, daily, dailyPnL, grossColor, grossGradId, boxHeight, showMarketing = true, hideUnits = false }) {
  const isMob = useIsMobile()
  // Always default to daily granularity regardless of range length — a month-long range
  // auto-grouping into 'weekly' was smoothing away exactly the day-to-day variation the %-metric
  // lines exist to show (confirmed: Flipkart's real SnD%/GM% do vary meaningfully day-to-day,
  // e.g. 21-26% / 52-61% across July, but weekly-averaging visually flattened that against the
  // Gross/Net Revenue lines' much larger ₹ scale, making every %-line look like a flat band).
  // User can still switch to Weekly/Monthly manually via the grouping dropdown when they want
  // smoothing over a long range — this only changes what loads by default.
  const [groupBy, setGroupBy] = useState('daily')
  // CM2% depends on marketing spend, which is only mapped on the combined "All" SC+VC view (see
  // showMarketing's own gating everywhere else — KPI cards, Financial View table) — Seller
  // Central/Vendor Central individually never have a real CM2, so it's excluded from the slicer
  // entirely there rather than showing an option that would always plot as empty.
  // hideUnits: Amazon's All/SC/VC views don't want a Units line on this chart at all (confirmed
  // with the user) — removed from the picker entirely, not just unchecked by default.
  const availableMetrics = TREND_METRICS.filter(m => (m.axis !== 'pct' || (dailyPnL && dailyPnL.length > 0)) && (m.key !== 'cm2Pct' || showMarketing) && (m.key !== 'units' || !hideUnits))
  const [selectedKeys, setSelectedKeys] = useState(() => DEFAULT_METRIC_KEYS.filter(k => availableMetrics.some(m => m.key === k)))
  // PnLTrendCard stays mounted across the All/SC/VC toggle (same component instance, only props
  // change) — availableMetrics narrows when switching to SC/VC (CM2% drops out), so any
  // previously-selected key that's no longer valid must be dropped too, or it'd keep plotting a
  // "ghost" line/legend entry that isn't even in the dropdown anymore.
  useEffect(() => {
    setSelectedKeys(prev => prev.filter(k => availableMetrics.some(m => m.key === k)))
  }, [showMarketing, !!dailyPnL, hideUnits])
  const toggleMetric = key => setSelectedKeys(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])
  const selectAllMetrics = () => setSelectedKeys(availableMetrics.map(m => m.key))
  const clearAllMetrics = () => setSelectedKeys([])
  const selStyle = { fontSize: 11, padding: '3px 8px', borderRadius: 6, border: `1px solid ${C.border2}`, background: C.card, color: C.t1, outline: 'none', fontFamily: 'var(--font)', cursor: 'pointer' }

  // Several channels' `daily` arrays carry more than one row per calendar date — Flipkart
  // splits by fulfilment type (FBF/NON-FBF), Amazon SC by type (FBA/MFN), Offline by
  // subChannel — so a plain daily.map(...) here would hand Recharts TWO (or more) data points
  // at the same x-axis date, each showing only its own slice's revenue/units rather than the
  // day's true total. Confirmed live: Flipkart's July tooltip showed Net Revenue ₹0 on a day
  // with real Gross Revenue because the tooltip sampled whichever duplicate row's un-summed
  // slice happened to land there. Collapse to one row per date (summing every numeric field)
  // BEFORE merging in dailyPnL, so every channel's chart — not just the ones that happen not to
  // have a sub-dimension — gets a correct single point per date.
  const byDate = {}
  daily.forEach(d => {
    const key = d.date
    if (!byDate[key]) byDate[key] = { date: key }
    const row = byDate[key]
    Object.entries(d).forEach(([k, v]) => {
      if (typeof v === 'number') row[k] = (row[k] || 0) + v
      else if (row[k] === undefined) row[k] = v
    })
  })
  const dedupedDaily = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))

  const pnlByDate = {}
  ;(dailyPnL || []).forEach(d => { pnlByDate[d.date] = d })
  const merged = dedupedDaily.map(d => ({ ...d, ...(pnlByDate[d.date] || {}) }))

  const PCT_KEYS = ['returnPct', 'cogsPct', 'gmPct', 'sndPct', 'cm1Pct', 'cm2Pct']
  const grouped = (() => {
    if (groupBy === 'daily') return merged
    // Grouping %-based metrics by simple averaging across the days in each bucket — a weighted-
    // by-net average would be more precise, but daily granularity (the default for any range
    // under 2 weeks) already covers the common case exactly.
    const agg = {}
    const counts = {}
    merged.forEach(d => {
      const k = getGroupKey(d.date, groupBy)
      if (!agg[k]) {
        agg[k] = { date: k, rev: 0, excRev: 0, units: 0 }
        PCT_KEYS.forEach(pk => { agg[k][pk] = 0 })
        counts[k] = {}
        PCT_KEYS.forEach(pk => { counts[k][pk] = 0 })
      }
      agg[k].rev += d.rev || 0
      agg[k].excRev += d.excRev || 0
      agg[k].units += d.units || 0
      PCT_KEYS.forEach(pk => { if (d[pk] != null) { agg[k][pk] += d[pk]; counts[k][pk]++ } })
    })
    return Object.entries(agg).map(([k, v]) => {
      const out = { ...v }
      PCT_KEYS.forEach(pk => { out[pk] = counts[k][pk] > 0 ? v[pk] / counts[k][pk] : null })
      return out
    })
  })()

  const fmtTick = v => v >= 1e5 ? `${(v/1e5).toFixed(1)}L` : v >= 1e3 ? `${(v/1e3).toFixed(0)}k` : String(v)
  const gradId = grossGradId || 'trendGrossGrad'
  const selectedMetrics = TREND_METRICS.filter(m => selectedKeys.includes(m.key))
  const hasAxis = axis => selectedMetrics.some(m => m.axis === axis)

  const mobXTicks = (() => {
    const k = grouped.map(d => d.date)
    const n = k.length
    if (n <= 4) return k
    return [k[0], k[Math.floor(n / 3)], k[Math.floor(2 * n / 3)], k[n - 1]]
  })()

  const mobSelStyle = { ...selStyle, fontSize: 10, padding: '2px 4px' }

  return (
    <Card fill title={isMob ? 'Revenue Trend' : title} style={isMob ? { width: '100%' } : (boxHeight ? { height: boxHeight, width: '100%' } : undefined)} action={
      <div style={{ display: 'flex', gap: isMob ? 4 : 6 }}>
        <MetricPicker options={availableMetrics} selected={selectedKeys} onToggle={toggleMetric} onSelectAll={selectAllMetrics} onClearAll={clearAllMetrics} compact={isMob} />
        <select value={groupBy} onChange={e => setGroupBy(e.target.value)} style={isMob ? mobSelStyle : selStyle}>
          {GROUP_OPTS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </div>
    }>
      {selectedMetrics.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: C.t3, fontSize: 12 }}>Select at least one metric to plot</div>
      ) : (
      <div style={isMob ? { margin: '0 -28px' } : {}}>
      <ResponsiveContainer width="100%" height={isMob ? 220 : '100%'} minHeight={220}>
        <ComposedChart data={grouped} margin={{ top: 4, right: isMob ? 44 : 40, bottom: 0, left: isMob ? 44 : 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={grossColor} stopOpacity={0.2} /><stop offset="95%" stopColor={grossColor} stopOpacity={0} /></linearGradient>
            <linearGradient id={gradId + '_net'} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#0D9E68" stopOpacity={0.1} /><stop offset="95%" stopColor="#0D9E68" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.t3 }} tickFormatter={d => d?.slice(5)} ticks={isMob ? mobXTicks : undefined} height={isMob ? 24 : 20} />
          {hasAxis('rev') && <YAxis yAxisId="rev" tick={{ fontSize: 10, fill: C.t3 }} tickFormatter={fmtTick} width={55} hide={isMob} />}
          {hasAxis('units') && <YAxis yAxisId="units" orientation="right" tick={{ fontSize: 10, fill: '#2E74CC' }} tickFormatter={v => fmtN(v)} width={36} hide={isMob} />}
          {hasAxis('pct') && <YAxis yAxisId="pct" orientation="right" tick={{ fontSize: 10, fill: '#9B56B6' }} tickFormatter={v => `${v.toFixed(0)}%`} width={40} hide={isMob || hasAxis('units')} />}
          <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
            <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: '7px 11px', fontSize: 11 }}>
              <div style={{ fontWeight: 700, marginBottom: 4, color: C.t2 }}>{label?.slice(5) || label}</div>
              {payload.map(p => (
                <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: p.color, display: 'inline-block', flexShrink: 0 }} />
                  <span style={{ color: C.t2 }}>{p.name}: {p.name === 'Units' ? fmtN(p.value) : p.name.endsWith('%') ? (p.value != null ? `${p.value.toFixed(1)}%` : '—') : fmt(p.value)}</span>
                </div>
              ))}
            </div>
          ) : null} />
          {!isMob && <Legend {...chartLegendProps({ fontSize: 11 })} />}
          {selectedMetrics.map(m => m.isArea ? (
            <Area key={m.key} yAxisId={m.axis} type="monotone" dataKey={m.key} name={m.label}
              stroke={m.color || grossColor} fill={`url(#${m.key === 'rev' ? gradId : gradId + '_net'})`}
              strokeWidth={2} dot={false} strokeDasharray={isMob ? undefined : m.dash} />
          ) : (
            <Line key={m.key} yAxisId={m.axis} type="monotone" dataKey={m.key} name={m.label}
              stroke={m.color} strokeWidth={2} dot={false} strokeDasharray={isMob ? undefined : m.dash} connectNulls />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
      </div>
      )}
      {isMob && selectedMetrics.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', marginTop: 10, justifyContent: 'center' }}>
          {selectedMetrics.map(m => (
            <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.t2 }}>
              <span style={{ width: 10, height: 3, background: m.color || grossColor, display: 'inline-block', borderRadius: 2 }} />
              {m.label}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// One channel's PnL subtab: KPI row → Trend chart → Financial View table. Same layout order
// the user asked for ("firstly the KPIs then trend then financial view table"), same visual
// chrome as the Sales tab (KPICard, TrendAnalysisCard, C palette) so PnL reads as part of the
// same product, not a bolted-on new design.
// kpiSummary: optional {net, cogs, gm, snd, cm1, spend, cm2, roas, cogsPct, gmPct, sndPct,
// cm1Pct, spendPct, cm2Pct} — whole-range ₹ amounts + %-of-Net-Revenue (same numbers the
// Financial View table's Total row computes), surfaced as KPI cards. Only Amazon populates this
// today (Seller Central, Vendor Central, and the combined "All" view). Two tiers: any channel
// with kpiSummary gets the 7-card P&L walkthrough (Gross → Net → Returns → COGS → GM → SnD →
// CM1); showMarketing (true only on the combined "All" SC+VC view, since marketing spend is only
// mapped there) additionally appends Mktg Spend/ROAS/CM2 — Seller Central/Vendor Central
// individually stop at CM1, per the same channel-scoping the Financial View table already uses.
// Every other (non-Amazon) channel has no kpiSummary at all and falls through to the original
// simpler 5-card row (Gross/Net/Returns/Orders/AOV-ASP), unchanged.
// dailyPnL: optional day-wise series (see api/bq.js amzSC.dailyPnLBySku/amzVCMatrix.dailyPnLBySku)
// that adds SnD%/GM%/CM1% lines to the trend chart — both currently only populated for Amazon.
export default function PnLChannelTab({ title, note, gross, net, units, orders, returnRev, prevGross, prevReturnRev, prevOrders, subCatData, skuData, adSpendMap, sndBySku, daily, dailyPnL, kpiSummary, prevSummary, grossOfTotalPct, grossColor = C.acc, gradId = 'pnlGrossGrad', showMarketing = true, noReturnAccent = false, includeUnmatched = false, mobilityNetBySubCat = {}, netScale = 1, hideTrendUnits = false, cogsMonthlyMap, startDate, endDate, hasReturnBreakdown = true, inProgress = null, returnsNotCaptured = false, spendAllocated = false, estimatedDays = 0, creditNotesStep = false, creditNote = null, marginInfo = null, tab, onSimulate, simulateLabel, mobileLayout = false, mobileExtras = null, offlinePnl = null, offlineSubRows = null }) {
  const isMob = useIsMobile()
  // Margin watchlist / matrix / biggest fixes (PNL_MASTER_PLAN.md Part B §3): read the Financial View's
  // own rows, so every % here is the table's. The rules are off on In-progress tabs (no new
  // calculations there); the rows still feed the mobile Financial view list, as the laptop table.
  const fvRows = useMemo(() => (buildFinancialRows({ subCatData, skuData, adSpendMap: adSpendMap || {}, sndBySku, mobilityNetBySubCat, netScale, cogsMonthlyMap, startDate, endDate, offlineOverride: tab === 'offline' }).allRows),
    [subCatData, skuData, adSpendMap, sndBySku, mobilityNetBySubCat, netScale, cogsMonthlyMap, startDate, endDate, tab])
  const prevStatusM = prevSummary?.status || 'off'
  const margin = useMarginRules({
    rows: fvRows, tab: inProgress ? null : tab,
    avail: { cm1: kpiSummary?.cm1 != null, cogs: kpiSummary?.cogs != null, ret: !returnsNotCaptured, spend: showMarketing && !spendAllocated && adSpendMap != null },
    prevRows: prevStatusM === 'ready' ? prevSummary.rows || null : null,
  })
  // ASP / Returns-up rules wait for the previous period: keep their place while it loads
  const pendingPrev = margin && prevStatusM === 'loading' ? [`ASP down > ${margin.bars.aspDrop}%`, ...(margin.bars.retUp != null && !returnsNotCaptured ? [`Returns up > ${margin.bars.retUp} pts`] : [])] : []
  const [activeRule, setActiveRule] = useState(null)
  const [highlightKey, setHighlightKey] = useState(null)
  // 'needs' = the watchlist header's "need action" list (2+ rules or loss), filtered like a rule tile
  const needsRule = margin?.needsAction?.length ? { id: 'needs', name: 'Needs action (2+ rules or loss)', items: margin.needsAction, count: margin.needsAction.length } : null
  const activeRuleObj = (activeRule === 'needs' ? needsRule : margin?.rules.find(r => r.id === activeRule && r.count > 0)) || null
  const flagFilter = activeRuleObj ? { id: activeRuleObj.id, name: activeRuleObj.name, keys: new Set(activeRuleObj.items.map(x => x.key)) } : null
  const cm1Rule = margin?.rules.find(r => r.id === 'cm1') || null
  const fvRef = useRef(null)
  const selectProduct = key => { setActiveRule(null); setHighlightKey(key); fvRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  const returnPct = pct(returnRev, gross)
  const aov = orders > 0 ? gross / orders : 0
  const asp = units > 0 ? gross / units : 0
  const fmtPctSub = v => v != null ? `${v.toFixed(1)}%` : '—'
  // Part of the period is an estimate with no product detail (Flipkart/Myntra late reports): Net
  // Revenue includes it, the margin lines are measured on the actual (product-level) net only.
  const actualNet = estimatedDays > 0 && kpiSummary?.actualNet != null && kpiSummary.actualNet < net ? kpiSummary.actualNet : null
  const onNet = actualNet != null ? ' on actual net' : ''
  const netSub = actualNet != null
    ? `incl. ${fmt(net - actualNet)} estimated (${estimatedDays} day${estimatedDays === 1 ? '' : 's'}, no product detail)`
    : null
  const negAccent = v => v != null && v < 0 ? '#7A1A1A' : undefined

  // vs-prior-period delta badges — same shell/colors as Sales' KPI badges (chgBadge pattern in
  // App.jsx): green/up for a good move, red/down for a bad one, invert=true flips that (used for
  // Returns/COGS/SnD/Mktg Spend, where a DECREASE is the good direction).
  //
  // Every ▲/▼ is a real comparison (fix/pnl-data item 1): Gross and Orders use the payload's own
  // previous-period totals; every other line comes from prevSummary — the identical calculation run
  // on the previous period's payload (PnLPage.jsx). Until it arrives, or if it fails or a value
  // doesn't exist there, the card shows a grey "—" instead (all-or-none per card). The old version
  // estimated these as (this period's ratio × last period's ex-GST revenue), so every cost line
  // moved by exactly the same % and ROAS by 0.0%.
  const deltaBadge = (cur, prev, invert = false) => {
    if (prev == null || !(prev > 0)) return null
    const chg = (cur - prev) / prev * 100
    const isGood = invert ? chg < 0 : chg >= 0
    return <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: isGood ? C.green.bg : C.red.bg, color: isGood ? C.green.tx : C.red.tx, flexShrink: 0 }}>{chg >= 0 ? '▲' : '▼'} {Math.abs(chg).toFixed(1)}%</span>
  }
  const noDelta = title => <span title={title} style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: C.bg, color: C.t3, flexShrink: 0 }}>—</span>
  const prevStatus = prevSummary?.status || 'off'
  const prevBadge = (cur, key, invert = false) => {
    if (prevStatus === 'off' || cur == null) return null
    if (prevStatus === 'loading') return noDelta('Loading the previous period…')
    if (prevStatus === 'error') return noDelta('Previous period couldn\'t be loaded')
    return deltaBadge(cur, prevSummary[key], invert) || noDelta('No previous-period value to compare')
  }

  const grossBadge = deltaBadge(gross, prevGross)
  const netBadge = prevBadge(net, 'net')
  const returnBadge = prevBadge(returnRev, 'returnRev', true)
  const cogsBadge = prevBadge(kpiSummary?.cogs, 'cogs', true)
  const gmBadge = prevBadge(kpiSummary?.gm, 'gm')
  const sndBadge = prevBadge(kpiSummary?.snd, 'snd', true)
  const cm1Badge = prevBadge(kpiSummary?.cm1, 'cm1')
  const spendBadge = prevBadge(kpiSummary?.spend, 'spend', true)
  const roasBadge = prevBadge(kpiSummary?.roas, 'roas')
  const cm2Badge = prevBadge(kpiSummary?.cm2, 'cm2')
  const ordersBadge = deltaBadge(orders, prevOrders)

  const dailyArr = daily || []
  const revSpark = dailyArr.map(d => d.rev || 0)
  const netSpark = dailyArr.map(d => d.excRev || 0)
  const unitsSpark = dailyArr.map(d => d.units || 0)
  const returnSpark = gross > 0 ? dailyArr.map(d => (d.rev || 0) * (returnRev / gross)) : revSpark
  const cogsSpark = kpiSummary?.cogs != null && net > 0 ? dailyArr.map(d => (d.excRev || 0) * (kpiSummary.cogs / net)) : revSpark
  const gmSpark = kpiSummary?.gm != null && net > 0 ? dailyArr.map(d => (d.excRev || 0) * (kpiSummary.gm / net)) : revSpark
  const sndSpark = kpiSummary?.snd != null && net > 0 ? dailyArr.map(d => (d.excRev || 0) * (kpiSummary.snd / net)) : revSpark
  const cm1Spark = kpiSummary?.cm1 != null && net > 0 ? dailyArr.map(d => (d.excRev || 0) * (kpiSummary.cm1 / net)) : revSpark
  const spendSpark = kpiSummary?.spend != null && net > 0 ? dailyArr.map(d => (d.excRev || 0) * (kpiSummary.spend / net)) : revSpark
  const cm2Spark = kpiSummary?.cm2 != null && net > 0 ? dailyArr.map(d => (d.excRev || 0) * (kpiSummary.cm2 / net)) : revSpark

  const mobKpisWithSummary = [
    { label: 'Gross Revenue', value: fmt(gross), spark: revSpark },
    { label: 'Returns', value: returnsNotCaptured ? NOT_AVAILABLE : fmt(returnRev), spark: returnSpark, accent: !returnsNotCaptured && !noReturnAccent && parseFloat(returnPct) > 15 ? '#7A1A1A' : undefined },
    { label: 'Net Revenue', value: fmt(net), spark: netSpark },
    { label: 'COGS', value: kpiSummary?.cogs != null ? fmt(kpiSummary.cogs) : NOT_AVAILABLE, spark: cogsSpark },
    { label: 'Gross Margin', value: kpiSummary?.gm != null ? fmt(kpiSummary.gm) : NOT_AVAILABLE, spark: gmSpark },
    { label: 'SnD Cost', value: kpiSummary?.snd != null ? fmt(kpiSummary.snd) : NOT_AVAILABLE, spark: sndSpark },
    { label: 'CM1', value: kpiSummary?.cm1 != null ? fmt(kpiSummary.cm1) : NOT_AVAILABLE, spark: cm1Spark, accent: negAccent(kpiSummary?.cm1) },
    ...(showMarketing ? [
      { label: spendAllocated ? 'Mktg (allocated)' : 'Mktg Spend', value: kpiSummary?.spend != null ? fmt(kpiSummary.spend) : NOT_AVAILABLE, spark: spendSpark },
      ...(spendAllocated ? [] : [{ label: 'ROAS', value: kpiSummary?.roas != null ? `${kpiSummary.roas.toFixed(2)}x` : NOT_AVAILABLE, spark: revSpark, accent: kpiSummary?.roas != null ? (kpiSummary.roas >= 2 ? '#0D9E68' : kpiSummary.roas >= 1 ? '#D97706' : '#B91C1C') : undefined }]),
      { label: 'CM2', value: kpiSummary?.cm2 != null ? fmt(kpiSummary.cm2) : NOT_AVAILABLE, spark: cm2Spark, accent: negAccent(kpiSummary?.cm2) },
    ] : []),
  ]
  const mobKpisSimple = [
    { label: 'Gross Revenue', value: fmt(gross), spark: revSpark },
    { label: 'Net Revenue', value: fmt(net), spark: netSpark },
    { label: 'Returns', value: fmt(returnRev), spark: returnSpark, accent: parseFloat(returnPct) > 15 ? '#7A1A1A' : undefined },
    { label: 'Orders', value: fmtN(orders), spark: unitsSpark },
    { label: 'AOV / ASP', value: `₹${Math.round(aov).toLocaleString('en-IN')}`, spark: revSpark },
  ]

  // Hero card: same shell as the Sales tab's Gross Revenue hero (gold wash, big value, daily-avg
  // pill, sparkline, vs-prior delta badge). Unlike Sales this has no dashed "prev" overlay on the
  // sparkline itself — only a day-level current-period series is available here.
  const nDays = dailyArr.length || 1
  const heroSpark = dailyArr.map(d => ({ cur: d.rev || 0 }))
  const heroSub = grossOfTotalPct != null
    ? `${fmtN(units)} units · ${grossOfTotalPct.toFixed(1)}% of total`
    : `${fmtN(units)} units${note ? ` · ${note}` : ''}`

  if (mobileLayout && mobileExtras) {
    return (
      <PnLMobileView tab={tab} title={title} {...mobileExtras} start={startDate} end={endDate} gross={gross} net={net} units={units} orders={orders} returnRev={returnRev} prevGross={prevGross}
        creditNote={creditNote} creditNotesStep={creditNotesStep} estimatedDays={estimatedDays}
        daily={daily} dailyPnL={dailyPnL} kpiSummary={kpiSummary} prevSummary={prevSummary} showMarketing={showMarketing} spendAllocated={spendAllocated}
        returnsNotCaptured={returnsNotCaptured} inProgress={inProgress} actualNet={actualNet} margin={margin} fvRows={fvRows}
        adSpendReal={showMarketing && !spendAllocated && adSpendMap != null} onSimulate={onSimulate} simulateLabel={simulateLabel}
        offlinePnl={offlinePnl} offlineSubRows={offlineSubRows} />
    )
  }

  const heroCard = (
    <div className="kpi-card sales-kpi-hero" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '16px 18px', background: `linear-gradient(135deg, ${C.acl}66 0%, ${C.card} 60%)` }}>
      <div className="kpi-label" style={{ fontSize: 11 }}>Gross Revenue Inc GST</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'nowrap', gap: 6 }}>
        <div className="kpi-value" style={{ fontSize: 32, fontWeight: 800, whiteSpace: 'nowrap' }}>{fmt(gross)}</div>
        {grossBadge}
      </div>
      <div className="kpi-sub" style={{ fontSize: 13 }}>{heroSub}</div>
      <div style={{ height: 30, flexShrink: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={heroSpark} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <defs><linearGradient id={`${gradId}Hero`} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={C.acc} stopOpacity={0.25} /><stop offset="95%" stopColor={C.acc} stopOpacity={0} /></linearGradient></defs>
            <Area type="monotone" dataKey="cur" name="Gross Revenue" stroke={C.acc} strokeWidth={2} fill={`url(#${gradId}Hero)`} dot={false} connectNulls />
            <Tooltip content={({ active, payload }) => active && payload?.length ? <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, padding: '4px 8px', fontSize: 10 }}>{fmt(payload[0].value)}</div> : null} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {inProgress && (
        <div role="note" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, background: C.card, border: `1px solid ${C.border}`, fontSize: 12.5, color: C.t2 }}>
          <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: '#B45309', border: '1px solid #B45309', borderRadius: 999, padding: '1px 8px' }}>In progress</span>
          <span>{inProgress}</span>
        </div>
      )}
      {isMob && (
        <div className="ads-kpi-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(kpiSummary ? mobKpisWithSummary : mobKpisSimple).map(k => (
            <PnLSparkKpiCard key={k.label} label={k.label} value={k.value} sparkData={k.spark} accent={k.accent} />
          ))}
        </div>
      )}
      {kpiSummary ? (
        <div className={isMob ? 'mob-hidden' : ''} style={{ display: 'grid', gridTemplateColumns: '1.2fr 5fr', gap: 10, alignItems: 'stretch' }}>
          {heroCard}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.ceil((showMarketing ? (spendAllocated ? 8 : 9) : 7) / 2)},1fr)`, gridTemplateRows: 'repeat(2,1fr)', gap: 10, alignItems: 'stretch' }}>
            {!showMarketing && <KPICard label="ASP" value={`₹${Math.round(asp).toLocaleString('en-IN')}`} sub="ASP Inc GST" plain />}
            <KPICard label="Net Revenue" value={fmt(net)} sub={returnsNotCaptured ? '= Gross ex GST (returns not captured)' : netSub ? netSub : gross > 0 ? `${(net / gross * 100).toFixed(1)}% of gross` : undefined} badge={netBadge} plain />
            {returnsNotCaptured
              ? <KPICard label="Returns" value={NOT_AVAILABLE} sub="Not captured for this channel" plain />
              : <KPICard label="Returns" value={fmt(returnRev)} sub={`${returnPct} of Gross`} accent={!noReturnAccent && parseFloat(returnPct) > 15 ? '#7A1A1A' : undefined} badge={returnBadge} plain />}
            <KPICard label="COGS" value={kpiSummary.cogs != null ? fmt(kpiSummary.cogs) : NOT_AVAILABLE} sub={kpiSummary.cogs != null ? `${fmtPctSub(kpiSummary.cogsPct)} of ${onNet ? 'actual net' : 'Net Rev'}` : undefined} badge={cogsBadge} plain />
            <KPICard label={marginInfo ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>Gross Margin<InfoPopover title="Credit notes" text={marginInfo} style={{ width: 20, height: 20, margin: '-4px 0' }} /></span> : 'Gross Margin'} value={kpiSummary.gm != null ? fmt(kpiSummary.gm) : NOT_AVAILABLE} sub={kpiSummary.gm != null ? `GM% ${fmtPctSub(kpiSummary.gmPct)}${kpiSummary.gmPct != null ? onNet : ''}` : undefined} badge={gmBadge} plain />
            <KPICard label="SnD Cost" value={kpiSummary.snd != null ? fmt(kpiSummary.snd) : NOT_AVAILABLE} sub={kpiSummary.snd != null ? `${fmtPctSub(kpiSummary.sndPct)} of ${onNet && kpiSummary.sndPct != null ? 'actual net' : 'Net Rev'}` : undefined} badge={sndBadge} plain />
            <KPICard label={marginInfo ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>CM1<InfoPopover title="Credit notes" text={marginInfo} style={{ width: 20, height: 20, margin: '-4px 0' }} /></span> : 'CM1'} value={kpiSummary.cm1 != null ? fmt(kpiSummary.cm1) : NOT_AVAILABLE} sub={kpiSummary.cm1 != null ? `CM1% ${fmtPctSub(kpiSummary.cm1Pct)}${kpiSummary.cm1Pct != null ? onNet : ''}` : undefined} accent={negAccent(kpiSummary.cm1)} badge={cm1Badge} plain />
            {showMarketing && <>
              <KPICard label={spendAllocated ? 'Mktg (allocated 1.5% of Net)' : 'Mktg Spend'} value={kpiSummary.spend != null ? fmt(kpiSummary.spend) : NOT_AVAILABLE} sub={kpiSummary.spend != null ? `${fmtPctSub(kpiSummary.spendPct)} of Net Rev` : 'No ad spend source'} badge={spendBadge} plain />
              {!spendAllocated && <KPICard label="ROAS" value={kpiSummary.roas != null ? `${kpiSummary.roas.toFixed(2)}x` : NOT_AVAILABLE} sub={kpiSummary.roas != null ? 'Gross Rev (Ex GST) / Spend' : undefined} accent={kpiSummary.roas != null ? (kpiSummary.roas >= 2 ? '#0D9E68' : kpiSummary.roas >= 1 ? '#D97706' : '#B91C1C') : undefined} badge={roasBadge} plain />}
              <KPICard label="CM2" value={kpiSummary.cm2 != null ? fmt(kpiSummary.cm2) : NOT_AVAILABLE} sub={kpiSummary.cm2 != null ? `CM2% ${fmtPctSub(kpiSummary.cm2Pct)}${kpiSummary.cm2Pct != null ? onNet : ''}` : undefined} accent={negAccent(kpiSummary.cm2)} badge={cm2Badge} plain />
            </>}
          </div>
        </div>
      ) : (
        <div className={isMob ? 'mob-hidden' : ''} style={{ display: 'grid', gridTemplateColumns: '1.2fr 5fr', gap: 10, alignItems: 'stretch' }}>
          {heroCard}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, alignItems: 'stretch' }}>
            <KPICard label="Net Revenue" value={fmt(net)} sub={gross > 0 ? `${(net / gross * 100).toFixed(1)}% of gross` : undefined} badge={netBadge} plain />
            <KPICard label="Returns" value={fmt(returnRev)} sub={`${returnPct} of gross`} accent={parseFloat(returnPct) > 15 ? '#7A1A1A' : undefined} badge={returnBadge} plain />
            <KPICard label="Orders" value={fmtN(orders)} sub={`${fmtN(units)} units`} badge={ordersBadge} plain />
            <KPICard label="AOV / ASP" value={`₹${Math.round(aov).toLocaleString('en-IN')}`} sub={`ASP ₹${Math.round(asp).toLocaleString('en-IN')}`} plain />
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 14, alignItems: 'stretch', flexWrap: 'wrap' }}>
        <div style={{ flex: '2 1 480px', display: 'flex' }}>
          <PnLTrendCard title={`${title}${note ? ` · ${note}` : ''} — Revenue Trend`} daily={daily} dailyPnL={dailyPnL} grossColor={grossColor} grossGradId={gradId} boxHeight={300} showMarketing={showMarketing} hideUnits={hideTrendUnits} />
        </div>
        <div style={{ flex: '1 1 260px', display: 'flex' }}>
          <PnLWaterfallCard gross={gross} net={net} gm={kpiSummary.gm} cm1={kpiSummary.cm1} cm2={kpiSummary.cm2} showMarketing={showMarketing} actualNet={actualNet}
            pcts={{ gm: kpiSummary.gmPct, cm1: kpiSummary.cm1Pct, cm2: kpiSummary.cm2Pct }} creditNotes={creditNotesStep ? returnRev : null} marginInfo={marginInfo} />
        </div>
      </div>
      {margin && !isMob && (
        <WatchlistCard result={margin} channel={title} activeRule={activeRuleObj?.id || null} onRule={id => { setHighlightKey(null); setActiveRule(id) }} pendingPrev={pendingPrev} />
      )}
      {margin && cm1Rule && !isMob && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,3fr) minmax(0,2fr)', gap: 14 }}>
          <div className="kpi-card" style={{ padding: '14px 16px' }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: C.t1, marginBottom: 6 }}>Margin matrix <span style={{ fontWeight: 400, fontSize: 12, color: C.t3 }}>· revenue vs CM1 % · click a dot to find it in the table</span></div>
            <MarginMatrix rows={fvRows.filter(r => margin.derived[`${r.cat}::${r.sc}`]?.material)} bar={margin.bars.cm1} onSelect={selectProduct} />
          </div>
          <div className="kpi-card" style={{ padding: '14px 16px' }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: C.t1, marginBottom: 2 }}>Biggest fixes</div>
            <div style={{ fontSize: 12, color: C.t3, marginBottom: 4 }}>₹ CM1 below the {margin.bars.cm1}% bar, largest first</div>
            <BiggestFixes items={cm1Rule.items} bar={margin.bars.cm1} onSimulate={onSimulate} />
          </div>
        </div>
      )}
      <div ref={fvRef} style={{ scrollMarginTop: 80 }} />
      <PnLFinancialTable subCatData={subCatData} skuData={skuData} adSpendMap={adSpendMap} sndBySku={sndBySku} title={`Financial View · ${title}${note ? ` · ${note}` : ''}`} showMarketing={showMarketing} includeUnmatched={includeUnmatched} mobilityNetBySubCat={mobilityNetBySubCat} netScale={netScale} cogsMonthlyMap={cogsMonthlyMap} startDate={startDate} endDate={endDate} hasReturnBreakdown={hasReturnBreakdown} spendAllocated={spendAllocated} headerInfo={marginInfo} offlineOverride={tab === 'offline'}
        margin={margin} flagFilter={flagFilter} onClearFlag={() => setActiveRule(null)} onSimulate={onSimulate} simulateLabel={simulateLabel} highlightKey={highlightKey} />
    </div>
  )
}
