import { useEffect, useRef, useState } from 'react'
import { EST } from '../../shell/estimates.js'
import { Seg } from '../../shell/Seg.jsx'
import { fmt, fmtN } from './money.js'
import { fmtCountCompact } from '../../responsive/format.js'
import { pctChange, fmtDateRangeHuman } from '../../responsive/format.js'
import { deltaView } from './delta.js'
import Spark from './Spark.jsx'
import { useSalesPrev } from './useSalesPrev.js'
import { salesMetrics } from '../overviewMetrics.js'
import { todayIST, dailyRows, completeDays, tileDeltas, trendSeries, isWeekend, defaultGroupBy } from './salesTrendData.js'

import { UNITS_AS_ORDERS_TIP } from '../../unitsAsOrders.js'
const G = '#1f5a3d'
// Counts of 10 lakh or more use the short form so the tile value never clips (full number stays in the tooltip).
const count = v => (v >= 1e6 ? fmtCountCompact(v) : fmtN(Math.round(v)))
const rupees = v => `₹${Math.round(v).toLocaleString('en-IN')}`
const SCOPE = 'All channels'

const CSS = `
.st{background:#fff;border:1px solid #e3e9e5;border-radius:18px;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);padding:var(--card-pad,18px 20px 14px);margin:0;min-width:0;font-variant-numeric:tabular-nums}
.st-seg{margin-left:auto}
.st-h{display:flex;align-items:center;gap:12px;margin-bottom:14px}
.st-h h3{margin:0;font-size:15px;font-weight:700;color:#18221d}.st-h h3 span{font-size:12px;font-weight:500;color:#76807b;margin-left:10px}
.st button:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.st-tiles{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:0;margin-bottom:14px}
.st-t{position:relative;text-align:left;font:inherit;border:0;border-left:1px solid #e6ebe8;background:none;border-radius:0;padding:2px 8px 10px 14px;min-width:0;cursor:pointer;display:flex;flex-direction:column;height:104px;overflow:hidden;color:inherit}
.st-t:first-child{border-left:0;padding-left:0}
.st-t:hover .st-l{color:#18221d}
.st-t[aria-pressed=true] .st-l{color:#1f5a3d}
.st-t[aria-pressed=true]:after{content:'';position:absolute;left:14px;bottom:0;width:30px;height:3px;border-radius:3px;background:#1f5a3d}.st-t:first-child[aria-pressed=true]:after{left:0}
.st-t.static{cursor:default}
.st-l{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;white-space:normal;line-height:1.2;min-height:25px;overflow:hidden}
.st-v{font-size:18px;font-weight:700;color:#18221d;letter-spacing:-.01em;margin-top:4px;white-space:nowrap}
.st-f{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:auto;min-height:20px}
.st-d{font-size:11px;font-weight:700;white-space:nowrap;border-radius:999px;padding:1px 7px;line-height:17px}.st-d.up{background:#e3f3ea;color:#1f8a4c}.st-d.dn{background:#fbe5e2;color:#c0392b}.st-d.zero{background:#eef1ef;color:#76807b;font-weight:600}.st-d.mute{color:#9aa39e;font-weight:500;padding:1px 0}
.st-chart{position:relative;width:100%}
.st-c .st-tiles{grid-template-columns:repeat(4,minmax(0,1fr));row-gap:6px}.st-c .st-t{padding:2px 8px 8px 12px;height:96px}.st-c .st-t:nth-child(4n+1){border-left:0;padding-left:0}.st-c .st-t:nth-child(4n+1)[aria-pressed=true]:after{left:0}.st-c .st-v{font-size:16px}.st-c .st-f svg{display:none}
.st-tip{position:absolute;pointer-events:none;background:#17211c;color:#fff;border-radius:10px;padding:9px 12px;font-size:11px;min-width:150px;z-index:5;box-shadow:0 8px 20px rgba(0,0,0,.2)}
.st-tip b{display:block;font-size:14px;margin:2px 0 3px}.st-tip .m{color:#b9c2bd}
.st-leg{display:flex;align-items:center;gap:16px;flex-wrap:wrap;font-size:11.5px;color:#5d6762;margin-top:4px}
.st-leg i{display:inline-block;width:18px;height:0;border-top:2.5px solid ${G};vertical-align:middle;margin-right:6px}
.st-leg i.p{border-top:2px dashed #9aa39e}.st-leg i.w{height:10px;width:12px;border:0;background:#eef1ef;border-radius:2px}
.st-leg .sp{flex:1}.st-leg a,.st-leg button{font:inherit;font-size:11.5px;font-weight:600;color:${G};background:none;border:0;cursor:pointer;padding:0;text-decoration:underline}
`

// The chart's own hover styles: Chart is also drawn inside the headline cards, where the SalesTrend CSS block is not loaded.
// Without these the tooltip was a plain block under the chart and made the card grow on hover.
const CHART_CSS = `
.st-chart{position:relative;width:100%}
.st-tip{position:absolute;pointer-events:none;background:#17211c;color:#fff;border-radius:10px;padding:9px 12px;font-size:11px;min-width:150px;z-index:5;box-shadow:0 8px 20px rgba(0,0,0,.2);white-space:nowrap}
.st-tip b{display:block;font-size:14px;margin:2px 0 3px}.st-tip .m{color:#b9c2bd;display:block}
`

// Tiles with a daily series are buttons (click to chart); Return % has none, so it is a plain block.
function Tag({ t, on, onPick, children }) {
  return t.none
    ? <div className="st-t static" title={t.tip}>{children}</div>
    : <button type="button" className="st-t" aria-pressed={on} title={t.tip} onClick={onPick}>{children}</button>
}

function Delta({ value, lowerIsBetter, unit, loading, blank }) {
  if (blank) return <span className="st-d mute">—</span>
  if (loading) return <span className="st-d mute" aria-label="Loading comparison">…</span>
  const v = deltaView(value, { lowerIsBetter, unit })
  if (!v) return <span className="st-d mute">—</span>
  return <span className={`st-d ${v.zero ? 'zero' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
}

const niceMax = v => { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 6 ? 6 : f <= 8 ? 8 : 10) * e }
const dayLabel = d => { const x = new Date(`${d}T00:00:00Z`); return x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) }
const axisLabel = (date, groupBy) => { const x = new Date(`${date}T00:00:00Z`); return groupBy === 'monthly' ? x.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }

// limit (opt-in): a dashed red line at that value, e.g. the channel's Return % limit
// Hourly options (opt-in, Sales > D2C > Hourly; all off by default, so the date charts are unchanged):
//   xLabel(row, i) → axis text instead of the date · tipLabel(row, i) → tooltip heading · prevName → tooltip name of the dashed line
//   metric.proj(row) → a dotted light-green projected line (today's hours still to come)
//   now: { i, label } → a "Now" line at a (fractional) row index
export function Chart({ rows, metric, groupBy, partialLast, prevStart, height = 280, shade = true, marks = null, limit = null, estFrom = null, xLabel = null, tipLabel = null, prevName = null, now = null }) {
  const ref = useRef(null)
  const [w, setW] = useState(900)
  const [hover, setHover] = useState(null)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(Math.max(320, e.contentRect.width))); ro.observe(el); return () => ro.disconnect() }, [])
  const H = height, L = 62, R = 18, T = 16, B = 30
  const cur = rows.map(metric.cur), prv = rows.map(metric.prev)
  const pj = metric.proj ? rows.map(metric.proj) : null
  const top = niceMax(Math.max(0, limit || 0, ...cur.filter(v => v != null), ...prv.filter(v => v != null), ...(pj ? pj.filter(v => v != null) : [])))
  const n = rows.length, iw = w - L - R, ih = H - T - B
  const x = i => L + (n > 1 ? i / (n - 1) : 0.5) * iw
  const y = v => T + ih - (v / top) * ih
  const step = n > 1 ? iw / (n - 1) : iw
  const line = (vals, upto = vals.length) => vals.slice(0, upto).map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean)
  const doneN = partialLast ? n - 1 : n
  const prevPts = line(prv)
  // estimated days (opt-in, daily only): the last days are drawn lighter and dashed after a divider, as on the other estimate charts
  const est = estFrom != null && groupBy === 'daily' && estFrom > 0 && estFrom < doneN ? estFrom : null
  const main = line(cur, est != null ? est : doneN)
  const estPts = est != null ? line(cur, doneN).slice(-(doneN - est) - 1) : []
  const ticks = [0, 1, 2, 3, 4].map(t => top * t / 4)
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 62))))
  const onMove = e => {
    const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left
    setHover(Math.max(0, Math.min(n - 1, Math.round((px - L) / (step || 1)))))
  }
  const hi = hover != null && rows[hover] ? hover : null
  const hr = hi != null ? rows[hi] : null
  const hv = hr ? metric.cur(hr) : null, hp = hr ? metric.prev(hr) : null
  const hj = hr && pj ? pj[hi] : null
  const hdv = hv != null && hp ? deltaView(pctChange(hv, hp)) : null
  let prevLabel = 'previous period'
  if (hr && groupBy === 'daily' && prevStart) { const d = new Date(`${prevStart}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + hi); prevLabel = `prev (${dayLabel(d.toISOString().slice(0, 10))})` }
  if (prevName) prevLabel = prevName
  const projPts = pj ? line(pj) : []
  return (
    <div className="st-chart" ref={ref}>
      <style>{CHART_CSS}</style>
      <svg width={w} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label={`${metric.label} trend chart`}>
        {ticks.map((t, i) => <g key={i}><line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke="#eef0ee" /><text x={L - 8} y={y(t) + 4} fontSize="10.5" fill="#7b847f" textAnchor="end">{t === 0 ? '0' : metric.axis(t)}</text></g>)}
        {shade && groupBy === 'daily' && rows.map((r, i) => isWeekend(r.date) ? <rect key={r.date} x={Math.max(L, x(i) - step / 2)} width={Math.min(step, n > 1 ? step : iw)} y={T} height={ih} fill="#f3f5f3" /> : null)}
        {shade && groupBy === 'daily' && n <= 62 && rows.some(r => isWeekend(r.date)) && <text x={x(rows.findIndex(r => isWeekend(r.date)))} y={T - 4} fontSize="10" fill="#a3aaa6" textAnchor="middle">weekend</text>}
        {limit != null && <g><line x1={L} x2={w - R} y1={y(limit)} y2={y(limit)} stroke="#c0392b" strokeWidth="1.3" strokeDasharray="6 4" /><text x={w - R} y={y(limit) - 5} fontSize="10.5" fill="#c0392b" textAnchor="end">limit {metric.axis(limit)}</text></g>}
        {prevPts.length > 1 && <polyline points={prevPts.map(p => p.join(',')).join(' ')} fill="none" stroke="#9aa39e" strokeWidth="1.6" strokeDasharray="5 4" />}
        {main.length > 1 && <polygon points={`${main[0][0]},${y(0)} ${main.map(p => p.join(',')).join(' ')} ${main[main.length - 1][0]},${y(0)}`} fill={G} opacity=".07" />}
        {main.length > 1 && <polyline points={main.map(p => p.join(',')).join(' ')} fill="none" stroke={G} strokeWidth="2.6" strokeLinejoin="round" />}
        {est != null && estPts.length > 1 && <>
          <polyline points={estPts.map(p => p.join(',')).join(' ')} fill="none" stroke={G} strokeWidth="2.6" strokeLinejoin="round" strokeOpacity={EST.fillOpacity} strokeDasharray={EST.dash} />
          <line x1={x(est)} x2={x(est)} y1={T} y2={T + ih} stroke="#b9c2bd" strokeDasharray={EST.dash} />
          <text x={x(est) + 5} y={T + 10} fontSize="10.5" fill="#76807b">{EST.word}</text>
        </>}
        {projPts.length > 1 && <polyline points={projPts.map(p => p.join(',')).join(' ')} fill="none" stroke={G} strokeOpacity=".6" strokeWidth="2.6" strokeDasharray="1 5" strokeLinecap="round" />}
        {now && <g><line x1={x(now.i)} x2={x(now.i)} y1={T} y2={T + ih} stroke="#76807b" strokeDasharray="3 3" /><text x={Math.min(x(now.i) + 5, w - R - 60)} y={T + 10} fontSize="10.5" fontWeight="600" fill="#5d6762">{now.label}</text></g>}
        {main.length === 1 && <circle cx={main[0][0]} cy={main[0][1]} r="3.5" fill={G} />}
        {partialLast && main.length > 0 && cur[n - 1] != null && <>
          <line x1={main[main.length - 1][0]} y1={main[main.length - 1][1]} x2={x(n - 1)} y2={y(cur[n - 1])} stroke={G} strokeWidth="2.2" strokeDasharray={EST.dash} strokeOpacity={EST.fillOpacity} />
          <line x1={x(n - 2)} x2={x(n - 2)} y1={T} y2={T + ih} stroke="#b9c2bd" strokeDasharray={EST.dash} />
          <circle cx={x(n - 1)} cy={y(cur[n - 1])} r="4" fill="#fff" stroke={G} strokeWidth="2" />
          <g transform={`translate(${Math.min(x(n - 1) - 33, w - R - 70)},${Math.min(y(cur[n - 1]) + 10, H - B - 22)})`}><rect width="68" height="20" rx="6" fill="#fff" stroke="#e3e7e4" /><text x="34" y="14" fontSize="10.5" fill="#7b847f" textAnchor="middle">today · partial</text></g>
        </>}
        {rows.map((r, i) => i % labelEvery === 0 ? <text key={xLabel ? i : r.date} x={x(i)} y={H - 10} fontSize="10.5" fill="#7b847f" textAnchor="middle">{xLabel ? xLabel(r, i) : axisLabel(r.date, groupBy)}</text> : null)}
        {marks?.best && cur[marks.best.i] != null && <circle cx={x(marks.best.i)} cy={y(cur[marks.best.i])} r="4.5" fill="#1f8a4c" stroke="#fff" strokeWidth="2"><title>{marks.best.title}</title></circle>}
        {marks?.low && cur[marks.low.i] != null && <circle cx={x(marks.low.i)} cy={y(cur[marks.low.i])} r="4.5" fill="#c0392b" stroke="#fff" strokeWidth="2"><title>{marks.low.title}</title></circle>}
        {hi != null && <>
          <line x1={x(hi)} x2={x(hi)} y1={T} y2={T + ih} stroke={G} strokeOpacity=".35" />
          {hv != null && <circle cx={x(hi)} cy={y(hv)} r="4.5" fill={G} stroke="#fff" strokeWidth="2" />}
          {hv == null && hj != null && <circle cx={x(hi)} cy={y(hj)} r="4" fill="#fff" stroke={G} strokeOpacity=".6" strokeWidth="2" />}
          {hp != null && <circle cx={x(hi)} cy={y(hp)} r="3.5" fill="#fff" stroke="#9aa39e" strokeWidth="2" />}
        </>}
      </svg>
      {hr && (hv != null || hj != null) && (
        <div className="st-tip" style={{ left: Math.min(x(hi) + 14, w - 190), top: 22 }}>
          <span className="m">{tipLabel ? tipLabel(hr, hi) : groupBy === 'daily' ? dayLabel(hr.date) : groupBy === 'weekly' ? `Week of ${axisLabel(hr.date, 'daily')}` : axisLabel(hr.date, 'monthly')}{partialLast && hi === n - 1 ? ' · partial' : ''}</span>
          {hv != null
            ? <b>{metric.fmt(hv)} {hdv && <span style={{ fontSize: 11, color: hdv.zero ? '#b9c2bd' : hdv.up ? '#7fd6a3' : '#ff9a8f', marginLeft: 6 }}>{hdv.arrow && `${hdv.arrow} `}{hdv.text}</span>}</b>
            : <b>{metric.fmt(hj)} <span style={{ fontSize: 11, color: '#b9c2bd', marginLeft: 6 }}>projected</span></b>}
          {hp != null && <span className="m">{prevLabel} {metric.fmt(hp)}</span>}
        </div>
      )}
    </div>
  )
}

export default function SalesTrend({ data, filters, prevLoaders }) {
  const m = salesMetrics(data)
  const secRef = useRef(null)
  const [narrow, setNarrow] = useState(false) // card narrower than 760 px (1280 with the sidebar open): smaller values, no sparklines
  useEffect(() => { const el = secRef.current; if (!el) return; const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 740)); ro.observe(el); return () => ro.disconnect() }, [])
  const [sel, setSel] = useState('gross')
  const [includeToday, setIncludeToday] = useState(false)
  const rangeKey = `${filters?.start}|${filters?.end}`
  const [grp, setGrp] = useState({ key: rangeKey, v: defaultGroupBy(filters?.start, filters?.end) })
  const groupBy = grp.key === rangeKey ? grp.v : defaultGroupBy(filters?.start, filters?.end) // a new range goes back to the length-based default
  const { pr, prev, loading, failed } = useSalesPrev(data, filters, prevLoaders)

  const rows = dailyRows(data.dailyArr, data.chMap, m.netRevenueCalc, m.totalRev)
  const today = todayIST()
  const { partial, k } = completeDays(rows, filters?.end, today, includeToday)
  const partialLast = partial && groupBy === 'daily'
  const series = trendSeries({ rows, prevGross: data.prevDailyArr, prevRows: prev?.daily, groupBy })
  const totals = { gross: m.totalRev, net: m.netRevenueCalc, orders: m.nOrders, units: m.totalQty, aov: m.blendedAOV, asp: m.blendedASP, returnPct: m.totalReturnPct }
  let deltas = failed ? null : tileDeltas({ totals, prev, rows, prevRows: prev?.daily || [], k, partial, includeToday })
  const early = !prev && !failed && !partial // gross + orders are already in the payload
  if (early) deltas = { gross: data.prevRev > 0 ? pctChange(m.totalRev, data.prevRev) : null, orders: (data.prevOrders || 0) > 0 ? pctChange(m.nOrders, data.prevOrders) : null }

  const money = { fmt, axis: fmt }, countFmt = { fmt: fmtN, axis: fmtN }, inr = { fmt: rupees, axis: rupees }
  const tiles = [
    { key: 'gross', label: 'Gross rev', value: fmt(m.totalRev), d: deltas?.gross, cur: r => r.revenue, prev: r => r.prevRevenue, color: G, ...money, tip: `Gross revenue, incl. GST · ${SCOPE}` },
    { key: 'net', label: 'Net rev', value: fmt(m.netRevenueCalc), d: deltas?.net, cur: r => r.netRevenue, prev: r => r.prevNetRevenue ?? null, color: '#0D9E68', ...money, tip: `Net revenue after cancellations, RTO, returns, CIR and GST · ${SCOPE}` },
    { key: 'orders', label: 'Orders', value: count(m.nOrders), d: deltas?.orders, cur: r => r.orders, prev: r => r.prevOrders ?? null, color: '#7a8a82', ...countFmt, tip: `${fmtN(m.nOrders)} · ${UNITS_AS_ORDERS_TIP}` },
    { key: 'units', label: 'Units', value: count(m.totalQty), d: deltas?.units, cur: r => r.units, prev: r => r.prevUnits ?? null, color: '#7a8a82', ...countFmt, tip: `${fmtN(m.totalQty)} units sold · ${SCOPE}` },
    { key: 'aov', label: 'AOV', value: rupees(m.blendedAOV), d: deltas?.aov, cur: r => (r.orders ? r.revenue / r.orders : null), prev: r => (r.prevOrders && r.prevRevenue != null ? r.prevRevenue / r.prevOrders : null), color: '#7a8a82', ...inr, tip: `Average order value, incl. GST (gross ÷ orders) · ${SCOPE}` },
    { key: 'asp', label: 'ASP', value: rupees(m.blendedASP), d: deltas?.asp, cur: r => (r.units ? r.revenue / r.units : null), prev: r => (r.prevUnits && r.prevRevenue != null ? r.prevRevenue / r.prevUnits : null), color: '#7a8a82', ...inr, tip: `Average selling price per unit, incl. GST · ${SCOPE}` },
    { key: 'returns', label: 'Expected return %', value: `${m.totalReturnPct.toFixed(1)}%`, d: deltas?.returns, lower: true, none: true, tip: `Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. ${SCOPE}. No daily breakdown exists.` },
  ]
  const metric = tiles.find(t => t.key === sel && !t.none) || tiles[0]
  const dLoading = key => loading && !(early && (key === 'gross' || key === 'orders'))

  return (
    <section className={`st${narrow ? ' st-c' : ''}`} aria-label="Sales trend" ref={secRef}>
      <style>{CSS}</style>
      <div className="st-h">
        <h3>Sales trend<span>click a number to chart it</span></h3>
        <Seg as="div" className="st-seg" label="Group by" value={groupBy} onChange={v => setGrp({ key: rangeKey, v })} options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]} />
      </div>
      <div className="st-tiles">
        {tiles.map(t => (
          <Tag key={t.key} t={t} on={!t.none && metric.key === t.key} onPick={() => setSel(t.key)}>
            <span className="st-l">{t.label}</span>
            <span className="st-v">{t.value}</span>
            <span className="st-f">
              <Delta value={t.d} lowerIsBetter={t.lower} unit={t.none ? 'pts' : '%'} loading={dLoading(t.key) && !failed && !(partial && t.none)} blank={failed || (partial && !includeToday && t.none)} />
              {t.none ? null : <Spark values={series.map(t.cur)} color={metric.key === t.key ? G : '#9aa8a1'} />}
            </span>
          </Tag>
        ))}
      </div>
      <Chart rows={series} metric={{ ...metric, label: metric.label }} groupBy={groupBy} partialLast={partialLast} prevStart={pr?.start} />
      <div className="st-leg">
        <span><i />This period</span><span><i className="p" />Previous period{pr ? ` (${fmtDateRangeHuman(pr.start, pr.end, { withYear: false })})` : ''}</span>
        {groupBy === 'daily' && <span><i className="w" />Weekend</span>}
        <span className="sp" />
        {partial && (includeToday
          ? <span>Including today (partial): ▲/▼ compares {rows.length} days, the last one unfinished · <button type="button" onClick={() => setIncludeToday(false)}>exclude today</button></span>
          : <span>Today is partial: ▲/▼ compares {k} complete day{k === 1 ? '' : 's'} with the first {k} of the previous period · <button type="button" onClick={() => setIncludeToday(true)}>include today</button></span>)}
      </div>
    </section>
  )
}
