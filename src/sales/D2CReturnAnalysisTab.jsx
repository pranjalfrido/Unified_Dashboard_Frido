import { useState, useEffect, useRef, useMemo, Fragment, useCallback } from 'react'
import { C, fmt, fmtN, exportCSV } from '../utils.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { useReturnAnalysis, groupReturnTrend, exportExchangeCsv, immatureSince, maturityText, sizeSwapPct, REASON_KINDS, reasonsFor, reasonProducts } from './returnAnalysisData.js'
import ReturnAnalysisMobile from './ReturnAnalysisMobile.jsx'
import {
  Card, QtyRevToggle, SmallDropdown, returnBadge, ReturnBreakdownTable, useSortableTable,
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar, chartLegendProps } from '../components.jsx'

// Stat tile per the dataviz skill's contract: label (sentence case, no colon) · value (semibold,
// proportional figures — never tabular-nums on a standalone number) · delta (signed, colored by
// direction). A 3px color bar on the left edge is the ONLY color the tile carries on its own
// chrome — it identifies which chart line this number belongs to without putting color on the
// text itself (text stays in ink tokens per marks-and-anatomy.md's "text never wears the data
// color" rule). No card border/fill — these sit directly on the trend card's own surface.
function TrendStatTile({ label, value, badge, color }) {
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, minWidth: 0 }}>
      <div style={{ width: 3, borderRadius: 2, background: color, flexShrink: 0, alignSelf: 'stretch' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 11, color: C.t3, whiteSpace: 'nowrap' }}>{label}</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'nowrap', overflow: 'hidden' }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: C.t1, letterSpacing: '-.01em', whiteSpace: 'nowrap' }}>{value}</span>
          <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{badge}</span>
        </div>
      </div>
    </div>
  )
}

// Return-metrics trend chart — single ComposedChart, dual y-axis: left = Revenue (₹), right =
// the 5 return-rate lines (%) — same pairing convention as D2C Overview's own "Revenue & Returns
// Trend" chart (App.jsx ~line 6008-6050).
// end: the range end — a one-line maturity note under the tiles when it falls in the last 14 days
// (RETURN_ANALYSIS_MOBILE_PROMPT §4a, the existing Provisional Return % window).
function ReturnTrendChart({ kpis, dailyTrend, end }) {
  const [groupBy, setGroupBy] = useState('daily')
  const raw = (dailyTrend || []).map(d => ({ date: d.date, revenue: d.revenue, cancelPct: d.cancelPct, rtoPct: d.rtoPct, cirPct: d.cirPct, exchangePct: d.exchangePct, totalReturnPct: d.totalReturnPct }))
  const grouped = useMemo(() => groupReturnTrend(raw, groupBy), [raw, groupBy])
  const xFmt = d => groupBy === 'daily' ? d?.slice(5) : groupBy === 'monthly' ? d?.slice(0, 7) : d

  const revChg = kpis && kpis.prevTotalRevenue > 0 ? ((kpis.totalRevenue - kpis.prevTotalRevenue) / kpis.prevTotalRevenue * 100) : null

  return (
    <Card title="Return Metrics Trend" style={{ height: 420, display: 'flex', flexDirection: 'column' }} action={
      <SmallDropdown value={groupBy} onChange={setGroupBy} options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]}
        triggerStyle={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 6, border: `1px solid ${C.border2}`, background: C.card, color: C.t1, cursor: 'pointer' }} />
    }>
      {kpis && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 14, marginBottom: 14, paddingBottom: 14, borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
          <TrendStatTile label="Revenue" value={fmt(kpis.totalRevenue)} color={C.border2}
            badge={revChg !== null && <span style={{ fontSize: 10, fontWeight: 700, color: revChg >= 0 ? C.green.tx : C.red.tx }}>{revChg >= 0 ? '▲' : '▼'} {Math.abs(revChg).toFixed(1)}%</span>} />
          <TrendStatTile label="Return %" value={`${kpis.returnPct.toFixed(1)}%`} color={C.border2} badge={returnBadge(kpis.returnPct, kpis.prevReturnPct)} />
          <TrendStatTile label="Cancel %" value={`${kpis.cancelPct.toFixed(1)}%`} color={C.border2} badge={returnBadge(kpis.cancelPct, kpis.prevCancelPct)} />
          <TrendStatTile label="RTO %" value={`${kpis.rtoPct.toFixed(1)}%`} color={C.border2} badge={returnBadge(kpis.rtoPct, kpis.prevRtoPct)} />
          <TrendStatTile label="CIR %" value={`${kpis.cirPct.toFixed(1)}%`} color={C.border2} badge={returnBadge(kpis.cirPct, kpis.prevCirPct)} />
          <TrendStatTile label="Exchange %" value={`${kpis.exchangePct.toFixed(1)}%`} color={C.border2} badge={returnBadge(kpis.exchangePct, kpis.prevExchangePct)} />
        </div>
      )}
      {immatureSince(end) && <div style={{ fontSize: 11.5, color: C.t3, margin: '-6px 0 8px', flexShrink: 0 }}>ⓘ {maturityText(immatureSince(end))}</div>}
      <div style={{ flex: 1, minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%" minHeight={240}>
          <ComposedChart data={grouped} margin={{ top: 4, right: 20, bottom: 4, left: 0 }}>
            <defs>
              <linearGradient id="raRevGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={C.acm} stopOpacity={0.22} />
                <stop offset="95%" stopColor={C.acm} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 10, fill: C.t3 }} tickFormatter={xFmt} />
            <YAxis yAxisId="rev" tick={{ fontSize: 10, fill: C.t3 }} tickFormatter={v => fmt(v)} width={54} />
            <YAxis yAxisId="pct" orientation="right" tick={{ fontSize: 10, fill: C.t3 }} tickFormatter={v => `${v.toFixed(1)}%`} width={40} />
            <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
              <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: '7px 11px', fontSize: 11 }}>
                <div style={{ fontWeight: 700, marginBottom: 4, color: C.t1 }}>{xFmt(label)}</div>
                {payload.map(p => (
                  <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: p.color, display: 'inline-block', flexShrink: 0 }} />
                    <span style={{ color: C.t2 }}>{p.name}: {p.dataKey === 'revenue' ? fmt(p.value) : `${Number(p.value).toFixed(1)}%`}</span>
                  </div>
                ))}
              </div>
            ) : null} />
            <Legend {...chartLegendProps({ fontSize: 11 })} />
            <Area yAxisId="rev" type="monotone" dataKey="revenue" name="Revenue" stroke={C.acm} fill="url(#raRevGrad)" strokeWidth={2} dot={false} />
            <Line yAxisId="pct" type="monotone" dataKey="totalReturnPct" name="Return % (Overall)" stroke="#E24B4A" strokeWidth={2} dot={false} />
            <Line yAxisId="pct" type="monotone" dataKey="cancelPct" name="Cancellation %" stroke="#B91C1C" strokeWidth={1.5} dot={false} strokeDasharray="6 2" />
            <Line yAxisId="pct" type="monotone" dataKey="rtoPct" name="RTO %" stroke="#CC8A00" strokeWidth={1.5} dot={false} />
            <Line yAxisId="pct" type="monotone" dataKey="cirPct" name="CIR %" stroke="#2E74CC" strokeWidth={1.5} dot={false} strokeDasharray="3 2" />
            <Line yAxisId="pct" type="monotone" dataKey="exchangePct" name="Exchange %" stroke="#9B59B6" strokeWidth={1.5} dot={false} strokeDasharray="3 2" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

// Ranked list of all products by revenue lost to returns — modeled on CategoryRevenueCard's HBar
// row list (components.jsx). Uniform styling top to bottom (no top-3 accent) since a search box
// lets the reader find any product directly — the accent added visual noise without adding
// information a plain rank number + sorted order didn't already convey.
function TopReturnedProductsCard({ topProducts, paymentTypeOpts, paymentType, setPaymentType, basis, setBasis }) {
  const [search, setSearch] = useState('')
  const allRows = topProducts || []
  const rows = search ? allRows.filter(r => r.subCategory.toLowerCase().includes(search.toLowerCase()) || r.category.toLowerCase().includes(search.toLowerCase())) : allRows
  const maxVal = Math.max(...allRows.map(r => basis === 'qty' ? r.returnQtyLost : r.returnRevLost), 1)
  return (
    <Card fill title="Top Products · High Returns" titleNoWrap style={{ height: 420 }} action={
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <SmallDropdown value={paymentType} onChange={setPaymentType} options={[['', 'Payment Type'], ...paymentTypeOpts.map(p => [p, p])]}
          triggerStyle={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 6, border: `1px solid ${C.border2}`, background: C.card, color: C.t1, cursor: 'pointer' }} />
        <QtyRevToggle value={basis} onChange={setBasis} />
      </div>
    }>
      <div style={{ height: '100%', overflowY: 'auto' }}>
        {rows.length === 0 && <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '20px 0' }}>No return data</div>}
        {rows.map((r, i) => {
          const val = basis === 'qty' ? r.returnQtyLost : r.returnRevLost
          return (
            <div key={`${r.category}::${r.subCategory}`} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 6px', borderBottom: i < rows.length - 1 ? `1px solid ${C.border}` : 'none' }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9.5, fontWeight: 700, background: C.bg, color: C.t2 }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: C.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.subCategory}>{r.subCategory}</div>
                <div style={{ fontSize: 10, color: C.t3 }}>{r.category} · {r.returnPct.toFixed(1)}% of gross rev</div>
              </div>
              <div className="hb-track" style={{ width: 60, flexShrink: 0 }}><div className="hb-fill" style={{ width: `${(val / maxVal) * 100}%`, background: C.acc }} /></div>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, fontFamily: 'var(--mono)', flexShrink: 0, minWidth: 62, textAlign: 'right' }}>{basis === 'qty' ? `${fmtN(val)} units` : fmt(val)}</span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}


// Payment Type-wise Return Breakdown, transposed — payment types (Prepaid/COD/PPCOD) run across
// as columns, metrics (Revenue/Cancel%/RTO%/CIR%/Exchange%/Total Return%) run down as rows. Only
// 2-4 payment types typically exist, so this reads better as a compact metric-by-type grid than
// ReturnBreakdownTable's default many-rows/fixed-columns shape — a dedicated small table instead
// of forcing that generic component to transpose.
function PaymentTypeTransposedTable({ paymentTypeTable, basis, setBasis }) {
  const rows = useMemo(() => paymentTypeTable || [], [paymentTypeTable])
  const pctSuffix = basis === 'qty' ? 'PctQty' : 'Pct'
  const RED_THRESH = { cancelPct: 3, rtoPct: 9, cirPct: 9, exchangePct: 6, totalReturnPct: 20 }

  // Blended "Overall" column — weighted by each payment type's own revenue/qty (basis-dependent
  // denominator), not a plain average of the per-type percentages, so it reconciles with the
  // page's own Return %/Cancel %/etc. KPIs the same way a DAX measure would re-aggregate.
  const overall = useMemo(() => {
    const denomKey = basis === 'qty' ? 'qty' : 'revenue'
    const totalDenom = rows.reduce((s, r) => s + (r[denomKey] || 0), 0)
    const weighted = pctKey => totalDenom > 0 ? rows.reduce((s, r) => s + (r[denomKey] || 0) * (r[`${pctKey}${pctSuffix}`] || 0), 0) / totalDenom : 0
    return {
      paymentType: 'Overall',
      revenue: rows.reduce((s, r) => s + (r.revenue || 0), 0),
      qty: rows.reduce((s, r) => s + (r.qty || 0), 0),
      [`cancel${pctSuffix}`]: weighted('cancel'),
      [`rto${pctSuffix}`]: weighted('rto'),
      [`cir${pctSuffix}`]: weighted('cir'),
      [`exchange${pctSuffix}`]: weighted('exchange'),
      [`totalReturn${pctSuffix}`]: weighted('totalReturn'),
    }
  }, [rows, basis, pctSuffix])

  const metricRows = [
    { key: 'revenue', label: basis === 'qty' ? 'Qty' : 'Revenue', fmt: r => basis === 'qty' ? fmtN(r.qty) : fmt(r.revenue), mono: true, bold: true },
    { key: 'cancelPct', label: 'Cancel %', fmt: r => `${(r[`cancel${pctSuffix}`] || 0).toFixed(1)}%` },
    { key: 'rtoPct', label: 'RTO %', fmt: r => `${(r[`rto${pctSuffix}`] || 0).toFixed(1)}%` },
    { key: 'cirPct', label: 'CIR %', fmt: r => `${(r[`cir${pctSuffix}`] || 0).toFixed(1)}%` },
    { key: 'exchangePct', label: 'Exchange %', fmt: r => `${(r[`exchange${pctSuffix}`] || 0).toFixed(1)}%` },
    { key: 'totalReturnPct', label: 'Total Return %', fmt: r => `${(r[`totalReturn${pctSuffix}`] || 0).toFixed(1)}%`, bold: true },
  ]
  const cellColor = (m, r) => {
    if (!RED_THRESH[m.key]) return C.t1
    const v = r[`${m.key.replace('Pct', '')}${pctSuffix}`]
    return (v || 0) > RED_THRESH[m.key] ? '#B91C1C' : C.t1
  }
  const thStyle = { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: C.t1, padding: '6px 8px 7px', borderBottom: `1.5px solid ${C.border}`, textAlign: 'right', whiteSpace: 'nowrap', background: C.acl }
  const rowLabelStyle = { fontSize: 10.5, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '.03em', padding: '6px 8px 6px 0', whiteSpace: 'nowrap' }

  return (
    <Card title="Payment Type-wise Return Breakdown" action={<QtyRevToggle value={basis} onChange={setBasis} />}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: C.acl }}>
              <th style={{ ...thStyle, textAlign: 'left' }}>Metric</th>
              <th style={{ ...thStyle, color: C.t1, borderRight: `1px solid ${C.border}` }}>Overall</th>
              {rows.map(r => <th key={r.paymentType} style={{ ...thStyle, color: C.t1 }}>{r.paymentType}</th>)}
            </tr>
          </thead>
          <tbody>
            {metricRows.map((m, i) => (
              <tr key={m.key} style={{ borderBottom: i < metricRows.length - 1 ? `1px solid ${C.border}` : 'none' }}>
                <td style={rowLabelStyle}>{m.label}</td>
                <td style={{ padding: '6px 8px', textAlign: 'right', fontFamily: m.mono ? 'var(--mono)' : 'inherit', fontSize: m.mono ? 11.5 : 12, fontWeight: 700, color: cellColor(m, overall), whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>
                  {m.fmt(overall)}
                </td>
                {rows.map(r => (
                  <td key={r.paymentType} style={{ padding: '6px 8px', textAlign: 'right', fontFamily: m.mono ? 'var(--mono)' : 'inherit', fontSize: m.mono ? 11.5 : 12, fontWeight: m.bold ? 700 : 400, color: cellColor(m, r), whiteSpace: 'nowrap' }}>
                    {m.fmt(r)}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={2 + rows.length} style={{ padding: '20px 5px', textAlign: 'center', color: C.t3 }}>No data</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

// 12-step green/teal ramp for stacked bars. All hues stay in the forest family —
// light mint at the top, deep forest at the base — so the stack reads as one theme.
// C.acc/acm/acd are live getters and follow a theme switch automatically.
const CAT_COLORS = () => [
  C.acd,      // #0E3F34 deepest forest
  C.acm,      // #175A4A deep green
  C.acc,      // #1F6F5C mid green (theme accent)
  '#2B8C72',  // forest-teal step
  '#2BB3A3',  // teal
  '#3ECFB8',  // light teal
  '#57C4A8',  // sage
  '#7DD4BF',  // pale teal
  '#A8D5C8',  // mint
  '#C4E8DE',  // very light mint
  '#0A7A5F',  // dark teal variant
  '#4DAE97',  // medium sage
]

// Stacked bar chart: X = last 6 months (fixed, ignores date picker).
// Bars stacked by category. Dropdown to filter by sub-category (or All).
function CancelBucketChart({ cancelByBucket }) {
  const [selectedSubCats, setSelectedSubCats] = useState([]) // [] = All
  const [dropOpen, setDropOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [pending, setPending] = useState(null)
  const dropRef = useRef(null)
  const searchRef = useRef(null)

  useEffect(() => {
    const h = e => { if (dropRef.current && !dropRef.current.contains(e.target)) { setDropOpen(false); setPending(null); setSearch('') } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  useEffect(() => { if (dropOpen) searchRef.current?.focus({ preventScroll: true }) }, [dropOpen])

  const { months, keys, subCatOptions } = useMemo(() => {
    if (!cancelByBucket?.length) return { months: [], keys: [], subCatOptions: [] }
    const monthMap = {}
    const catTotals = {}
    const subCatSet = new Set()
    cancelByBucket.forEach(r => {
      monthMap[r.monthDt] = r.month
      catTotals[r.category] = (catTotals[r.category] || 0) + r.cancelCount
      subCatSet.add(r.subCategory)
    })
    const months = Object.entries(monthMap).sort((a, b) => a[0].localeCompare(b[0])).map(([, l]) => l)
    const keys = Object.entries(catTotals).sort((a, b) => b[1] - a[1]).map(([k]) => k)
    const subCatOptions = ['All', ...Array.from(subCatSet).sort()]
    return { months, keys, subCatOptions }
  }, [cancelByBucket])

  const chartData = useMemo(() => {
    if (!cancelByBucket?.length || !months.length) return []
    return months.map(month => {
      const row = { month, _buckets: { '0-1': 0, '2-4': 0, '5-7': 0, '8-10': 0, '10+': 0 } }
      keys.forEach(k => { row[k] = 0 })
      cancelByBucket
        .filter(r => r.month === month && (selectedSubCats.length === 0 || selectedSubCats.includes(r.subCategory)))
        .forEach(r => {
          row[r.category] = (row[r.category] || 0) + r.cancelCount
          row._buckets[r.bucket] = (row._buckets[r.bucket] || 0) + r.cancelCount
        })
      return row
    })
  }, [cancelByBucket, months, keys, selectedSubCats])

  const staged = pending !== null ? pending : selectedSubCats
  const filteredOpts = subCatOptions.filter(o => o.toLowerCase().includes(search.toLowerCase()))
  const triggerLabel = selectedSubCats.length === 0 ? 'All Sub-categories' : selectedSubCats.length === 1 ? selectedSubCats[0] : `${selectedSubCats[0]} +${selectedSubCats.length - 1}`

  return (
    <Card title="Cancellation · Days Since Order" action={
      <div ref={dropRef} style={{ position: 'relative', flexShrink: 0 }}>
        <div onClick={() => { setPending(null); setDropOpen(v => !v) }} className="fsel" style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', minWidth: 120, background: selectedSubCats.length > 0 ? C.acl : undefined, borderColor: selectedSubCats.length > 0 ? C.acm : undefined }}>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5 }}>{triggerLabel}</span>
          <span style={{ fontSize: 8, color: C.t3, flexShrink: 0 }}>▼</span>
        </div>
        {dropOpen && (
          <div style={{ position: 'absolute', right: 0, top: '110%', zIndex: 200, background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, boxShadow: '0 8px 28px rgba(0,0,0,.14)', width: 200 }}>
            <div style={{ padding: '7px 8px', borderBottom: `1px solid ${C.border}` }}>
              <input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)} onMouseDown={e => e.stopPropagation()} placeholder="Search sub-categories…" style={{ width: '100%', fontSize: 11.5, padding: '4px 8px', border: `1px solid ${C.border2}`, borderRadius: 6, outline: 'none', fontFamily: 'var(--font)', background: C.bg, boxSizing: 'border-box' }} />
            </div>
            <div style={{ maxHeight: 100, overflowY: 'auto' }}>
              {filteredOpts.map(opt => {
                const active = staged.includes(opt)
                return (
                  <div key={opt} onClick={() => setPending(active ? staged.filter(x => x !== opt) : [...staged, opt])} style={{ padding: '5px 10px', fontSize: 11.5, cursor: 'pointer', background: active ? C.acl : undefined, color: active ? C.t1 : C.t2, fontWeight: active ? 600 : 400, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span style={{ width: 13, height: 13, borderRadius: 3, border: `1.5px solid ${active ? C.acm : C.border2}`, background: active ? C.acm : 'transparent', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{active && <span style={{ color: '#fff', fontSize: 9, lineHeight: 1 }}>✓</span>}</span>
                    {opt}
                  </div>
                )
              })}
              {filteredOpts.length === 0 && <div style={{ padding: 10, fontSize: 11.5, color: C.t3, textAlign: 'center' }}>No results</div>}
            </div>
            <div style={{ display: 'flex', gap: 6, padding: 8, borderTop: `1px solid ${C.border}` }}>
              <button onMouseDown={e => e.stopPropagation()} onClick={() => { setPending([]); }} style={{ flex: 1, fontSize: 11.5, fontWeight: 600, padding: '5px 0', borderRadius: 6, border: `1.5px solid ${C.border2}`, background: 'transparent', color: C.t2, cursor: 'pointer', fontFamily: 'var(--font)' }}>Clear</button>
              <button onMouseDown={e => e.stopPropagation()} onClick={() => setPending(filteredOpts)} style={{ flex: 1, fontSize: 11.5, fontWeight: 600, padding: '5px 0', borderRadius: 6, border: `1.5px solid ${C.border2}`, background: 'transparent', color: C.t2, cursor: 'pointer', fontFamily: 'var(--font)' }}>Select All</button>
              <button onMouseDown={e => e.stopPropagation()} onClick={() => { setSelectedSubCats(pending !== null ? pending : staged); setPending(null); setDropOpen(false); setSearch('') }} style={{ flex: 1, fontSize: 11.5, fontWeight: 700, padding: '5px 0', borderRadius: 6, border: 'none', background: C.t1, color: '#fff', cursor: 'pointer', fontFamily: 'var(--font)' }}>Apply</button>
            </div>
          </div>
        )}
      </div>
    }>
      {chartData.length === 0 ? (
        <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '30px 0' }}>No cancellation data</div>
      ) : (
        <div>
          {/* one 14px line; the chart gives up the same 14px so the card looks as before */}
          <div style={{ fontSize: 11, lineHeight: '14px', height: 14, color: C.t3, margin: '-4px 0 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Last 6 months · each cancelled order counted once (main product)</div>
          <ResponsiveContainer width="100%" height={202}>
            <BarChart data={chartData} margin={{ top: 0, right: 4, bottom: 10, left: 0 }} barCategoryGap="25%">
              <XAxis dataKey="month" tick={{ fontSize: 9, fill: C.t3 }} />
              <YAxis tick={{ fontSize: 9, fill: C.t3 }} width={42} />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const buckets = payload[0]?.payload?._buckets || {}
                  const total = Object.values(buckets).reduce((s, v) => s + v, 0)
                  const BCOLS = CAT_COLORS()
                  return (
                    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, padding: '6px 10px', fontSize: 11 }}>
                      <div style={{ fontWeight: 700, marginBottom: 4, color: C.t1 }}>{label} · {fmtN(total)} cancellations</div>
                      {['0-1','2-4','5-7','8-10','10+'].map((b, i) => (
                        <div key={b} style={{ display: 'flex', gap: 6, alignItems: 'center', color: C.t2 }}>
                          <span style={{ width: 7, height: 7, borderRadius: 2, background: BCOLS[i], flexShrink: 0 }} />
                          <span style={{ flex: 1 }}>{b} days:</span>
                          <span style={{ fontWeight: 600, color: C.t1 }}>{fmtN(buckets[b] || 0)}</span>
                          <span style={{ color: C.t3 }}>({total ? ((buckets[b] || 0) / total * 100).toFixed(0) : 0}%)</span>
                        </div>
                      ))}
                    </div>
                  )
                }}
              />
              {keys.map((k, i) => {
                const cats = CAT_COLORS()
                return <Bar key={k} dataKey={k} name={k} stackId="a" fill={cats[i % cats.length]} />
              })}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  )
}

// Detail table of return reasons — grouped by top-level Reason (Count/% Share/Revenue Impact
// aggregated across its sub-reasons), each expandable to its Sub-reason breakdown via the same
// rotating-▶-chevron interaction used elsewhere on this page (ReturnBreakdownTable's variant
// rows, App.jsx's FlatCategoryProductMatrix) — collapses what was a flat 50+ row list down to
// one row per Reason by default.
// Product slicer for the Return Reasons card: one sub-category at a time (search + list), styled like
// CancelBucketChart's sub-category dropdown. '' = all products.
function ProductSlicer({ products, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = e => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setQ('') } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  const list = [{ name: '', count: null }, ...products.filter(p => p.name.toLowerCase().includes(q.toLowerCase()))]
  const pick = v => { onChange(v); setOpen(false); setQ('') }
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <div onClick={() => setOpen(o => !o)} className="fsel" title={value || 'All products'}
        style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', width: 130, background: value ? C.acl : undefined, borderColor: value ? C.acm : undefined }}>
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5 }}>{value || 'All products'}</span>
        <span style={{ fontSize: 8, color: C.t3, flexShrink: 0 }}>▼</span>
      </div>
      {open && (
        <div style={{ position: 'absolute', right: 0, top: '110%', zIndex: 200, background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, boxShadow: '0 8px 28px rgba(0,0,0,.14)', width: 240 }}>
          <div style={{ padding: '7px 8px', borderBottom: `1px solid ${C.border}` }}>
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search products…" style={{ width: '100%', fontSize: 11.5, padding: '4px 8px', border: `1px solid ${C.border2}`, borderRadius: 6, outline: 'none', fontFamily: 'var(--font)', background: C.bg, boxSizing: 'border-box' }} />
          </div>
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            {list.map(p => (
              <div key={p.name || '__all'} onClick={() => pick(p.name)} style={{ display: 'flex', gap: 8, padding: '5px 10px', fontSize: 11.5, cursor: 'pointer', background: p.name === value ? C.acl : undefined, color: p.name === value ? C.t1 : C.t2, fontWeight: p.name === value ? 600 : 400 }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || 'All products'}</span>
                {p.count != null && <span style={{ color: C.t3 }}>{fmtN(p.count)}</span>}
              </div>
            ))}
            {list.length === 1 && q && <div style={{ padding: 10, fontSize: 11.5, color: C.t3, textAlign: 'center' }}>No results</div>}
          </div>
        </div>
      )}
    </div>
  )
}

// All / CIR / Exch: CIR orders (returnReasons), exchange orders (exchangeReasons), or both added up;
// the product slicer narrows it to one sub-category (reasonsBySubCategory).
function ReturnReasonsTable({ returnReasons: cirReasons, exchangeReasons, reasonsBySubCategory, height = 420 }) {
  const [expanded, setExpanded] = useState({})
  const [kind, setKind] = useState('all')
  const [product, setProduct] = useState('')
  const products = useMemo(() => reasonProducts(reasonsBySubCategory || []), [reasonsBySubCategory])
  const returnReasons = useMemo(() => reasonsFor(kind, cirReasons || [], exchangeReasons || [], reasonsBySubCategory || [], product), [kind, cirReasons, exchangeReasons, reasonsBySubCategory, product])
  const totalCount = useMemo(() => (returnReasons || []).reduce((s, r) => s + r.count, 0), [returnReasons])
  const grouped = useMemo(() => {
    const m = {}
    ;(returnReasons || []).forEach(r => {
      if (!m[r.reason]) m[r.reason] = { reason: r.reason, count: 0, revenueImpact: 0, subReasons: [] }
      m[r.reason].count += r.count
      m[r.reason].revenueImpact += r.revenueImpact
      m[r.reason].subReasons.push(r)
    })
    return Object.values(m)
  }, [returnReasons])
  const { sortRows, Th } = useSortableTable('count')
  const sortedRows = sortRows(grouped, { reason: r => r.reason, count: r => r.count, pctShare: r => totalCount ? r.count / totalCount * 100 : 0, revenueImpact: r => r.revenueImpact })
  const thStyle = { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t1, padding: '6px 8px 7px', borderBottom: `1.5px solid ${C.border}`, whiteSpace: 'nowrap', background: C.acl }
  const totalRevenueImpact = useMemo(() => (returnReasons || []).reduce((s, r) => s + (r.revenueImpact || 0), 0), [returnReasons])

  return (
    <Card fill title="Return Reasons · Detail">
      <div style={{ overflowY: 'auto', height: '100%' }}>
        {/* Under the title, not in the header: at 1366px the three cards in this row must fit side by side. */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', marginBottom: 6 }}>
          <ProductSlicer products={products} value={product} onChange={v => { setProduct(v); setExpanded({}) }} />
          {REASON_KINDS.map(k => (
            <button key={k.id} onClick={() => { setKind(k.id); setExpanded({}) }} aria-pressed={kind === k.id}
              style={{ fontSize: 11, fontWeight: kind === k.id ? 700 : 500, padding: '3px 9px', borderRadius: 6, border: `1px solid ${kind === k.id ? C.acm : C.border2}`, background: kind === k.id ? C.acl : C.card, color: kind === k.id ? C.t1 : C.t2, cursor: 'pointer', fontFamily: 'var(--font)' }}>{k.label}</button>
          ))}
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead style={{ position: 'sticky', top: 0, background: C.acl, zIndex: 1 }}>
            <tr style={{ background: C.acl }}>
              <Th label="Reason" sortKey="reason" style={thStyle} align="left" />
              <Th label="Count" sortKey="count" style={thStyle} align="right" />
              <Th label="% Share" sortKey="pctShare" style={thStyle} align="right" />
              <Th label="Revenue Impact" sortKey="revenueImpact" style={thStyle} align="right" />
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((r, i) => {
              const isOpen = expanded[r.reason]
              const subs = [...r.subReasons].sort((a, b) => b.count - a.count)
              const rowZebra = i % 2 === 1 ? C.hov : 'transparent'
              return (
                <Fragment key={r.reason}>
                  <tr style={{ borderBottom: (i < sortedRows.length - 1 && !isOpen) ? `1px solid ${C.border}` : 'none', background: rowZebra, transition: 'box-shadow .12s, background .12s' }} onMouseEnter={e => { e.currentTarget.style.background = C.acl; e.currentTarget.style.boxShadow = `inset 0 0 0 1px ${C.acm}55, 0 0 8px 0 ${C.acc}33` }} onMouseLeave={e => { e.currentTarget.style.background = rowZebra; e.currentTarget.style.boxShadow = 'none' }}>
                    <td style={{ padding: '5.5px 5px', color: C.t1 }}>
                      <span onClick={() => setExpanded(prev => ({ ...prev, [r.reason]: !prev[r.reason] }))} style={{ cursor: 'pointer', userSelect: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                        <span style={{ fontSize: 9, color: C.t3, display: 'inline-block', transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform .15s' }}>▶</span>
                        {r.reason}
                      </span>
                    </td>
                    <td style={{ padding: '5.5px 5px', textAlign: 'right', color: C.t1 }}>{fmtN(r.count)}</td>
                    <td style={{ padding: '5.5px 5px', textAlign: 'right', color: C.t2 }}>{totalCount ? (r.count / totalCount * 100).toFixed(1) : 0}%</td>
                    <td style={{ padding: '5.5px 5px', textAlign: 'right', fontFamily: 'var(--mono)', color: C.t1 }}>{fmt(r.revenueImpact)}</td>
                  </tr>
                  {isOpen && subs.map((s, si) => (
                    <tr key={s.subReason} style={{ background: C.hov, borderBottom: (si < subs.length - 1 || i < sortedRows.length - 1) ? `1px solid ${C.border}` : 'none', transition: 'box-shadow .12s, background .12s' }} onMouseEnter={e => { e.currentTarget.style.background = C.acl; e.currentTarget.style.boxShadow = `inset 0 0 0 1px ${C.acm}55, 0 0 8px 0 ${C.acc}33` }} onMouseLeave={e => { e.currentTarget.style.background = C.hov; e.currentTarget.style.boxShadow = 'none' }}>
                      <td style={{ padding: '4px 5px', color: C.t3, fontSize: 11, paddingLeft: 22 }}>↳ {s.subReason}</td>
                      <td style={{ padding: '4px 5px', textAlign: 'right', color: C.t2, fontSize: 11 }}>{fmtN(s.count)}</td>
                      <td style={{ padding: '4px 5px', textAlign: 'right', color: C.t3, fontSize: 11 }}>{totalCount ? (s.count / totalCount * 100).toFixed(1) : 0}%</td>
                      <td style={{ padding: '4px 5px', textAlign: 'right', fontFamily: 'var(--mono)', color: C.t2, fontSize: 11 }}>{fmt(s.revenueImpact)}</td>
                    </tr>
                  ))}
                </Fragment>
              )
            })}
            {sortedRows.length === 0 && <tr><td colSpan={4} style={{ padding: '20px 5px', textAlign: 'center', color: C.t3 }}>No data</td></tr>}
          </tbody>
          {sortedRows.length > 0 && (
            <tfoot>
              <tr style={{ background: C.acl, position: 'sticky', bottom: 0 }}>
                <td style={{ padding: '7px 5px', fontWeight: 700, color: C.t1, borderTop: `1.5px solid ${C.border}`, background: C.acl }}>Total</td>
                <td style={{ padding: '7px 5px', textAlign: 'right', fontWeight: 700, color: C.t1, borderTop: `1.5px solid ${C.border}`, background: C.acl }}>{fmtN(totalCount)}</td>
                <td style={{ padding: '7px 5px', textAlign: 'right', fontWeight: 700, color: C.t1, borderTop: `1.5px solid ${C.border}`, background: C.acl }}>100%</td>
                <td style={{ padding: '7px 5px', textAlign: 'right', fontFamily: 'var(--mono)', fontSize: 11.5, fontWeight: 700, color: C.t1, borderTop: `1.5px solid ${C.border}`, background: C.acl }}>{fmt(totalRevenueImpact)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  )
}

// Exchange Spotlight — two sub-tabs: Products (horizontal bar chart, top sub-cats by exchange
// qty) and Reasons (expandable table of exchange-specific Customer_Return_Reason rows).
function ExchangeSpotlightCard({ exchangeByProduct, exchangeReasons }) {
  const [tab, setTab] = useState('products')
  const [expanded, setExpanded] = useState({})
  const { sortRows, Th } = useSortableTable('count')

  // --- Products tab ---
  const rows = (exchangeByProduct || []).slice(0, 10)
  const maxExchQty = Math.max(...rows.map(r => r.exchQty), 1)

  // --- Reasons tab ---
  const totalCount = useMemo(() => (exchangeReasons || []).reduce((s, r) => s + r.count, 0), [exchangeReasons])
  const grouped = useMemo(() => {
    const m = {}
    ;(exchangeReasons || []).forEach(r => {
      if (!m[r.reason]) m[r.reason] = { reason: r.reason, count: 0, revenueImpact: 0, subReasons: [] }
      m[r.reason].count += r.count
      m[r.reason].revenueImpact += r.revenueImpact
      m[r.reason].subReasons.push(r)
    })
    return Object.values(m)
  }, [exchangeReasons])
  const sortedReasons = sortRows(grouped, { reason: r => r.reason, count: r => r.count, pctShare: r => totalCount ? r.count / totalCount * 100 : 0, revenueImpact: r => r.revenueImpact })

  const thStyle = { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t1, padding: '6px 8px 7px', borderBottom: `1.5px solid ${C.border}`, whiteSpace: 'nowrap', background: C.acl }

  const tabBtnStyle = active => ({
    fontSize: 11, fontWeight: active ? 700 : 500, padding: '3px 10px', borderRadius: 6,
    border: `1px solid ${active ? C.acm : C.border2}`, background: active ? C.acl : C.card,
    color: active ? C.t1 : C.t2, cursor: 'pointer', fontFamily: 'var(--font)',
  })

  return (
    <Card fill title="Exchange Spotlight" action={
      <div style={{ display: 'flex', gap: 5 }}>
        <button style={tabBtnStyle(tab === 'products')} onClick={() => setTab('products')}>By Product</button>
        <button style={tabBtnStyle(tab === 'reasons')} onClick={() => setTab('reasons')}>Reasons</button>
      </div>
    }>
      {tab === 'products' && (
        <div style={{ height: 355, overflowY: 'auto' }}>
          {rows.length === 0 && <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '20px 0' }}>No exchange data</div>}
          {rows.map((r, i) => (
            <div key={`${r.category}::${r.subCategory}`} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 6px', borderBottom: i < rows.length - 1 ? `1px solid ${C.border}` : 'none' }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9.5, fontWeight: 700, background: C.bg, color: C.t2 }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: C.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.subCategory}>{r.subCategory}</div>
                <div style={{ fontSize: 10, color: C.t3 }}>{r.category} · {r.exchPct.toFixed(1)}% of orders · {fmt(r.exchRev)}</div>
              </div>
              <div className="hb-track" style={{ width: 60, flexShrink: 0 }}>
                <div className="hb-fill" style={{ width: `${(r.exchQty / maxExchQty) * 100}%`, background: C.acc }} />
              </div>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, fontFamily: 'var(--mono)', flexShrink: 0, minWidth: 52, textAlign: 'right' }}>{fmtN(r.exchQty)} units</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'reasons' && (
        <div style={{ height: 340, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
              <tr style={{ background: C.acl }}>
                <Th label="Reason" sortKey="reason" style={thStyle} align="left" />
                <Th label="Count" sortKey="count" style={thStyle} align="right" />
                <Th label="% Share" sortKey="pctShare" style={thStyle} align="right" />
                <Th label="Gross Rev (incl. GST)" sortKey="revenueImpact" style={thStyle} align="right" />
              </tr>
            </thead>
            <tbody>
              {sortedReasons.map((r, i) => {
                const isOpen = expanded[r.reason]
                const subs = [...r.subReasons].sort((a, b) => b.count - a.count)
                const rowZebra = i % 2 === 1 ? C.hov : 'transparent'
                return (
                  <Fragment key={r.reason}>
                    <tr style={{ borderBottom: (i < sortedReasons.length - 1 && !isOpen) ? `1px solid ${C.border}` : 'none', background: rowZebra }}
                      onMouseEnter={e => { e.currentTarget.style.background = C.acl }}
                      onMouseLeave={e => { e.currentTarget.style.background = rowZebra }}>
                      <td style={{ padding: '5.5px 5px', color: C.t1 }}>
                        <span onClick={() => setExpanded(prev => ({ ...prev, [r.reason]: !prev[r.reason] }))} style={{ cursor: 'pointer', userSelect: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                          <span style={{ fontSize: 9, color: C.t3, display: 'inline-block', transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform .15s' }}>▶</span>
                          {r.reason}
                        </span>
                      </td>
                      <td style={{ padding: '5.5px 5px', textAlign: 'right', color: C.t1 }}>{fmtN(r.count)}</td>
                      <td style={{ padding: '5.5px 5px', textAlign: 'right', color: C.t2 }}>{totalCount ? (r.count / totalCount * 100).toFixed(1) : 0}%</td>
                      <td style={{ padding: '5.5px 5px', textAlign: 'right', fontFamily: 'var(--mono)', color: C.t1 }}>{fmt(r.revenueImpact)}</td>
                    </tr>
                    {isOpen && subs.map((s, si) => (
                      <tr key={s.subReason} style={{ background: C.hov, borderBottom: (si < subs.length - 1 || i < sortedReasons.length - 1) ? `1px solid ${C.border}` : 'none' }}
                        onMouseEnter={e => { e.currentTarget.style.background = C.acl }}
                        onMouseLeave={e => { e.currentTarget.style.background = C.hov }}>
                        <td style={{ padding: '4px 5px', color: C.t3, fontSize: 11, paddingLeft: 22 }}>↳ {s.subReason}</td>
                        <td style={{ padding: '4px 5px', textAlign: 'right', color: C.t2, fontSize: 11 }}>{fmtN(s.count)}</td>
                        <td style={{ padding: '4px 5px', textAlign: 'right', color: C.t3, fontSize: 11 }}>{totalCount ? (s.count / totalCount * 100).toFixed(1) : 0}%</td>
                        <td style={{ padding: '4px 5px', textAlign: 'right', fontFamily: 'var(--mono)', color: C.t2, fontSize: 11 }}>{fmt(s.revenueImpact)}</td>
                      </tr>
                    ))}
                  </Fragment>
                )
              })}
              {sortedReasons.length === 0 && <tr><td colSpan={4} style={{ padding: '20px 5px', textAlign: 'center', color: C.t3 }}>No exchange reason data</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

// Exchange Flow — what customers swapped to (ReturnPrime historical data, 2023-2025).
// Groups pairs by from_subcat → to_subcat; highlights same-subcat (size swaps) vs.
// cross-subcat (product swaps). Search box narrows by from or to subcat name.
function ExchangeFlowCard({ exchangeFlow }) {
  const [search, setSearch] = useState('')
  const { sortRows, Th } = useSortableTable('count')

  // Aggregate raw SKU-level rows into subcat → subcat pairs
  const pairs = useMemo(() => {
    const m = {}
    ;(exchangeFlow || []).forEach(r => {
      const key = `${r.fromSubcat}|||${r.toSubcat}`
      if (!m[key]) m[key] = { fromSubcat: r.fromSubcat, fromCategory: r.fromCategory, toSubcat: r.toSubcat, toCategory: r.toCategory, count: 0, sameSubcat: r.fromSubcat === r.toSubcat }
      m[key].count += r.count
    })
    return Object.values(m)
  }, [exchangeFlow])

  const filtered = useMemo(() => {
    if (!search) return pairs
    const q = search.toLowerCase()
    return pairs.filter(r => r.fromSubcat.toLowerCase().includes(q) || r.toSubcat.toLowerCase().includes(q) || r.fromCategory.toLowerCase().includes(q) || r.toCategory.toLowerCase().includes(q))
  }, [pairs, search])

  const sorted = sortRows(filtered, { fromSubcat: r => r.fromSubcat, toSubcat: r => r.toSubcat, count: r => r.count })

  const sizeSwaps = sorted.filter(r => r.sameSubcat)
  const productSwaps = sorted.filter(r => !r.sameSubcat)

  const thStyle = { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t1, padding: '6px 8px 7px', borderBottom: `1.5px solid ${C.border}`, whiteSpace: 'nowrap', background: C.acl }

  const renderSection = (label, sectionRows, color) => (
    <>
      <tr>
        <td colSpan={4} style={{ padding: '5px 6px 3px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color, background: C.bg, borderTop: `1.5px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
          {label} · {fmtN(sectionRows.length)} pairs · {fmtN(sectionRows.reduce((s, r) => s + r.count, 0))} exchanges
        </td>
      </tr>
      {sectionRows.length === 0 && (
        <tr><td colSpan={4} style={{ padding: '8px 6px', textAlign: 'center', color: C.t3, fontSize: 11 }}>None</td></tr>
      )}
      {sectionRows.map((r, i) => {
        const zebra = i % 2 === 1 ? C.hov : 'transparent'
        return (
          <tr key={`${r.fromSubcat}|||${r.toSubcat}`} style={{ background: zebra, borderBottom: `1px solid ${C.border}` }}
            onMouseEnter={e => e.currentTarget.style.background = C.acl}
            onMouseLeave={e => e.currentTarget.style.background = zebra}>
            <td style={{ padding: '5px 6px', fontSize: 12, color: C.t1, fontWeight: 600, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${r.fromSubcat} (${r.fromCategory})`}>{r.fromSubcat}</td>
            <td style={{ padding: '5px 4px', fontSize: 11, color: C.t3, textAlign: 'center', whiteSpace: 'nowrap' }}>→</td>
            <td style={{ padding: '5px 6px', fontSize: 12, color: r.sameSubcat ? C.t2 : C.t1, fontWeight: r.sameSubcat ? 400 : 600, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${r.toSubcat} (${r.toCategory})`}>{r.toSubcat}</td>
            <td style={{ padding: '5px 6px', fontSize: 12, fontWeight: 700, color: C.t1, fontFamily: 'var(--mono)', textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtN(r.count)}</td>
          </tr>
        )
      })}
    </>
  )

  return (
    <Card fill title="Exchange Flow · What They Swapped To" titleNoWrap action={
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product…" style={{ fontSize: 11, padding: '3px 8px', border: `1px solid ${C.border2}`, borderRadius: 6, outline: 'none', fontFamily: 'var(--font)', background: C.bg, color: C.t1, width: 130 }} />
    }>
      {exchangeFlow && exchangeFlow.length === 0 && (
        <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '20px 0' }}>No exchange flow data (ReturnPrime historical data 2023–2025)</div>
      )}
      {!exchangeFlow && (
        <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '20px 0' }}>Loading…</div>
      )}
      {exchangeFlow && exchangeFlow.length > 0 && (
        <div style={{ height: 340, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
              <tr style={{ background: C.acl }}>
                <Th label="From" sortKey="fromSubcat" style={thStyle} align="left" />
                <th style={{ ...thStyle, width: 20 }} />
                <Th label="To" sortKey="toSubcat" style={thStyle} align="left" />
                <Th label="Count" sortKey="count" style={thStyle} align="right" />
              </tr>
            </thead>
            <tbody>
              {renderSection('Size / Variant Swaps (same sub-category)', sizeSwaps, C.acm)}
              {renderSection('Product Swaps (different sub-category)', productSwaps, '#B91C1C')}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

// ── Exchange Deep Dive ────────────────────────────────────────────────────────
// SKU-wise table: Exchange %, exchange within sub-cat / cat / outer-cat (from ReturnPrime),
// highest exchanged-to SKU. Full export via CSV.
function ExchangeDeepDiveCard({ rows = [], dateStart, dateEnd }) {
  const { sortRows, Th } = useSortableTable('exchQty')
  const [search, setSearch] = useState('')

  const thS = { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: C.t1, padding: '6px 8px', borderBottom: `1.5px solid ${C.border}`, whiteSpace: 'nowrap', background: C.acl }

  const pct = v => v == null ? '' : `${v.toFixed(1)}%`

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return q ? rows.filter(r => r.sku?.toLowerCase().includes(q) || r.subCategory?.toLowerCase().includes(q) || r.category?.toLowerCase().includes(q)) : rows
  }, [rows, search])

  const sorted = sortRows(filtered, {
    category: r => r.category,
    subCategory: r => r.subCategory,
    sku: r => r.sku,
    totalQty: r => r.totalQty,
    exchQty: r => r.exchQty,
    exchPct: r => r.exchPct,
    exchRev: r => r.exchRev,
    top1Pct: r => r.top1Pct ?? -1,
    top2Pct: r => r.top2Pct ?? -1,
    top3Pct: r => r.top3Pct ?? -1,
  })

  const doExport = () => exportExchangeCsv(rows, dateStart, dateEnd)

  return (
    <Card fill title="Exchange Deep Dive · SKU-wise" action={
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: C.t3, pointerEvents: 'none' }}>⌕</span>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search SKU / product…"
            style={{ fontSize: 11.5, padding: '4px 8px 4px 24px', border: `1px solid ${C.border2}`, borderRadius: 6, outline: 'none', fontFamily: 'var(--font)', background: C.bg, width: 180, color: C.t1 }} />
        </div>
        <button onClick={doExport} style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 12px', borderRadius: 6, border: `1px solid ${C.acm}`, background: C.acl, color: C.acd, cursor: 'pointer', fontFamily: 'var(--font)', whiteSpace: 'nowrap' }}>
          ⭳ Export CSV
        </button>
      </div>
    }>
      {rows.length === 0
        ? <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '20px 0' }}>No exchange data for selected range</div>
        : (
          <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 420 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5, minWidth: 780 }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                <tr>
                  <Th label="Category" sortKey="category" style={thS} align="left" />
                  <Th label="Sub-Category" sortKey="subCategory" style={thS} align="left" />
                  <Th label="SKU" sortKey="sku" style={thS} align="left" />
                  <Th label="Total Qty" sortKey="totalQty" style={thS} align="right" />
                  <Th label="Exch Qty" sortKey="exchQty" style={thS} align="right" />
                  <Th label="Exch %" sortKey="exchPct" style={thS} align="right" />
                  <Th label="Exch Rev" sortKey="exchRev" style={thS} align="right" />
                  <Th label="Top Exch Product 1" sortKey="top1Pct" style={{ ...thS, color: C.acm }} align="left" />
                  <Th label="Top Exch Product 2" sortKey="top2Pct" style={{ ...thS, color: C.acm }} align="left" />
                  <Th label="Top Exch Product 3" sortKey="top3Pct" style={{ ...thS, color: C.acm }} align="left" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((r, i) => {
                  const zebra = i % 2 === 1 ? C.hov : 'transparent'
                  const exchPctColor = r.exchPct >= 15 ? '#B91C1C' : r.exchPct >= 8 ? '#B87E00' : C.t1
                  return (
                    <tr key={`${r.sku}-${i}`} style={{ borderBottom: `1px solid ${C.border}`, background: zebra }}
                      onMouseEnter={e => { e.currentTarget.style.background = C.acl }}
                      onMouseLeave={e => { e.currentTarget.style.background = zebra }}>
                      <td style={{ padding: '5px 8px', color: C.t2, fontSize: 11 }}>{r.category}</td>
                      <td style={{ padding: '5px 8px', color: C.t1, fontWeight: 600 }}>{r.subCategory}</td>
                      <td style={{ padding: '5px 8px', color: C.t2, fontFamily: 'var(--mono)', fontSize: 11 }}>{r.sku}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', color: C.t2 }}>{fmtN(r.totalQty)}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700, color: C.t1 }}>{fmtN(r.exchQty)}</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 700, color: exchPctColor }}>{r.exchPct.toFixed(1)}%</td>
                      <td style={{ padding: '5px 8px', textAlign: 'right', color: C.t2 }}>{fmt(r.exchRev)}</td>
                      <td style={{ padding: '5px 8px', color: r.top1Sku ? C.t1 : C.t3, fontFamily: 'var(--mono)', fontSize: 10.5 }}>{r.top1Sku ? `${r.top1Sku}${r.top1Pct != null ? ` · ${r.top1Pct.toFixed(1)}%` : ''}` : ''}
                        {sizeSwapPct(r) != null && <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 999, background: C.acl, color: C.acd, fontFamily: 'var(--font)', fontSize: 10.5, fontWeight: 600, whiteSpace: 'nowrap', display: 'inline-block' }}>Size swap</span>}</td>
                      <td style={{ padding: '5px 8px', color: r.top2Sku ? C.t2 : C.t3, fontFamily: 'var(--mono)', fontSize: 10.5 }}>{r.top2Sku ? `${r.top2Sku}${r.top2Pct != null ? ` · ${r.top2Pct.toFixed(1)}%` : ''}` : ''}</td>
                      <td style={{ padding: '5px 8px', color: r.top3Sku ? C.t2 : C.t3, fontFamily: 'var(--mono)', fontSize: 10.5 }}>{r.top3Sku ? `${r.top3Sku}${r.top3Pct != null ? ` · ${r.top3Pct.toFixed(1)}%` : ''}` : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      }
    </Card>
  )
}

export default function D2CReturnAnalysisTab({ filters, subCatFirstOrderMap = {}, onMenuExtra }) {
  const [topProductsBasis, setTopProductsBasis] = useState('revenue')
  const [topProductsPaymentType, setTopProductsPaymentType] = useState('')
  const [catBasis, setCatBasis] = useState('revenue')
  const [catSearch, setCatSearch] = useState('')
  const [monthBasis, setMonthBasis] = useState('revenue')
  const [payBasis, setPayBasis] = useState('revenue')

  const { data, loading, error, retry } = useReturnAnalysis({ filters, subCatFirstOrderMap, topProductsPaymentType })
  // Below 1024px (and phones in landscape): the mobile layout of the same data.
  const bp = useBreakpoint()
  const mobile = bp.width < 1024 || bp.isPhoneLandscape

  const paymentTypeOpts = useMemo(() => (data?.paymentTypeTable || []).map(r => r.paymentType).filter(Boolean), [data])

  if (mobile) {
    return <ReturnAnalysisMobile data={data} loading={loading} error={error} onRetry={retry} filters={filters} onMenuExtra={onMenuExtra}
      topProductsPaymentType={topProductsPaymentType} setTopProductsPaymentType={setTopProductsPaymentType} />
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && (
        <div style={{ padding: '10px 13px', borderRadius: 9, background: C.red.bg, border: `1px solid ${C.red.bd}`, color: C.red.tx, fontSize: 12 }}>⚠ {error}</div>
      )}
      {loading && !data && (
        <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', padding: '40px 0' }}>Loading return analysis…</div>
      )}

      {data && (
        <>
          <div className="g-2" style={{ gridTemplateColumns: '1.6fr 1fr', alignItems: 'start' }}>
            <ReturnTrendChart kpis={data.kpis} dailyTrend={data.dailyTrend} end={filters.end} />
            <TopReturnedProductsCard
              topProducts={data.topProducts}
              paymentTypeOpts={paymentTypeOpts}
              paymentType={topProductsPaymentType}
              setPaymentType={setTopProductsPaymentType}
              basis={topProductsBasis}
              setBasis={setTopProductsBasis}
            />
          </div>

          <div className="g-2" style={{ gridTemplateColumns: '1.235fr 1fr', alignItems: 'stretch', gridAutoRows: undefined }}>
            <ReturnBreakdownTable
              title="Category-wise Return Breakdown"
              rows={data.categoryTable}
              labelCols={[{ key: 'category', label: 'Category' }, { key: 'subCategory', label: 'Sub-category' }]}
              basis={catBasis}
              search={catSearch}
              onSearchChange={setCatSearch}
              onExport={() => exportCSV(data.categoryTable, 'd2c_return_analysis_category.csv')}
              getVariants={r => data.skuVariants?.[`${r.category}::${r.subCategory}`]}
              maxHeight={385}
              boxHeight={445}
              action={<QtyRevToggle value={catBasis} onChange={setCatBasis} />}
            />
            <ReturnBreakdownTable
              title="Last 12 Months Summary"
              rows={data.monthlyTable}
              labelCols={[{ key: 'month', label: 'Month', render: monthKey => {
                const [y, m] = (monthKey || '').split('-')
                if (!y || !m) return monthKey
                const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
                return `${MONTH_ABBR[parseInt(m, 10) - 1]}-${y.slice(2)}`
              } }]}
              basis={monthBasis}
              maxHeight={390}
              boxHeight={450}
              defaultSortKey="month"
              action={<QtyRevToggle value={monthBasis} onChange={setMonthBasis} />}
            />
          </div>

          <div className="g-3" style={{ gridTemplateColumns: '0.69fr 0.7fr 0.8fr', alignItems: 'stretch', gridAutoRows: '270px' }}>
            <PaymentTypeTransposedTable paymentTypeTable={data.paymentTypeTable} basis={payBasis} setBasis={setPayBasis} />
            <ReturnReasonsTable returnReasons={data.returnReasons} exchangeReasons={data.exchangeReasons} reasonsBySubCategory={data.reasonsBySubCategory} />
            <CancelBucketChart cancelByBucket={data.cancelByBucket} />
          </div>

          {/* Exchange Deep Dive — SKU-wise full table with export */}
          <ExchangeDeepDiveCard rows={data.exchangeSkuDetail || []} dateStart={filters.start} dateEnd={filters.end} />
        </>
      )}
    </div>
  )
}
