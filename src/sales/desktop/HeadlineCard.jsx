import { useMemo, useState } from 'react'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { fmtDateRangeHuman, pctChange } from '../../responsive/format.js'
import { trendSeries, todayIST } from '../../overview/desktop/salesTrendData.js'
import { headlineModel } from './headlineData.js'
import { monthPace, paceApplies, prevMonthOf } from '../../overview/desktop/paceData.js'
import { Chart } from '../../overview/desktop/SalesTrend.jsx'
import { useLastMonth } from '../../overview/desktop/useLastMonth.js'
import { UNITS_AS_ORDERS_TIP } from '../../unitsAsOrders.js'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import { Delta } from './ui.jsx'
import { EstimatedPill } from '../../shell/EstimatePieces.jsx'
import { useViewportWidth } from '../../responsive/useBreakpoint.js'

const rupees = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`
const count = v => fmtN(Math.round(v || 0))

const CSS = `
.hc{display:flex;flex-direction:column;gap:0}
.hc .top{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;flex-wrap:wrap}
.hc .lab{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#1f5a3d;display:flex;gap:6px;align-items:center}
.hc .big{display:flex;align-items:center;gap:12px;margin-top:6px}.hc .big b{font-size:clamp(34px,2.6vw,44px);font-weight:700;letter-spacing:-.03em;line-height:1.05;white-space:nowrap}
.hc .ctx{margin-top:8px;font-size:13px;color:#76807b;display:flex;gap:6px 14px;flex-wrap:wrap;align-items:center}.hc .ctx .p{display:inline-flex;gap:5px;align-items:center}
.hc .pace{background:#f6f8f7;border-radius:12px;padding:10px 14px;min-width:300px;flex:0 0 clamp(340px,27vw,380px)}
.hc .top{flex-wrap:nowrap}.hc .top>div:first-child{flex:1 1 0;min-width:0}
@media (max-width:1099px){.hc .top{flex-wrap:wrap}.hc .top>div:first-child{flex:1 1 100%}.hc .pace{flex:0 1 340px}}
.hc .pace .h{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.hc .pace .h span{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;display:inline-flex;gap:6px;align-items:center}
.hc .pace .h b{font-size:22px;letter-spacing:-.02em;white-space:nowrap}
.hc .pbar{height:8px;background:#e3e9e5;border-radius:6px;position:relative;margin:8px 0 6px}.hc .pbar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:#1f5a3d}.hc .pbar u{position:absolute;top:-3px;bottom:-3px;width:2px;background:#18221d}
.hc .pl{display:flex;justify-content:space-between;gap:4px 10px;font-size:11.5px;color:#76807b;flex-wrap:wrap}.hc .pl em{font-style:normal;display:inline-flex;gap:6px;align-items:center}
.hc .pace .pl{flex-wrap:nowrap;gap:4px 6px;font-size:11px;white-space:nowrap}.hc .pace .pl em{gap:4px}
.hc .kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:10px;overflow-x:auto;scrollbar-width:thin}
.hc .kpi{font:inherit;text-align:left;background:none;border:0;border-left:1px solid #e6ebe8;padding:2px 10px 10px 14px;cursor:pointer;min-width:0;position:relative;color:inherit}
.hc .kpi:first-child{border-left:0;padding-left:0}
.hc .kpi.static{cursor:default}
.hc .kpi .l{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;display:flex;gap:6px;align-items:center;white-space:nowrap}
.hc .kpi .l{white-space:normal;line-height:1.2;align-items:flex-start}
@media (max-width:1500px){.hc .kpi .l{min-height:27px}}
.hc .kpi .vr{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;margin-top:4px}
.hc .kpi .v{font-size:clamp(20px,1.6vw,24px);font-weight:700;letter-spacing:-.02em;white-space:nowrap}
.hc .kpi .f{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;margin-top:4px;font-size:12px;color:#76807b}.hc .kpi .f>span[title]{white-space:nowrap;font-size:11.5px}.hc .kpi .f:empty{display:none}.hc .kpi .f>span:not(.dl){white-space:normal;min-width:0}
.hc .kpi[aria-pressed=true] .l{color:#1f5a3d}.hc .kpi[aria-pressed=true]:after{content:'';position:absolute;left:14px;right:auto;bottom:0;width:34px;height:3px;border-radius:3px;background:#1f5a3d}.hc .kpi:first-child[aria-pressed=true]:after{left:0}
.hc .kpi.bad .v{color:#c0392b}.hc .kpi.warn .v{color:#9a6a12}
.hc .cl{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;font-size:12px;color:#76807b}.hc .cl b{color:#1f5a3d}
.hc .cl select{font:inherit;font-size:12.5px;font-weight:600;color:#18221d;border:0;background:none;cursor:pointer}
.hc .leg{display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:11.5px;color:#76807b;margin-top:4px}
.hc .leg i{display:inline-block;width:18px;height:0;border-top:2.5px solid #1f5a3d;vertical-align:middle;margin-right:6px}.hc .leg i.p{border-top:2px dashed #9aa39e}
.hc .leg .sp{flex:1}.hc .leg .dot{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:6px}
.hc .note{font-size:11.5px;color:#b7791f;margin-top:6px}
.hc.rel{position:relative}.hc .olk{position:absolute;top:18px;right:22px;font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0;flex:none;white-space:nowrap}.hc .olk:hover{text-decoration:underline}
`

// The hero card's look, also used by Sales > D2C > Hourly's hero (same .hc markup, hourly numbers).
export { CSS as HEADLINE_CSS }

// cfg (opt-in, channel tabs): { kpis: [keys], ret: {value,status,limit}, extras, chKey, name, lab (headline label), info }
export default function HeadlineCard({ data, filters, prevState, label = 'Gross revenue incl. GST', cfg = null, showPace = true, onOpenSales = null, estimate = null }) {
  const { pr, prev, failed } = prevState
  const [sel, setSel] = useState('gross')
  const rangeKey = `${filters?.start}|${filters?.end}`
  const days = filters?.start && filters?.end ? (Date.parse(filters.end) - Date.parse(filters.start)) / 86400000 + 1 : 0
  const [grp, setGrp] = useState({ key: rangeKey, v: null })
  const groupBy = grp.key === rangeKey && grp.v ? grp.v : days > 90 ? 'monthly' : 'daily'
  const today = todayIST()
  const vw = useViewportWidth()
  const hm = useMemo(() => headlineModel({ data, prev, failed, filters, today, ret: cfg?.ret || null }), [data, prev, failed, filters, today, cfg?.ret])
  const { m, rows, partial, k, deltas: d, prevGross, returns } = hm
  const partialLast = partial && groupBy === 'daily'
  const series = trendSeries({ rows, prevGross: data.prevDailyArr, prevRows: prev?.daily, groupBy })
  const prevName = pr ? fmtDateRangeHuman(pr.start, pr.end, { withYear: false }) : 'previous period'
  const curName = fmtDateRangeHuman(filters.start, filters.end, { withYear: false })

  const applies = paceApplies(filters.start, filters.end, today)
  const pm = applies ? prevMonthOf(filters.start) : null
  const last = useLastMonth(applies, pm?.start, pm?.end, cfg?.chKey || '', cfg?.scope || '')
  const pace = monthPace({ start: filters.start, end: filters.end, rows, today, totalRev: m.totalRev, momRev: data.momRev, lastTotal: last?.total, lastDaily: last?.daily })

  const kpis = [
    { key: 'net', label: 'Net revenue', value: fmt(m.netRevenueCalc), delta: d?.net, was: hm.prevOf.net != null ? `was ${fmt(hm.prevOf.net)}` : '', cur: r => r.netRevenue, prevF: r => r.prevNetRevenue ?? null, f: fmt, tip: 'Net revenue: ex GST, after cancellations, RTO, returns and CIR.' },
    { key: 'orders', label: 'Orders', value: count(m.nOrders), delta: d?.orders, was: hm.prevOf.orders ? `was ${count(hm.prevOf.orders)}` : '', cur: r => r.orders, prevF: r => r.prevOrders ?? null, f: fmtN, tip: !cfg || ['amazon', 'blinkit', 'zepto', 'instamart'].includes(cfg.id) ? UNITS_AS_ORDERS_TIP : 'Orders in the period, all channels.' },
    { key: 'aov', label: 'AOV', value: rupees(m.blendedAOV), delta: d?.aov, was: hm.prevOf.aov != null ? `was ${rupees(hm.prevOf.aov)}` : '', cur: r => (r.orders ? r.revenue / r.orders : null), prevF: r => (r.prevOrders && r.prevRevenue != null ? r.prevRevenue / r.prevOrders : null), f: rupees, sub: data.scopedAOV > 0 ? `6 channels: ${rupees(data.scopedAOV)}` : '',
      tip: `Average order value, all channels: gross revenue ÷ orders.${data.scopedAOV > 0 ? ` For D2C, Amazon Seller Central, Myntra, Flipkart, Firstcry and CRED only it is ${rupees(data.scopedAOV)}.` : ''}` },
    { key: 'asp', label: 'ASP', value: rupees(m.blendedASP), delta: d?.asp, was: hm.prevOf.asp != null ? `was ${rupees(hm.prevOf.asp)}` : '', cur: r => (r.units ? r.revenue / r.units : null), prevF: r => (r.prevUnits && r.prevRevenue != null ? r.prevRevenue / r.prevUnits : null), f: rupees, sub: data.scopedASP > 0 ? `6 channels: ${rupees(data.scopedASP)}` : '',
      tip: `Average selling price, all channels: gross revenue ÷ units.${data.scopedASP > 0 ? ` For the six channels named under AOV it is ${rupees(data.scopedASP)}.` : ''}` },
    { key: 'returns', label: 'Expected return %', value: m.totalReturnPct == null ? '—' : `${m.totalReturnPct.toFixed(1)}%`, delta: d?.returns, unit: 'pts', lower: true, none: true, status: returns.status, was: returns.limit != null ? `limit ${returns.limit}%` : '',
      tip: `Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. Same as the Overview. Change is in points. There is no daily breakdown, so it cannot be charted. For returns already recorded, see Return analysis (Return % booked so far).` },
  ]
  const nm = cfg?.name
  let list = kpis
  if (cfg) {
    const ex = cfg.extras || {}
    const prevM = prev
    const pts = (v, p) => (v != null && p != null ? v - p : null)
    const stat = (key, lab, value, delta, was, tip, extra = {}) => ({ key, label: lab, value, delta, was, tip, none: true, ...extra })
    const byKey = {
      net: { ...kpis[0], tip: `Net revenue of ${nm}: ex GST, after cancellations, RTO, returns and CIR.` },
      orders: { ...kpis[1], tip: `Orders of ${nm} in the period.` },
      aov: { ...kpis[2], sub: '', tip: `Average order value of ${nm}: gross revenue ÷ orders.` },
      asp: { ...kpis[3], sub: '', tip: `Average selling price of ${nm}: gross revenue ÷ units.` },
      returns: { ...kpis[4], label: cfg.ret?.label || kpis[4].label, tip: cfg.ret?.tip || kpis[4].tip, was: m.totalReturnPct == null ? `Not available for ${nm}` : cfg.ret?.limit != null ? `limit ${cfg.ret.limit}%` : '' },
      credit: ex.credit && stat('credit', 'Credit notes (ex GST)', fmt(ex.credit.value), ex.credit.prev != null && ex.credit.prev > 0 ? pctChange(ex.credit.value, ex.credit.prev) : null, ex.credit.pctOfGross != null ? `${ex.credit.pctOfGross.toFixed(1)}% of gross` : '', 'Credit notes issued in the period, ex GST, deducted from Offline net revenue. Credit notes are booked on the credit-note date, not the invoice date. The line under it is credit notes (incl. GST) as a % of gross; the change is vs the previous period (lower is better).', { lower: true }),
      scGross: ex.scGross && stat('scGross', 'SC gross', fmt(ex.scGross.value), ex.scGross.prev > 0 ? pctChange(ex.scGross.value, ex.scGross.prev) : null, ex.scGross.prev != null ? `was ${fmt(ex.scGross.prev)}` : '', 'Seller Central gross revenue incl. GST.'),
      vcGross: ex.vcGross && stat('vcGross', 'VC gross', fmt(ex.vcGross.value), ex.vcGross.prev > 0 ? pctChange(ex.vcGross.value, ex.vcGross.prev) : null, ex.vcGross.prev != null ? `was ${fmt(ex.vcGross.prev)}` : '', 'Vendor Central gross revenue incl. GST (ordered revenue).'),
      aovSC: ex.aovSC && stat('aov', 'AOV (SC)', rupees(ex.aovSC.value), ex.aovSC.prev > 0 ? pctChange(ex.aovSC.value, ex.aovSC.prev) : null, ex.aovSC.prev != null ? `was ${rupees(ex.aovSC.prev)}` : '', 'Seller Central gross revenue ÷ Seller Central orders. Vendor Central has no order count.'),
      delivered: ex.delivered && ex.delivered.value != null && stat('delivered', 'Delivered %', `${ex.delivered.value.toFixed(1)}%`, pts(ex.delivered.value, ex.delivered.prev), '', 'Share of gross revenue Flipkart reports as delivered. Change is in points.', { unit: 'pts' }),
      active: ex.active && stat('active', 'Active products', count(ex.active.value), ex.active.prev != null ? pctChange(ex.active.value, ex.active.prev) : null, '', 'Products (SKUs) with at least one sale in the period, from Myntra\'s report.'),
      upo: stat('upo', 'Units / order', m.nOrders > 0 ? (m.totalQty / m.nOrders).toFixed(2) : '—', prevM && prevM.nOrders > 0 && m.nOrders > 0 ? pctChange(m.totalQty / m.nOrders, prevM.totalQty / prevM.nOrders) : null, prevM && prevM.nOrders > 0 ? `was ${(prevM.totalQty / prevM.nOrders).toFixed(2)}` : '', 'Units ÷ orders.'),
    }
    list = cfg.kpis.map(k => (k === 'aov' && byKey.aovSC && nm === 'Amazon' ? byKey.aovSC : byKey[k])).filter(Boolean)
  }
  const metric = sel === 'gross' ? { key: 'gross', label: 'Gross revenue', cur: r => r.revenue, prev: r => r.prevRevenue, fmt, axis: fmt } : (() => { const x = list.find(q => q.key === sel && !q.none) || kpis[0]; return { key: x.key, label: x.label, cur: x.cur, prev: x.prevF, fmt: x.f, axis: x.f } })()
  const curVals = series.map(metric.cur)
  const done = partialLast ? curVals.slice(0, -1) : curVals
  // Today's (partial) day never counts as best / lowest, whatever the partial flag says: a row dated today or later is left out.
  const valid = done.map((v, i) => [v, i]).filter(([v, i]) => v != null && !(groupBy === 'daily' && series[i]?.date && String(series[i].date).slice(0, 10) >= today))
  const avg = valid.length ? valid.reduce((s, [v]) => s + v, 0) / valid.length : 0
  const best = groupBy === 'daily' && valid.length > 2 ? valid.reduce((a, b) => (b[0] > a[0] ? b : a)) : null
  const low = groupBy === 'daily' && valid.length > 2 ? valid.reduce((a, b) => (b[0] < a[0] ? b : a)) : null
  const dayName = i => fmtDateRangeHuman(series[i].date, series[i].date, { withYear: false })
  const marks = {
    best: best && avg > 0 && best[0] > avg * 1.25 ? { i: best[1], pct: (best[0] / avg - 1) * 100, title: `${dayName(best[1])} best day` } : null,
    low: low && avg > 0 && low[0] < avg * 0.75 ? { i: low[1], pct: (low[0] / avg - 1) * 100, title: `${dayName(low[1])} lowest day` } : null,
  }
  const signed = p => `${p >= 0 ? '+' : '−'}${Math.abs(Math.round(p))}%`
  return (
    <section className={`card hc${!showPace && onOpenSales ? ' rel' : ''}`} aria-label="Sales headline">
      <style>{INFO_CSS}{CSS}</style>
      <div className="top">
        <div style={{ minWidth: 0 }}>
          <div className="lab">{label} <Info label="What is Gross revenue?" text={cfg ? `Gross revenue including GST of ${nm}. Equals the ${nm} row of the Channels table on the Overview for the same dates.${cfg.estDays > 0 ? ` The last ${cfg.estDays} day${cfg.estDays === 1 ? ' is' : 's are'} 7-day rolling estimates (the report has not arrived yet), so the change vs the previous period is shown in grey: it is not a like-for-like ▲/▼.` : ''}` : 'Gross revenue including GST, all channels. Equals the Gross tile on the Overview for the same dates.'} /></div>
          <div className="big"><b>{fmt(m.totalRev)}</b><Delta value={d?.gross} neutral={!!(cfg?.estDays || cfg?.cmpNote)} />{cfg?.cmpNote && <Info label="Compared with all of Amazon" text={cfg.cmpNote} />}{cfg?.estDays > 0 && <EstimatedPill days={cfg.estDays} note={cfg.estTip} />}{!cfg && estimate?.estimatedDays > 0 && <EstimatedPill days={estimate.estimatedDays} note={estimate.note} />}</div>
          <div className="ctx">
            <span>{count(m.nOrders)} orders · {count(m.totalQty)} units{cfg?.note ? ` · ${cfg.note}` : ''}{prevGross > 0 ? ` · ${fmt(prevGross)} in ${prevName}` : ''}</span>
            {data.momRev > 0 && <span className="p">MoM <Delta value={pctChange(m.totalRev, data.momRev)} /></span>}
            {data.yoyRev > 0 && <span className="p">YoY <Delta value={pctChange(m.totalRev, data.yoyRev)} /></span>}
          </div>
        </div>
        {!showPace && onOpenSales && <button type="button" className="olk" onClick={onOpenSales}>Open Sales →</button>}
        {showPace && !cfg?.noPace && pace && (() => { const paceAll = !!(cfg?.scope && last?.all); const allInfo = paceAll ? <Info label="Pace change: compared with all of Amazon" text="Compared with all of Amazon (Seller + Vendor Central): last month's file has no split by account type." /> : null; const estPace = cfg?.estDays > 0 ? <Info label={`Pace change: incl. ${cfg.estDays} estimated day${cfg.estDays === 1 ? '' : 's'}`} text={`Incl. ${cfg.estDays} estimated day${cfg.estDays === 1 ? '' : 's'}. ${cfg.estTip}`} /> : null; return (
          <div className="pace">
            <div className="h"><span>{pace.monthLabel} pace <Info label="How is the pace worked out?" text={`Sales so far ÷ ${pace.k} complete days × ${pace.dim} days in ${pace.monthLabel}. The marker shows ${pace.prevMonthLabel} at the same point.`} /></span><b>{fmt(pace.projected)}</b></div>
            <div className="pbar" role="img" aria-label={`${pace.fillPct.toFixed(0)}% of the projected month is done`}><i style={{ width: `${pace.fillPct}%` }} />{pace.markPct != null && <u style={{ left: `${pace.markPct}%` }} />}</div>
            <div className="pl">
              <em>vs {pace.prevMonthShort} at this point {pace.vsAtPoint != null ? <Delta value={pace.vsAtPoint} neutral={!!cfg?.estDays || paceAll} /> : '—'}{estPace}{allInfo}</em>
              <em>vs {pace.prevMonthShort} total {pace.vsLast != null ? <Delta value={pace.vsLast} neutral={!!cfg?.estDays || paceAll} /> : last ? '—' : '…'}{estPace}{allInfo}</em>
            </div>
          </div>
        ) })()}
      </div>
      <div className="kpis" role="group" aria-label="Click a number to chart it" style={{ gridTemplateColumns: `repeat(${Math.max(1, list.length)},minmax(0,1fr))` }}>
        {list.map(q => {
          const st = q.status === 'bad' ? 'bad' : q.status === 'warn' ? 'warn' : ''
          const body = <>
            <span className="l">{q.label}<Info label={`What is ${q.label}?`} text={q.tip} /></span>
            <span className="vr"><span className="v">{q.value}</span><Delta value={q.delta} lowerIsBetter={q.lower} unit={q.unit} neutral={!!(cfg?.estDays || cfg?.cmpNote) && q.key !== 'returns'} /></span>
            <span className="f">{cfg?.cmpNote && q.key !== 'returns' && <Info label={`${q.label}: compared with all of Amazon`} text={cfg.cmpNote} />}{cfg?.estDays > 0 && q.key !== 'returns' && ['net', 'orders', 'aov', 'asp'].includes(q.key) && <Info label={`${q.label}: incl. ${cfg.estDays} estimated day${cfg.estDays === 1 ? '' : 's'}`} text={`Incl. ${cfg.estDays} estimated day${cfg.estDays === 1 ? '' : 's'}. ${cfg.estTip}`} />}{q.sub ? <span title={q.sub}>{q.sub}</span> : q.was ? <span>{q.was}</span> : null}</span>
          </>
          return q.none
            ? <div key={q.key} className={`kpi static ${st}`}>{body}</div>
            : <div key={q.key} role="button" tabIndex={0} className={`kpi ${st}`} aria-pressed={sel === q.key} onClick={() => setSel(sel === q.key ? 'gross' : q.key)} onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSel(sel === q.key ? 'gross' : q.key) } }}>{body}</div>
        })}
      </div>
      <div className="cl">
        <span>Charting <b>{metric.key === 'gross' ? 'gross revenue' : metric.label}</b> · click any number above to chart it</span>
        <select aria-label="Group the chart by" value={groupBy} onChange={e => setGrp({ key: rangeKey, v: e.target.value })}>
          <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        </select>
      </div>
      <Chart rows={series} metric={metric} groupBy={groupBy} partialLast={partialLast} prevStart={pr?.start} height={vw >= 1440 ? 260 : 200} shade={false} marks={marks} estFrom={cfg?.estDays > 0 ? series.length - cfg.estDays : null} />
      <div className="leg">
        <span><i />{curName}</span><span><i className="p" />{prevName}</span><span className="sp" />
        {marks.best && <span><span className="dot" style={{ background: '#1f8a4c' }} />{dayName(marks.best.i)} best day · {signed(marks.best.pct)} vs average</span>}
        {marks.low && <span><span className="dot" style={{ background: '#c0392b' }} />{dayName(marks.low.i)} lowest · {signed(marks.low.pct)} vs average</span>}
      </div>
      {partial && <div className="note">Today is partial: ▲/▼ compare {k} complete day{k === 1 ? '' : 's'} with the first {k} of {prevName}, and today is left out of the pace.</div>}
    </section>
  )
}
