import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Chart } from '../../overview/desktop/SalesTrend.jsx'
import Info from '../../overview/desktop/InfoTip.jsx'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { exportCSV } from '../../utils.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { returnPctByChannel } from '../../config/metricTargets.js'
import { SV2_CSS, Delta, Seg } from './ui.jsx'
import {
  useReturnAnalysis, groupReturnTrend, exportExchangeCsv, REASON_KINDS, reasonsFor, reasonProducts,
  immatureSince, maturityText, sizeSwapPct, exchTone,
} from '../returnAnalysisData.js'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { useViewportWidth } from '../../responsive/useBreakpoint.js'

// D2C · Return analysis for the new desktop layout. Same request, same data and the same helpers as the existing page
// (useReturnAnalysis → /api/return-analysis); only the layout and styling are new. Every number is the API's own field.

const CSS = `
.ra.page{padding:0;display:flex;flex-direction:column;gap:16px}
.ra .hd{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:6px}
.ra .back{font:inherit;font-size:13px;font-weight:600;color:#1f5a3d;background:#fff;border:1px solid #cfe0d6;border-radius:999px;padding:6px 14px;cursor:pointer}.ra .back:hover{background:#f2f7f4}
.ra .hd h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.015em}.ra .hd .sp{flex:1}
.ra .hl{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px}@media (max-width:1180px){.ra .hl{grid-template-columns:minmax(0,1fr)}}
.ra .big{font-size:clamp(34px,3.2vw,44px);font-weight:700;letter-spacing:-.03em;line-height:1.05;cursor:pointer;background:none;border:0;font-family:inherit;padding:0;color:#18221d;text-align:left}
.ra .big[aria-pressed=true]{color:#1f5a3d}
.ra .lab{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b}
.ra .lim{margin-top:16px}.ra .lim .t{display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px}
.ra .pbar{height:9px;border-radius:6px;background:#eef1ef;position:relative}.ra .pbar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px}.ra .pbar u{position:absolute;top:-4px;bottom:-4px;width:2px;background:#c0392b}
.ra .rt{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:16px}
.ra .rtile{font:inherit;text-align:left;background:none;border:0;border-left:1px solid #e6ebe8;padding:2px 12px 10px 14px;cursor:pointer;position:relative;min-width:0;color:inherit}
.ra .rtw{position:relative;min-width:0}.ra .rtw .ix{position:absolute;top:0;right:2px}
.ra .rt>:first-child .rtile{border-left:0;padding-left:0}
.ra .rtile .l,.ra .rtile .v,.ra .rtile .f{display:block}.ra .rtile .l{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;white-space:nowrap}
.ra .rtile .v{font-size:clamp(17px,1.4vw,21px);font-weight:700;letter-spacing:-.02em;margin-top:4px;white-space:nowrap}
.ra .rtile .f{margin-top:5px;min-height:18px}
.ra .rtile[aria-pressed=true] .l{color:#1f5a3d}.ra .rtile[aria-pressed=true]:after{content:'';position:absolute;left:14px;bottom:0;width:30px;height:3px;border-radius:3px;background:#1f5a3d}.ra .rt>:first-child .rtile[aria-pressed=true]:after{left:0}
.ra .rtile.bad .v{color:#c0392b}.ra .rtile.warn .v{color:#9a6a12}
.ra .why h4{margin:0 0 8px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#42504a}
.ra .why{border-left:1px solid #eef1ef;padding-left:24px}@media (max-width:1180px){.ra .why{border-left:0;padding-left:0;border-top:1px solid #eef1ef;padding-top:14px}}
.ra .wr{display:grid;grid-template-columns:minmax(110px,200px) minmax(0,1fr) 56px 56px;gap:10px;align-items:center;padding:6px 0;font-size:13px}
.ra .wr .bar{height:8px;border-radius:5px;background:#eef1ef;position:relative}.ra .wr .bar i{position:absolute;left:0;top:0;bottom:0;background:#d0675b;border-radius:5px}
.ra .wr .n{color:#76807b;text-align:right}
.ra .lk2{font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}.ra .lk2:hover{text-decoration:underline}
.ra .g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}@media (max-width:1180px){.ra .g2{grid-template-columns:minmax(0,1fr)}}
.ra .tw{max-height:425px;overflow:auto;scrollbar-width:thin}
.ra .tw::-webkit-scrollbar{width:4px;height:4px}.ra .tw::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}
.ra th.s{white-space:normal}
.ra th.s{position:sticky;top:0;background:#fff;z-index:3;padding-top:2px;cursor:pointer;user-select:none}.ra th.s:hover{color:#18221d}
.ra td.f1,.ra th.f1{position:sticky;left:0;background:#fff;z-index:2;box-shadow:1px 0 0 #eef1ef}.ra th.f1{z-index:4}
.ra tbody tr:hover td{background:#f8faf9}
.ra .exs th,.ra .exs td{padding-left:6px;padding-right:6px}.ra .exs td.nm{max-width:210px}.ra .exs .xr{margin-left:4px;padding:1px 5px;font-size:10.5px}.ra .exs td.nm.f1{max-width:none;overflow:visible}.ra .exs td.nm.sw1,.ra .exs td.nm.sw2,.ra .exs td.nm.sw3{max-width:none;overflow:visible;font-size:12px}
.ra td.nm{max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ra tr.tot td{font-weight:700;background:#f6f8f7;position:sticky;bottom:0;border-top:1px solid #e6ebe8;z-index:2}
.ra tr.sub td{background:#fafbfa;color:#5d6762;font-size:12px}
.ra .chev{display:inline-block;font-size:9px;color:#76807b;margin-right:6px;transition:transform .15s}.ra .chev.o{transform:rotate(90deg)}
.ra .red{color:#c0392b;font-weight:700}.ra .amb{color:#9a6a12;font-weight:700}
.ra .rk{display:grid;grid-template-columns:22px minmax(0,1fr) 90px 74px;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid #f0f3f1;font-size:13px}
.ra .rk .no{width:20px;height:20px;border-radius:50%;background:#f1f4f2;color:#5d6762;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center}
.ra .rk .nmx{min-width:0}.ra .rk .nmx b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ra .rk .nmx span{font-size:11.5px;color:#76807b}
.ra .rk .bar{height:6px;border-radius:4px;background:#eef1ef;position:relative}.ra .rk .bar i{position:absolute;left:0;top:0;bottom:0;background:#1f5a3d;border-radius:4px}
.ra .rk .v{text-align:right;font-weight:700}
.ra .dd{position:relative}.ra .dd .pop{position:absolute;right:0;top:calc(100% + 6px);z-index:50;background:#fff;border:1px solid #e3e9e5;border-radius:14px;box-shadow:0 12px 32px rgba(15,42,29,.14);width:250px;padding:8px}
.ra .dd .pop .opts{max-height:200px;overflow:auto;margin:6px 0;scrollbar-width:thin}
.ra .dd .opt{display:flex;gap:8px;align-items:center;padding:6px 8px;border-radius:8px;font-size:12.5px;cursor:pointer}.ra .dd .opt:hover{background:#f0f3f1}
.ra .dd .opt .bx{width:14px;height:14px;border-radius:4px;border:1.5px solid #c7d2cc;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff}.ra .dd .opt.on .bx{background:#1f5a3d;border-color:#1f5a3d}
.ra .dd .acts{display:flex;gap:6px}.ra .dd .acts button{flex:1}
.ra .xr{display:inline-block;padding:1px 7px;border-radius:999px;background:#e6f0ea;color:#1f5a3d;font-size:11px;font-weight:600;margin-left:6px;white-space:nowrap}
.ra .ds2{display:flex;flex-wrap:wrap;gap:6px 22px;font-size:12px;color:#5d6762}.ra .ds2 b{color:#18221d}

@media (min-width:1024px) and (max-width:1439px){.ra .wr{padding:2px 0}.ra .big{font-size:38px}.ra .lim{margin-top:10px}.ra .rt{margin-top:8px}.ra .lim{margin-top:12px}.ra .rtile{padding-bottom:4px}.ra .rtile .f{margin-top:3px}}`

const p1 = v => (v == null || isNaN(v) ? '—' : `${v.toFixed(1)}%`)
const monthLabel = m => { const [y, mo] = (m || '').split('-'); const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return y && mo ? `${M[parseInt(mo, 10) - 1]}-${y.slice(2)}` : m }
// amber above the first number, red above the second (SALES_INTERACTIONS.md, D2C Return analysis)
const LIMITS = { cancelPct: [3, 4], rtoPct: [9, 12], cirPct: [9, 12], exchangePct: [6, 8], totalReturnPct: [23, 25] }
const tone = (key, v) => { const l = LIMITS[key]; return !l || v == null ? '' : v > l[1] ? 'red' : v > l[0] ? 'amb' : '' }
const D2C_LIMIT = returnPctByChannel.Shopify?.red ?? 25

function Dd({ children, onClose }) {
  const ref = useRef(null)
  useEffect(() => { const h = e => { if (ref.current && !ref.current.contains(e.target)) onClose() }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h) }, [onClose])
  return <div className="dd" ref={ref}><div className="pop" role="dialog">{children}</div></div>
}

const MATURING = 'Still maturing: returns for the latest days have not all been recorded yet, so this change is shown in grey, not as better or worse.'
// ── Headline: D2C Return %, the limit, the rates (click = chart), why customers return ──
function Headline({ data, filters, expectedPct }) {
  const k = data.kpis
  const [sel, setSel] = useState('totalReturnPct')
  const [grp, setGrp] = useState('daily')
  const since = immatureSince(filters.end)
  const metrics = {
    totalReturnPct: { label: 'Return % booked so far', fmt: p1, axis: v => `${Math.round(v * 10) / 10}%` },
    rtoPct: { label: 'RTO %', fmt: p1, axis: v => `${Math.round(v * 10) / 10}%` },
    cirPct: { label: 'CIR %', fmt: p1, axis: v => `${Math.round(v * 10) / 10}%` },
    cancelPct: { label: 'Cancel %', fmt: p1, axis: v => `${Math.round(v * 10) / 10}%` },
    exchangePct: { label: 'Exchange %', fmt: p1, axis: v => `${Math.round(v * 10) / 10}%` },
    revenue: { label: 'Revenue', fmt, axis: v => fmt(v) },
  }
  const m = metrics[sel]
  const rows = useMemo(() => groupReturnTrend((data.dailyTrend || []).map(d => ({ date: d.date, revenue: d.revenue, cancelPct: d.cancelPct, rtoPct: d.rtoPct, cirPct: d.cirPct, exchangePct: d.exchangePct, totalReturnPct: d.totalReturnPct })), grp)
    .map(r => ({ ...r, date: r.date.length === 7 ? `${r.date}-01` : r.date })), [data.dailyTrend, grp])
  const rates = [
    ['rtoPct', 'RTO %', k.rtoPct, k.prevRtoPct], ['cirPct', 'CIR %', k.cirPct, k.prevCirPct], ['cancelPct', 'Cancel %', k.cancelPct, k.prevCancelPct], ['exchangePct', 'Exchange %', k.exchangePct, k.prevExchangePct],
  ]
  const revChg = k.prevTotalRevenue > 0 ? (k.totalRevenue - k.prevTotalRevenue) / k.prevTotalRevenue * 100 : null
  const retDelta = k.prevReturnPct != null ? k.returnPct - k.prevReturnPct : null
  const pctUsed = Math.min(100, k.returnPct / D2C_LIMIT * 100)
  const head = D2C_LIMIT - k.returnPct
  const barColor = k.returnPct > D2C_LIMIT ? '#c0392b' : pctUsed > 80 ? '#d9a441' : '#1f8a4c'
  const why = useMemo(() => {
    const src = reasonsFor('all', data.returnReasons || [], data.exchangeReasons || [], [], '')
    const t = {}; let tot = 0
    src.forEach(r => { t[r.reason || 'Unknown'] = (t[r.reason || 'Unknown'] || 0) + r.count; tot += r.count })
    return Object.entries(t).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count, share: tot ? count / tot * 100 : 0 }))
  }, [data])
  const [showAll, setShowAll] = useState(false)
  const vw = useViewportWidth() // laptop sweep: the headline card has to stay near 560 px at 1366, so the chart is 180 px below 1440
  return (
    <section className="card" aria-label="Headline">
      {since && <div className="bn" style={{ marginBottom: vw < 1440 ? 10 : 14 }}>ⓘ {maturityText(since)} RTO and customer returns take up to about 2 weeks to arrive, so the last days of the range read low.</div>}
      <div className="hl">
        <div style={{ minWidth: 0 }}>
          <div className="lab">Return % booked so far <Info label="What is Return % booked so far?" text={"Only returns already recorded. Rises for ~2 weeks after the range ends. Cancellations + RTO + customer returns (CIR) as a share of gross revenue incl. GST; exchanges are not included. Change is in points against the previous period of the same length." + (since ? ' ' + MATURING : '')} /></div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
            <button type="button" className="big" aria-pressed={sel === 'totalReturnPct'} onClick={() => setSel('totalReturnPct')} title="Chart it">{p1(k.returnPct)}</button>
            {retDelta != null && <Delta value={retDelta} unit="pts" lowerIsBetter neutral={!!since} />}
          </div>
          <div style={{ fontSize: 12.5, color: '#76807b', marginTop: 6 }}>{fmt(k.totalRevenue * k.returnPct / 100)} returned of {fmt(k.totalRevenue)} gross revenue</div>
          {expectedPct != null && <div style={{ fontSize: 12.5, color: '#76807b', marginTop: 3 }}>Expected: {p1(expectedPct)} <Info label="What is Expected return %?" text="Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. Same number as the D2C tab for this range and scope." /></div>}
          <div className="lim">
            <div className="t"><span style={{ fontWeight: 600 }}>Against the limit</span><span style={{ color: '#76807b' }}>{D2C_LIMIT}% limit · {head >= 0 ? `${head.toFixed(1)} pts headroom` : `${Math.abs(head).toFixed(1)} pts over`}</span></div>
            <div className="pbar"><i style={{ width: `${pctUsed}%`, background: barColor }} /><u style={{ left: '100%' }} /></div>
          </div>
          <div className="rt" role="group" aria-label="Click a rate to chart it">
            {rates.map(([key, l, v, pv]) => {
              const tn = tone(key, v)
              return (
                <div key={key} className="rtw">
                  <button type="button" className={`rtile ${tn === 'red' ? 'bad' : tn === 'amb' ? 'warn' : ''}`} aria-pressed={sel === key} onClick={() => setSel(key)}>
                    <span className="l">{l}</span><span className="v">{p1(v)}</span><span className="f">{pv != null && <Delta value={v - pv} unit="pts" lowerIsBetter neutral={!!since && key !== 'cancelPct'} />}</span>
                  </button>
                  {since && key !== 'cancelPct' && <span className="ix"><Info label={`${l}: still maturing`} text={MATURING} /></span>}
                </div>
              )
            })}
            <div className="rtw"><button type="button" className="rtile" aria-pressed={sel === 'revenue'} onClick={() => setSel('revenue')}>
              <span className="l">Revenue</span><span className="v">{fmt(k.totalRevenue)}</span><span className="f">{revChg != null && <Delta value={revChg} />}</span>
            </button></div>
          </div>
        </div>
        <div className="why">
          <h4>Why customers return</h4>
          {why.length === 0 ? <div className="empty">No return reasons were recorded in this range.</div> : (
            <>
              {(showAll ? why : why.slice(0, 6)).map(w => (
                <div className="wr" key={w.name}><span title={w.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span><div className="bar"><i style={{ width: `${Math.max(2, w.share)}%` }} /></div><span className="n">{fmtN(w.count)}</span><span className="n">{w.share.toFixed(0)}%</span></div>
              ))}
              {why.length > 6 && <button type="button" className="lk2" onClick={() => setShowAll(s => !s)}>{showAll ? 'Show fewer' : `Show all ${why.length} reasons`}</button>}
              <p className="foot">Orders by reason, cancellation-in-return and exchanges together.</p>
            </>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: vw < 1440 ? '8px 0 2px' : '16px 0 4px', flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, color: '#76807b' }}>Charting <b style={{ color: '#1f5a3d' }}>{m.label}</b> by {grp === 'daily' ? 'day' : grp === 'weekly' ? 'week' : 'month'}{sel === 'totalReturnPct' ? ` · red line = the ${D2C_LIMIT}% limit` : ''}</div>
        <Seg label="Group by" value={grp} onChange={setGrp} options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]} />
      </div>
      <Chart rows={rows} metric={{ key: sel, label: m.label, cur: r => r[sel], prev: () => null, fmt: m.fmt, axis: m.axis }} groupBy={grp === 'monthly' ? 'monthly' : grp === 'weekly' ? 'weekly' : 'daily'} partialLast={false} prevStart={null} height={vw < 1440 ? 180 : 220} shade={false} limit={sel === 'totalReturnPct' ? D2C_LIMIT : null} />
    </section>
  )
}

// ── One sortable table for product / payment type / month: label column(s) + Revenue|Qty + the five rates ──
function BreakTable({ rows, labelCols, basis, getVariants, search = '', defaultSort = 'revenue', limits = true, footLabel = 'Total', minW = 620 }) {
  const [sort, setSort] = useState({ key: defaultSort, dir: 'desc' })
  const [open, setOpen] = useState({})
  const sfx = basis === 'qty' ? 'PctQty' : 'Pct'
  const revKey = basis === 'qty' ? 'qty' : 'revenue'
  const get = (r, key) => (key === 'revenue' ? r[revKey] : labelCols.some(c => c.key === key) ? r[key] : r[`${key.replace('Pct', '')}${sfx}`])
  const q = search.trim().toLowerCase()
  const filtered = q ? rows.filter(r => labelCols.some(c => String(r[c.key] || '').toLowerCase().includes(q))) : rows
  const sorted = useMemo(() => [...filtered].sort((a, b) => {
    const av = get(a, sort.key), bv = get(b, sort.key), s = sort.dir === 'asc' ? 1 : -1
    return typeof av === 'string' ? s * av.localeCompare(bv) : s * ((av ?? -Infinity) - (bv ?? -Infinity))
  }), [filtered, sort, basis]) // eslint-disable-line react-hooks/exhaustive-deps
  const denom = filtered.reduce((s, r) => s + (r[revKey] || 0), 0)
  const wp = key => (denom > 0 ? filtered.reduce((s, r) => s + (r[revKey] || 0) * (get(r, key) || 0), 0) / denom : 0)
  const tot = { revenue: filtered.reduce((s, r) => s + (r.revenue || 0), 0), qty: filtered.reduce((s, r) => s + (r.qty || 0), 0) }
  const cols = [['cancelPct', 'Cancel %'], ['rtoPct', 'RTO %'], ['cirPct', 'CIR %'], ['exchangePct', 'Exchange %'], ['totalReturnPct', 'Total return %']]
  const cls = (key, v) => (limits ? tone(key, v) : '')
  const th = (key, label, extra = '') => <th key={key} className={`s ${extra}`} onClick={() => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>{label}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
  const cells = (r, bold) => (
    <>
      <td className="r">{basis === 'qty' ? fmtN(r.qty) : fmt(r.revenue)}</td>
      {cols.map(([key]) => { const v = get(r, key); return <td key={key} className={`r ${cls(key, v)}`} style={key === 'totalReturnPct' || bold ? { fontWeight: 700 } : null}>{p1(v)}</td> })}
    </>
  )
  return (
    <div className="tw">
      <table className="tb" style={{ minWidth: minW }}>
        <thead><tr>
          {labelCols.map((c, i) => th(c.key, c.label, i === 0 ? 'f1' : ''))}
          <th className="s r" onClick={() => setSort(s => (s.key === 'revenue' ? { key: 'revenue', dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: 'revenue', dir: 'desc' }))} style={{ textAlign: 'right' }}>{basis === 'qty' ? 'Qty' : 'Revenue'}{sort.key === 'revenue' ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
          {cols.map(([key, l]) => <th key={key} className="s r" style={{ textAlign: 'right' }} onClick={() => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))}>{l}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>)}
        </tr></thead>
        <tbody>
          {sorted.map(r => {
            const key = labelCols.map(c => r[c.key]).join('::')
            const vs = getVariants ? getVariants(r) : null
            const has = vs && vs.length > 0
            return (
              <Fragment key={key}>
                <tr>
                  {labelCols.map((c, i) => {
                    const val = c.render ? c.render(r[c.key], r) : (r[c.key] ?? '—')
                    const last = i === labelCols.length - 1
                    return (
                      <td key={c.key} className={`nm ${i === 0 ? 'f1' : ''}`} title={String(val)} style={{ fontWeight: last ? 600 : 400, color: last ? '#18221d' : '#5d6762' }}>
                        {last && has ? <span style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-expanded={!!open[key]} onClick={() => setOpen(o => ({ ...o, [key]: !o[key] }))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => ({ ...o, [key]: !o[key] })) } }}><span className={`chev ${open[key] ? 'o' : ''}`}>▶</span>{val}</span> : val}
                      </td>
                    )
                  })}
                  {cells(r)}
                </tr>
                {open[key] && has && vs.map((v, vi) => (
                  <tr className="sub" key={`${v.sku}-${vi}`}>
                    {labelCols.map((c, i) => <td key={c.key} className={`nm ${i === 0 ? 'f1' : ''}`} style={{ paddingLeft: i === labelCols.length - 1 ? 26 : 9, background: '#fafbfa' }} title={i === labelCols.length - 1 ? v.sku : ''}>{i === labelCols.length - 1 ? `↳ ${v.sku}` : ''}</td>)}
                    {cells(v)}
                  </tr>
                ))}
              </Fragment>
            )
          })}
          {sorted.length === 0 && <tr><td colSpan={labelCols.length + 6} className="empty">No data</td></tr>}
          {sorted.length > 0 && (
            <tr className="tot">
              <td colSpan={labelCols.length} className="f1" style={{ background: '#f6f8f7' }}>{footLabel}</td>
              <td className="r">{basis === 'qty' ? fmtN(tot.qty) : fmt(tot.revenue)}</td>
              {cols.map(([key]) => { const v = wp(key); return <td key={key} className={`r ${cls(key, v)}`}>{p1(v)}</td> })}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

const Basis = ({ value, onChange }) => <Seg label="Show by" value={value} onChange={onChange} options={[['revenue', 'Revenue'], ['qty', 'Qty']]} />
const Search = ({ value, onChange, placeholder }) => <input className="inp" style={{ minWidth: 170 }} type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />

function ByProduct({ data }) {
  const [basis, setBasis] = useState('revenue')
  const [q, setQ] = useState('')
  return (
    <section className="card" aria-label="By product">
      <div className="ct"><div><h3>By product</h3><span className="s">Return rates per product · expand a product for its SKUs</span></div>
        <div className="tools" style={{ margin: 0 }}><Search value={q} onChange={setQ} placeholder="Search products…" /><Basis value={basis} onChange={setBasis} />
          <button type="button" className="btn ghost" onClick={() => exportCSV(data.categoryTable, 'd2c_return_analysis_category.csv')}>↓ CSV</button></div></div>
      <BreakTable rows={data.categoryTable || []} labelCols={[{ key: 'category', label: 'Category' }, { key: 'subCategory', label: 'Product' }]} basis={basis} search={q} getVariants={r => data.skuVariants?.[`${r.category}::${r.subCategory}`]} />
      <p className="foot">Total row: each rate weighted by the rows’ {basis === 'qty' ? 'units' : 'revenue'}. Red / amber against the limits (Cancel 3 / 4, RTO 9 / 12, CIR 9 / 12, Exchange 6 / 8, Total 23 / 25 %).</p>
    </section>
  )
}

function ByPayment({ data }) {
  const [basis, setBasis] = useState('revenue')
  const rows = data.paymentTypeTable || []
  return (
    <section className="card" aria-label="By payment type" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="ct"><div><h3>By payment type</h3></div><Basis value={basis} onChange={setBasis} /></div>
      <BreakTable rows={rows} labelCols={[{ key: 'paymentType', label: 'Payment type' }]} basis={basis} defaultSort="revenue" footLabel="Overall" minW={0} />
      <p className="foot" style={{ marginTop: 'auto', paddingTop: 12 }}>Overall: each type’s rate weighted by its own {basis === 'qty' ? 'units' : 'revenue'}, so it matches the headline.</p>
    </section>
  )
}

function Reasons({ data }) {
  const [kind, setKind] = useState('all')
  const [product, setProduct] = useState('')
  const [open, setOpen] = useState({})
  const products = useMemo(() => reasonProducts(data.reasonsBySubCategory || []), [data])
  const list = useMemo(() => reasonsFor(kind, data.returnReasons || [], data.exchangeReasons || [], data.reasonsBySubCategory || [], product), [kind, data, product])
  const total = list.reduce((s, r) => s + r.count, 0)
  const totRev = list.reduce((s, r) => s + (r.revenueImpact || 0), 0)
  const groups = useMemo(() => {
    const m = {}
    list.forEach(r => { const g = m[r.reason] || (m[r.reason] = { reason: r.reason, count: 0, revenueImpact: 0, subs: [] }); g.count += r.count; g.revenueImpact += r.revenueImpact || 0; g.subs.push(r) })
    return Object.values(m).sort((a, b) => b.count - a.count)
  }, [list])
  return (
    <section className="card" aria-label="Return reasons" style={{ minWidth: 0 }}>
      <div className="ct"><div><h3>Return reasons</h3></div><Seg label="Reason type" value={kind} onChange={v => { setKind(v); setOpen({}) }} options={REASON_KINDS.map(k => [k.id, k.label === 'Exch' ? 'Exchange' : k.label])} /></div>
      <div className="tools" style={{ marginTop: 0 }}>
        <select className="inp" value={product} onChange={e => { setProduct(e.target.value); setOpen({}) }} aria-label="Product" style={{ maxWidth: 260 }}>
          <option value="">All products</option>{products.map(p => <option key={p.name} value={p.name}>{p.name} ({fmtN(p.count)})</option>)}
        </select>
      </div>
      <div className="tw" style={{ maxHeight: 360 }}>
        <table><thead><tr><th className="s f1">Reason</th><th className="s r" style={{ textAlign: 'right' }}>Orders</th><th className="s r" style={{ textAlign: 'right' }}>Share</th><th className="s r" style={{ textAlign: 'right' }}>Revenue impact</th></tr></thead>
          <tbody>
            {groups.map(g => (
              <Fragment key={g.reason}>
                <tr><td className="nm f1" style={{ fontWeight: 600 }} title={g.reason}><span style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-expanded={!!open[g.reason]} onClick={() => setOpen(o => ({ ...o, [g.reason]: !o[g.reason] }))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => ({ ...o, [g.reason]: !o[g.reason] })) } }}><span className={`chev ${open[g.reason] ? 'o' : ''}`}>▶</span>{g.reason}</span></td>
                  <td className="r">{fmtN(g.count)}</td><td className="r m">{total ? (g.count / total * 100).toFixed(1) : 0}%</td><td className="r">{fmt(g.revenueImpact)}</td></tr>
                {open[g.reason] && [...g.subs].sort((a, b) => b.count - a.count).map((s, si) => (
                  <tr className="sub" key={`${s.subReason}-${si}`}><td className="nm f1" style={{ paddingLeft: 26, background: '#fafbfa' }} title={s.subReason}>↳ {s.subReason}</td><td className="r">{fmtN(s.count)}</td><td className="r">{total ? (s.count / total * 100).toFixed(1) : 0}%</td><td className="r">{fmt(s.revenueImpact)}</td></tr>
                ))}
              </Fragment>
            ))}
            {groups.length === 0 && <tr><td colSpan={4} className="empty">No data</td></tr>}
            {groups.length > 0 && <tr className="tot"><td className="f1" style={{ background: '#f6f8f7' }}>Total</td><td className="r">{fmtN(total)}</td><td className="r">100%</td><td className="r">{fmt(totRev)}</td></tr>}
          </tbody></table>
      </div>
    </section>
  )
}

function Losing({ data, payment, setPayment }) {
  const [basis, setBasis] = useState('revenue')
  const [all, setAll] = useState(false)
  const opts = (data.paymentTypeTable || []).map(r => r.paymentType).filter(Boolean)
  const rows = data.topProducts || []
  const val = r => (basis === 'qty' ? r.returnQtyLost : r.returnRevLost)
  const max = Math.max(...rows.map(val), 1)
  const shown = all ? rows : rows.slice(0, 6)
  return (
    <section className="card" aria-label="Products losing the most" style={{ minWidth: 0 }}>
      <div className="ct"><div><h3>Products losing the most</h3><span className="s">{basis === 'qty' ? 'Units' : 'Revenue'} lost to returns</span></div>
        <div className="tools" style={{ margin: 0 }}>
          <select className="inp" value={payment} onChange={e => setPayment(e.target.value)} aria-label="Payment type"><option value="">Payment: all</option>{opts.map(p => <option key={p} value={p}>{p}</option>)}</select>
          <Basis value={basis} onChange={setBasis} /></div></div>
      <div className={all ? 'tw' : ''} style={all ? { maxHeight: 360 } : null}>
        {shown.map((r, i) => (
          <div className="rk" key={`${r.category}::${r.subCategory}::${i}`}>
            <span className="no">{i + 1}</span>
            <div className="nmx"><b title={r.subCategory}>{r.subCategory}</b><span>{r.category} · {p1(r.returnPct)} of gross revenue</span></div>
            <div className="bar"><i style={{ width: `${val(r) / max * 100}%` }} /></div>
            <span className="v">{basis === 'qty' ? `${fmtN(val(r))} units` : fmt(val(r))}</span>
          </div>
        ))}
        {rows.length === 0 && <div className="empty">No return data</div>}
      </div>
      {rows.length > 6 && <button type="button" className="lk2" style={{ marginTop: 10 }} onClick={() => setAll(a => !a)}>{all ? 'Show top 6' : `Show all ${rows.length}`}</button>}
    </section>
  )
}

const BUCKET_COLORS = ['#0e3f34', '#1f6f5c', '#2bb3a3', '#7dd4bf', '#c4e8de']
function Cancels({ rows }) {
  const [subs, setSubs] = useState([])
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [pending, setPending] = useState([])
  const options = useMemo(() => [...new Set((rows || []).map(r => r.subCategory))].sort(), [rows])
  const chart = useMemo(() => {
    const mm = {}
    ;(rows || []).forEach(r => { mm[r.monthDt] = r.month })
    return Object.entries(mm).sort((a, b) => a[0].localeCompare(b[0])).map(([, month]) => {
      const row = { month, '0-1': 0, '2-4': 0, '5-7': 0, '8-10': 0, '10+': 0 }
      ;(rows || []).filter(r => r.month === month && (subs.length === 0 || subs.includes(r.subCategory))).forEach(r => { row[r.bucket] = (row[r.bucket] || 0) + r.cancelCount })
      return row
    })
  }, [rows, subs])
  const shownOpts = options.filter(o => o.toLowerCase().includes(q.toLowerCase()))
  const label = subs.length === 0 ? 'All sub-categories' : subs.length === 1 ? subs[0] : `${subs[0]} +${subs.length - 1}`
  const close = () => { setOpen(false); setQ('') }
  return (
    <section className="card" aria-label="Cancellations by days after order" style={{ minWidth: 0 }}>
      <div className="ct"><div><h3>Cancellations · days after order</h3><span className="s">Last 6 months</span></div>
        <div style={{ position: 'relative' }}>
          <button type="button" className="btn ghost" aria-haspopup="true" aria-expanded={open} onClick={() => { setPending(subs); setOpen(o => !o) }}>{label} ▾</button>
          {open && (
            <Dd onClose={close}>
              <input className="inp" style={{ width: '100%' }} autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search sub-categories…" aria-label="Search sub-categories" />
              <div className="opts">{shownOpts.map(o => { const on = pending.includes(o); return <div key={o} className={`opt ${on ? 'on' : ''}`} role="checkbox" aria-checked={on} tabIndex={0} onClick={() => setPending(p => (on ? p.filter(x => x !== o) : [...p, o]))} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPending(p => (on ? p.filter(x => x !== o) : [...p, o])) } }}><span className="bx">{on ? '✓' : ''}</span>{o}</div> })}{shownOpts.length === 0 && <div className="empty" style={{ padding: 12 }}>No results</div>}</div>
              <div className="acts"><button type="button" className="btn ghost" onClick={() => setPending([])}>Clear</button><button type="button" className="btn" onClick={() => { setSubs(pending); close() }}>Apply</button></div>
            </Dd>
          )}
        </div></div>
      {chart.length === 0 ? <div className="empty">No cancellation data</div> : (
        <>
          <ResponsiveContainer width="100%" height={310}>
            <BarChart data={chart} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={12}>
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#76807b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#76807b' }} width={42} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f3f6f4' }} content={({ active, payload, label: l }) => {
                if (!active || !payload?.length) return null
                const b = payload[0].payload, t = ['0-1', '2-4', '5-7', '8-10', '10+'].reduce((s, k) => s + (b[k] || 0), 0)
                return <div style={{ background: '#fff', border: '1px solid #e3e9e5', borderRadius: 10, padding: '8px 12px', fontSize: 12, boxShadow: '0 8px 24px rgba(15,42,29,.12)' }}><b>{l} · {fmtN(t)} cancellations</b>{['0-1', '2-4', '5-7', '8-10', '10+'].map((k, i) => <div key={k} style={{ display: 'flex', gap: 8, marginTop: 3 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: BUCKET_COLORS[i], marginTop: 4 }} /><span style={{ flex: 1 }}>{k} days</span><b>{fmtN(b[k] || 0)}</b><span style={{ color: '#76807b' }}>{t ? Math.round((b[k] || 0) / t * 100) : 0}%</span></div>)}</div>
              }} />
              {['0-1', '2-4', '5-7', '8-10', '10+'].map((k, i) => <Bar key={k} dataKey={k} stackId="a" fill={BUCKET_COLORS[i]} maxBarSize={34} />)}
            </BarChart>
          </ResponsiveContainer>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: '#5d6762', marginTop: 6 }}>{['0-1', '2-4', '5-7', '8-10', '10+'].map((k, i) => <span key={k}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: BUCKET_COLORS[i], marginRight: 5 }} />{k} days</span>)}</div>
          <p className="foot">Each cancelled order is counted once (its main product); the date range does not change this card.</p>
        </>
      )}
    </section>
  )
}

function Months({ data }) {
  const [view, setView] = useState('table')
  const [basis, setBasis] = useState('revenue')
  const [sel, setSel] = useState('totalReturnPct')
  const rows = useMemo(() => data.monthlyTable || [], [data.monthlyTable])
  const sfx = basis === 'qty' ? 'PctQty' : 'Pct'
  const opts = [['totalReturnPct', 'Total return %'], ['cancelPct', 'Cancel %'], ['rtoPct', 'RTO %'], ['cirPct', 'CIR %'], ['exchangePct', 'Exchange %']]
  const chartRows = useMemo(() => [...rows].sort((a, b) => a.month.localeCompare(b.month)).map(r => ({ date: `${r.month}-01`, v: r[`${sel.replace('Pct', '')}${sfx}`] })), [rows, sel, sfx])
  return (
    <section className="card" aria-label="Last 12 months">
      <div className="ct"><div><h3>Last 12 months</h3><span className="s">Fixed window · the date range does not change it</span></div>
        <div className="tools" style={{ margin: 0 }}>{view === 'table' && <Basis value={basis} onChange={setBasis} />}<Seg label="View" value={view} onChange={setView} options={[['chart', 'Chart'], ['table', 'Table']]} /></div></div>
      {view === 'table'
        ? <BreakTable rows={rows} labelCols={[{ key: 'month', label: 'Month', render: monthLabel }]} basis={basis} defaultSort="month" />
        : (
          <>
            <div className="tools" style={{ marginTop: 0 }}><Seg label="Rate" value={sel} onChange={setSel} options={opts} /></div>
            <Chart rows={chartRows} metric={{ key: 'v', label: opts.find(o => o[0] === sel)[1], cur: r => r.v, prev: () => null, fmt: p1, axis: v => `${Math.round(v * 10) / 10}%` }} groupBy="monthly" partialLast={false} prevStart={null} height={240} shade={false} limit={sel === 'totalReturnPct' ? D2C_LIMIT : null} />
          </>
        )}
    </section>
  )
}

function Exchanges({ data, filters }) {
  const rows = data.exchangeSkuDetail || []
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ key: 'exchQty', dir: 'desc' })
  const ql = q.trim().toLowerCase()
  const filtered = ql ? rows.filter(r => [r.sku, r.subCategory, r.category].some(x => x?.toLowerCase().includes(ql))) : rows
  const sorted = useMemo(() => [...filtered].sort((a, b) => { const av = a[sort.key], bv = b[sort.key], s = sort.dir === 'asc' ? 1 : -1; return typeof av === 'string' ? s * av.localeCompare(bv || '') : s * ((av ?? -Infinity) - (bv ?? -Infinity)) }), [filtered, sort])
  const th = (key, label, right) => <th className={`s ${right ? 'r' : ''} ${key === 'sku' ? 'f1' : ''}`} style={right ? { textAlign: 'right' } : null} onClick={() => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))}>{label}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
  const swap = (sku, pct) => (sku ? `${sku}${pct != null ? ` · ${pct.toFixed(1)}%` : ''}` : '')
  return (
    <section className="card" aria-label="Exchanges by SKU">
      <div className="ct"><div><h3>Exchanges by SKU</h3><span className="s">What customers swap to</span></div>
        <div className="tools" style={{ margin: 0 }}><Search value={q} onChange={setQ} placeholder="Search SKU / product…" /><button type="button" className="btn ghost" disabled={!rows.length} onClick={() => exportExchangeCsv(rows, filters.start, filters.end)}>↓ CSV</button></div></div>
      {rows.length === 0 ? <div className="empty">No exchange data for this range</div> : (
        <div className="tw">
          <table className="tb exs" style={{ minWidth: 760 }}>
            <thead><tr>{th('sku', 'SKU / product')}{th('totalQty', 'Total qty', 1)}{th('exchQty', 'Exch qty', 1)}{th('exchPct', 'Exch %', 1)}{th('exchRev', 'Exch revenue', 1)}{th('top1Pct', 'Most common swap')}{th('top2Pct', '2nd')}{th('top3Pct', '3rd')}</tr></thead>
            <tbody>
              {sorted.map((r, i) => { const t = exchTone(r.exchPct); const ss = sizeSwapPct(r); return (
                <tr key={`${r.sku}-${i}`}>
                  <td className="nm f1" title={`${r.category} · ${r.subCategory}`}><div style={{ fontWeight: 600 }}>{r.sku}</div><div className="m" style={{ fontSize: 11.5, fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 190 }}>{r.subCategory}</div></td>
                  <td className="r m">{fmtN(r.totalQty)}</td><td className="r b">{fmtN(r.exchQty)}</td>
                  <td className={`r ${t === 'bad' ? 'red' : t === 'warn' ? 'amb' : ''}`} style={{ fontWeight: 700 }}>{p1(r.exchPct)}</td>
                  <td className="r">{fmt(r.exchRev)}</td>
                  <td className="nm sw1" title={swap(r.top1Sku, r.top1Pct)}>{swap(r.top1Sku, r.top1Pct)}{ss != null && <span className="xr">size swap</span>}</td>
                  <td className="nm m sw2" title={swap(r.top2Sku, r.top2Pct)}>{swap(r.top2Sku, r.top2Pct)}</td>
                  <td className="nm m sw3" title={swap(r.top3Sku, r.top3Pct)}>{swap(r.top3Sku, r.top3Pct)}</td>
                </tr>
              ) })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function ReturnAnalysisV2({ filters, setFilters, subCatFirstOrderMap, onBack, onMenuExtra, expectedPct = null }) {
  const [payment, setPayment] = useState('')
  // the sub-channel kept from the D2C tab can be 'ShopifyIndia' (Overall): the route only knows MyFrido / Mobility / all
  const raFilters = useMemo(() => ({ ...filters, subChannel: filters.subChannel === 'MyFrido' || filters.subChannel === 'Mobility' ? filters.subChannel : '' }), [filters])
  const { data, loading, error } = useReturnAnalysis({ filters: raFilters, subCatFirstOrderMap, topProductsPaymentType: payment })
  const sub = filters.subChannel === 'MyFrido' ? 'MyFrido' : filters.subChannel === 'Mobility' ? 'Mobility' : 'all'
  const setSub = v => setFilters(f => ({ ...f, subChannel: v === 'all' ? '' : v }))
  const range = filters.start && filters.end ? fmtDateRangeHuman(filters.start, filters.end) : ''
  useEffect(() => {
    if (!onMenuExtra) return
    onMenuExtra(data ? [
      { id: 'ra-cat-csv', label: 'Return rates by product', group: 'Export (CSV)', onSelect: () => exportCSV(data.categoryTable, 'd2c_return_analysis_category.csv') },
      { id: 'ra-exch-csv', label: 'Exchanges by SKU', group: 'Export (CSV)', onSelect: () => exportExchangeCsv(data.exchangeSkuDetail || [], filters.start, filters.end) },
    ] : [])
  }, [onMenuExtra, data, filters.start, filters.end])
  useEffect(() => () => onMenuExtra?.(null), [onMenuExtra])
  const filt = []
  if (filters.category?.length) filt.push(`${filters.category.length} categor${filters.category.length === 1 ? 'y' : 'ies'}`)
  if (filters.subCategory?.length) filt.push(`${filters.subCategory.length} sub-categor${filters.subCategory.length === 1 ? 'y' : 'ies'}`)
  if (filters.productAge) filt.push(`launch age: ${filters.productAge === 'new' ? 'new (≤ 90 days)' : 'older'}`)
  return (
    <div className="sv2 ra page">
      <style>{SV2_CSS}{CSS}</style>
      <div className="hd">
        <button type="button" className="back" onClick={() => { onBack(); }}>← D2C</button>
        <h2>Return analysis</h2>
        <Seg label="Sub-channel" value={sub} onChange={setSub} options={[['all', 'Overall'], ['MyFrido', 'MyFrido'], ['Mobility', 'Mobility']]} />
        <span className="sp" />
        {loading && data && <span style={{ fontSize: 12, color: '#76807b' }}>Updating…</span>}
      </div>
      {error && <div className="bn" role="alert" style={{ background: '#fdecea', borderColor: '#f3c5bf', color: '#8a2c20' }}>Couldn’t load the return analysis: {error}</div>}
      {!data && loading && <div className="card"><div className="empty">Loading return analysis…</div></div>}
      {data && (
        <>
          <Headline data={data} filters={filters} expectedPct={expectedPct} />
          <SectionHeading title="Return drivers" />
          <ByProduct data={data} />
          <div className="g2"><ByPayment data={data} /><Reasons data={data} /></div>
          <div className="g2"><Losing data={data} payment={payment} setPayment={setPayment} /><Cancels rows={data.cancelByBucket} /></div>
          <SectionHeading title="Trend over time" />
          <Months data={data} />
          <Exchanges data={data} filters={filters} />
          <div className="card" style={{ padding: '14px 22px' }}>
            <div className="ds2"><span><b>Data</b> · {range}{filters.subChannel === 'MyFrido' || filters.subChannel === 'Mobility' ? ` · ${filters.subChannel}` : ' · all D2C'}</span>
              <span>Honoured: date range, sub-channel, category, sub-category, launch age{filt.length ? ` (now: ${filt.join(', ')})` : ''}.</span>
              <span>Not applied: SKU, payment type, voucher.</span></div>
          </div>
        </>
      )}
    </div>
  )
}
