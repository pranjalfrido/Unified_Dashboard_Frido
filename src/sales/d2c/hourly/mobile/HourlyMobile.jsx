// Sales > D2C > Hourly, phones and tablets (< 1024 px). Same sections and numbers as the desktop layout, stacked:
// controls · live hero (pace bar, live stats) · insights (swipe) · KPI tiles · chart (+ stats) · hour list ·
// payment mix · traffic sources · top products · footer. The phone header (‹ D2C · Hourly sales) is in App.jsx.
import { useMemo, useState } from 'react'
import { ComposedChart, Bar, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { C, fmt, fmtN } from '../../../../utils.js'
import { HOURLY_STORES, istClock, hourLabel, hourRange, shortDate, tableRows, REFRESH_MS } from '../hourlyModel.js'
import { projection, liveStats, insightCards, chartRows, chartStats, kpiTiles, paymentView, sourceView, productView, familyView, fmtAov, minutesIn } from '../insights.js'
import { HOURLY_THRESHOLDS as T } from '../thresholds.js'
import { Delta, Seg, PaceBar, CompareBars, MiniBars } from '../ui.jsx'
import { SHARED_CSS, TAG_STYLE_LIGHT, PAY_COLORS, GOOD, BAD } from '../theme.js'

const CSS = `
.hrm{display:flex;flex-direction:column;gap:12px;padding:4px 0 24px}
.hrm .ctl{display:flex;flex-direction:column;gap:8px}
.hrm .ctl .seg{display:flex}.hrm .ctl .seg button{flex:1}
.hrm .ctl .row{display:flex;gap:8px}
.hrm .ctl input{flex:1;font:inherit;font-size:13px;border:1px solid var(--b2,#CBD8D3);border-radius:10px;padding:0 10px;height:36px;background:var(--card,#fff);color:var(--t1,#16211D);min-width:0}
.hrm .hero{border-radius:18px;padding:16px;color:#fff;background:linear-gradient(140deg,var(--acc,#1F6F5C) 0%,var(--acd,#0E3F34) 100%);display:flex;flex-direction:column;gap:14px;box-shadow:var(--sh2)}
.hrm .hero .k{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:700;letter-spacing:.08em;opacity:.92}
.hrm .hero .big{font-size:36px;font-weight:700;letter-spacing:-.02em;line-height:1.05;margin:6px 0}
.hrm .hero .vs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;opacity:.95}
.hrm .hero .ls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.hrm .hero .ls>div{background:rgba(255,255,255,.1);border-radius:10px;padding:7px 8px;min-width:0}
.hrm .hero .ls .t{font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;opacity:.8;line-height:1.25}
.hrm .hero .ls .v{font-size:14px;font-weight:700;margin-top:3px;white-space:nowrap}
.hrm .hero .ls .s{font-size:11px;opacity:.85;margin-top:1px}
.hrm .hero .acts{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.hrm .hero .hb{font:inherit;font-size:12.5px;font-weight:700;border-radius:10px;padding:8px 12px;border:0;background:#fff;color:var(--acd,#0E3F34);cursor:pointer}
.hrm .hero .nx{font-size:11.5px;opacity:.8}
.hrm .hero .pace .lbl{flex-direction:column;gap:2px}
.hrm .insw{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -12px;padding:0 12px 4px;scrollbar-width:none}
.hrm .insw::-webkit-scrollbar{display:none}
.hrm .ic{flex:0 0 82%;scroll-snap-align:start;padding:12px 14px;display:flex;flex-direction:column;gap:5px}
.hrm .ic h4{margin:0;font-size:14px;line-height:1.3}
.hrm .ic p{margin:0;font-size:12.5px;color:var(--t2,#42544E);line-height:1.4}
.hrm .kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.hrm .kpi{padding:12px;display:flex;flex-direction:column;gap:7px;min-width:0}
.hrm .kpi.wide{grid-column:1/-1}
.hrm .kpi .h{display:flex;justify-content:space-between;align-items:center;gap:6px}
.hrm .kpi .l{font-size:11px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.04em}
.hrm .kpi .v{font-size:21px;font-weight:700;letter-spacing:-.02em}
.hrm .kpi .c{font-size:11.5px;color:var(--t2,#42544E);line-height:1.35}
.hrm .kpi .mini{height:20px}
.hrm .sec{padding:14px}
.hrm .sh{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.hrm .sh h3{margin:0;font-size:15px}
.hrm .sh p{margin:2px 0 0;font-size:11.5px;color:var(--t3,#72847E)}
.hrm .tg{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.hrm .tg .seg button{padding:5px 10px;font-size:12px}
.hrm .lg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11.5px;color:var(--t2,#42544E);margin-bottom:6px}
.hrm .lg span{display:inline-flex;align-items:center;gap:5px}
.hrm .sw{width:9px;height:9px;border-radius:3px;display:inline-block}
.hrm .swd{width:11px;height:9px;border-radius:3px;display:inline-block;border:1.5px dashed var(--acc,#1F6F5C)}
.hrm .swl{width:14px;border-top:2px dashed var(--t3,#72847E);display:inline-block}
.hrm .cst{display:flex;flex-direction:column;gap:0;margin-top:8px;border-top:1px solid var(--b1,#E2E9E6)}
.hrm .cst>div{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:9px 0;border-bottom:1px solid var(--b1,#E2E9E6)}
.hrm .cst>div:last-child{border-bottom:0}
.hrm .cst .t{font-size:12.5px;color:var(--t2,#42544E)}
.hrm .cst .t small{display:block;color:var(--t3,#72847E);font-size:11.5px}
.hrm .cst .v{font-size:15px;font-weight:700;white-space:nowrap;text-align:right}
.hrm table{width:100%;border-collapse:collapse}
.hrm th{font-size:10px;font-weight:700;color:var(--t3,#72847E);letter-spacing:.05em;text-transform:uppercase;text-align:left;padding:0 6px 6px;border-bottom:1px solid var(--b1,#E2E9E6);white-space:nowrap}
.hrm td{padding:8px 6px;border-bottom:1px solid var(--b1,#E2E9E6);white-space:nowrap;font-size:12.5px}
.hrm tr.cur td{background:var(--acl,#E6F2EE)}
.hrm tfoot td{font-weight:700;border-bottom:0;border-top:2px solid var(--b2,#CBD8D3)}
.hrm .r{text-align:right}
.hrm .lv{font-size:9px;font-weight:800;letter-spacing:.06em;color:#fff;background:var(--acc,#1F6F5C);border-radius:4px;padding:1px 4px;margin-left:5px;vertical-align:1px}
.hrm .li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;padding:10px 0;border-bottom:1px solid var(--b1,#E2E9E6);align-items:center}
.hrm .li:last-child{border-bottom:0}
.hrm .li .a{font-weight:600;font-size:13px;min-width:0;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.hrm .li .s{font-size:11.5px;color:var(--t3,#72847E);grid-column:1}
.hrm .li .vv{text-align:right;font-weight:700;font-size:13.5px;white-space:nowrap}
.hrm .li .dd{text-align:right;grid-column:2}
.hrm .li .bar{grid-column:1/-1;height:4px;border-radius:2px;background:var(--hov,#F2F6F4);position:relative;overflow:hidden}
.hrm .li .bar i{position:absolute;left:0;top:0;bottom:0;background:var(--acc,#1F6F5C);opacity:.8}
.hrm .li.click{cursor:pointer}
.hrm .pst{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}
.hrm .pst>div{background:var(--hov,#F2F6F4);border-radius:10px;padding:8px 10px}
.hrm .pst .t{font-size:10.5px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.04em}
.hrm .pst .v{font-size:15px;font-weight:700;margin-top:2px}
.hrm .pst .s{font-size:11.5px;color:var(--t2,#42544E)}
.hrm .famw{display:flex;gap:8px;overflow-x:auto;margin:0 -14px 10px;padding:0 14px 2px;scrollbar-width:none}
.hrm .famw::-webkit-scrollbar{display:none}
.hrm .famw>div{flex:0 0 46%;border:1px solid var(--b1,#E2E9E6);border-radius:12px;padding:9px 10px;min-width:0}
.hrm .famw .n{font-size:12px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hrm .famw .v{font-size:15px;font-weight:700;margin-top:2px}
.hrm .famw .b{height:4px;border-radius:2px;background:var(--hov,#F2F6F4);margin-top:6px;position:relative;overflow:hidden}
.hrm .famw .b i{position:absolute;left:0;top:0;bottom:0;background:var(--acc,#1F6F5C)}
.hrm .lk{font:inherit;font-size:12.5px;font-weight:700;color:var(--acc,#1F6F5C);background:none;border:0;padding:8px 0 0;cursor:pointer}
.hrm .foot{font-size:11.5px;color:var(--t3,#72847E);line-height:1.55;margin:0}
.hrm .foot b{color:var(--t2,#42544E);font-weight:600}
@media (min-width:600px){
  .hrm .kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.hrm .kpi.wide{grid-column:auto}
  .hrm .ic{flex-basis:46%}.hrm .famw>div{flex-basis:30%}
  .hrm .g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:stretch}
  .hrm .hero .big{font-size:40px}
}
.hrm .g2{display:flex;flex-direction:column;gap:12px}
@media (min-width:600px){.hrm .g2{display:grid}}
`

function Hero({ data, rows, at, canAsk, onAsk }) {
  const t = data.totals
  const proj = projection(data)
  const ls = liveStats(data, rows)
  const next = at ? istClock(new Date(at + REFRESH_MS).toISOString()) : null
  const pn = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  const tiles = data.isToday
    ? [
        ls.lastFull && { t: `Last hour · ${hourLabel(ls.lastFull.hour)}`, v: fmt(ls.lastFull.rev), s: <Delta cur={ls.lastFull.rev} prev={ls.lastFull.prevRev} onDark /> },
        ls.thisHour && { t: `This hour · ${ls.thisHour.minutes}m`, v: fmt(ls.thisHour.rev), s: `${fmtN(ls.thisHour.orders)} orders` },
        { t: 'Beating yest.', v: `${ls.beat.n} of ${ls.beat.m}`, s: 'full hours' },
      ].filter(Boolean)
    : [
        ls.peak && { t: 'Best hour', v: fmt(ls.peak.rev), s: hourLabel(ls.peak.hour) },
        { t: `Beating ${pn}`, v: `${ls.beat.n} of ${ls.beat.m}`, s: 'hours' },
        { t: 'Orders', v: fmtN(t.cur.orders), s: `vs ${fmtN(t.cmp.orders)}` },
      ].filter(Boolean)
  return (
    <section className="hero">
      <div>
        <div className="k">{data.isToday ? <><span className="pulse" aria-hidden="true" />REVENUE SO FAR · TILL {istClock(data.cutoff)}</> : <>DAY TOTAL · {shortDate(data.date).toUpperCase()}</>}</div>
        <div className="big tn">{fmt(t.cur.rev)}</div>
        <div className="vs"><Delta cur={t.cur.rev} prev={t.cmp.rev} onDark />vs {fmt(t.cmp.rev)} {data.isToday ? 'yesterday at this time' : `on ${pn}`}</div>
      </div>
      {proj && <PaceBar proj={proj} />}
      <div className="ls">{tiles.map(x => <div key={x.t}><div className="t">{x.t}</div><div className="v tn">{x.v}</div><div className="s">{x.s}</div></div>)}</div>
      {(canAsk || (data.isToday && next)) && (
        <div className="acts">
          {canAsk && <button type="button" className="hb" onClick={() => onAsk(data)}>✦ Ask NavAI</button>}
          {data.isToday && next && <span className="nx">Next update ≈ {next}</span>}
        </div>
      )}
    </section>
  )
}

function Insights({ data, rows }) {
  const cards = insightCards(data, rows)
  if (!cards.length) return null
  return (
    <div className="insw" role="list" aria-label="Insights">
      {cards.map(c => (
        <div key={c.tag} className="card ic" role="listitem">
          <span><span className="tag" style={TAG_STYLE_LIGHT[c.tone]}>{c.tag}</span></span>
          <h4>{c.title}</h4>
          {c.lines.map(l => <p key={l}>{l}</p>)}
        </div>
      ))}
    </div>
  )
}

function Kpis({ data, rows }) {
  const pn = data.isToday ? 'Yest.' : shortDate(data.prevDate)
  return (
    <div className="kpis">
      {kpiTiles(data, rows).map((k, i, all) => (
        <div key={k.k} className={`card kpi${i === all.length - 1 && all.length % 2 ? ' wide' : ''}`}>
          <div className="h"><span className="l">{k.label}</span>{k.deltaPts != null ? <Delta ptsValue={k.deltaPts} /> : <Delta cur={k.cur} prev={k.prev} lowerIsBetter={k.lowerIsBetter} />}</div>
          <div className="v tn">{k.value}</div>
          {k.mini && data.isToday && <MiniBars rows={rows} valueOf={k.mini} />}
          <div className="c">{k.context}</div>
          <CompareBars cur={k.cur} prev={k.prev} fv={k.fv} curLabel={data.isToday ? 'Today' : shortDate(data.date)} prevLabel={pn} lowerIsBetter={k.lowerIsBetter} />
        </div>
      ))}
    </div>
  )
}

function Chart({ data, rows }) {
  const [view, setView] = useState('hourly')
  const [metric, setMetric] = useState('rev')
  const cum = view === 'cum'
  const { rows: cr, peak } = useMemo(() => chartRows(data, rows, metric), [data, rows, metric])
  const st = chartStats(data, rows)
  const f = metric === 'rev' ? fmt : fmtN
  const now = cr.find(r => r.inProgress)
  const pn = data.isToday ? 'Yesterday' : shortDate(data.prevDate)
  return (
    <section className="card sec">
      <div className="sh"><div><h3>{metric === 'rev' ? 'Revenue' : 'Orders'} by hour</h3><p>IST · {pn.toLowerCase()} as the dashed line</p></div></div>
      <div className="tg">
        <Seg label="View" value={view} onChange={setView} options={[['hourly', 'Hourly'], ['cum', 'Cumulative']]} />
        <Seg label="Metric" value={metric} onChange={setMetric} options={[['rev', 'Revenue'], ['orders', 'Orders']]} />
      </div>
      <div className="lg">
        <span><i className="sw" style={{ background: C.acc }} />{data.isToday ? 'Today' : shortDate(data.date)}</span>
        {data.isToday && <span><i className="swd" />Projected</span>}
        <span><i className="swl" />{pn}</span>
      </div>
      <div style={{ width: '100%', height: 220 }}>
        <ResponsiveContainer>
          <ComposedChart data={cr} margin={{ top: 18, right: 4, left: -8, bottom: 0 }} barCategoryGap="14%">
            <defs>
              <pattern id="hrmHatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill={C.acc} fillOpacity="0.06" /><line x1="0" y1="0" x2="0" y2="5" stroke={C.acc} strokeOpacity="0.35" strokeWidth="2" /></pattern>
              <linearGradient id="hrmArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.acc} stopOpacity={0.3} /><stop offset="100%" stopColor={C.acc} stopOpacity={0.02} /></linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: C.t3 }} interval={0} tickFormatter={(v, i) => (i % 6 === 0 ? v : '')} tickLine={false} axisLine={{ stroke: C.border2 }} />
            <YAxis tickFormatter={v => (v ? (metric === 'rev' ? fmt(v).replace('₹', '') : fmtN(Math.round(v))) : '0')} tick={{ fontSize: 10, fill: C.t3 }} width={44} tickLine={false} axisLine={false} />
            <Tooltip formatter={(v, k) => [f(v), { done: 'Today', liveVal: 'This hour so far', liveRest: 'Projected rest of hour', proj: 'Projected', yday: pn, cum: 'Today', projCum: 'Projected', ydayCum: pn }[k] || k]} labelFormatter={(l, p) => (p?.[0] ? hourRange(p[0].payload.hour) : l)} />
            {now && <ReferenceLine x={now.label} stroke={C.acc} strokeDasharray="2 3" label={{ value: 'Now', position: 'top', fill: C.acc, fontSize: 10, fontWeight: 700 }} />}
            {cum ? <>
              <Area dataKey="cum" type="monotone" stroke={C.acc} strokeWidth={2.25} fill="url(#hrmArea)" dot={false} isAnimationActive={false} />
              {data.isToday && <Line dataKey="projCum" type="monotone" stroke={C.acc} strokeDasharray="5 4" strokeWidth={1.75} dot={false} isAnimationActive={false} connectNulls />}
              <Line dataKey="ydayCum" type="monotone" stroke={C.t3} strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </> : <>
              <Bar dataKey="done" stackId="h" fill={C.acc} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="liveVal" stackId="h" fill={C.acc} fillOpacity={0.4} isAnimationActive={false} />
              <Bar dataKey="liveRest" stackId="h" fill="transparent" stroke={C.acc} strokeDasharray="3 2" strokeWidth={1.25} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="proj" stackId="h" fill="url(#hrmHatch)" stroke={C.acc} strokeOpacity={0.5} strokeDasharray="3 2" strokeWidth={1} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Line dataKey="yday" type="monotone" stroke={C.t3} strokeDasharray="4 3" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </>}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="cst">
        <div><span className="t">{st.ahead >= 0 ? 'Ahead of' : 'Behind'} {data.isToday ? 'yesterday' : shortDate(data.prevDate)}<small>{st.beat.n} of {st.beat.m} hours beat it</small></span><span className="v tn" style={{ color: st.ahead >= 0 ? GOOD : BAD }}>{st.ahead >= 0 ? '+' : '−'}{fmt(Math.abs(st.ahead))}</span></div>
        {st.stretch && <div><span className="t">{data.isToday ? "Yesterday's busiest stretch to come" : 'Busiest stretch'}<small>{fmt(st.stretch.value)} {data.isToday ? 'yesterday' : ''}</small></span><span className="v tn">{hourLabel(st.stretch.from)}–{hourLabel(st.stretch.to)}</span></div>}
        {data.isToday && st.toCome != null
          ? <div><span className="t">Still to come today<small>projected day ≈ {fmt(st.projected)}</small></span><span className="v tn">≈ {fmt(st.toCome)}</span></div>
          : peak && <div><span className="t">Peak hour<small>{f(peak.done)}</small></span><span className="v tn">{hourRange(peak.hour)}</span></div>}
      </div>
    </section>
  )
}

function Hours({ data, rows }) {
  const list = tableRows(rows)
  const t = data.totals
  const m = minutesIn(data)
  return (
    <section className="card sec">
      <div className="sh"><div><h3>Hour by hour</h3><p>vs the same hour {data.isToday ? 'yesterday' : `on ${shortDate(data.prevDate)}`}</p></div></div>
      {list.length === 0 ? <p className="muted" style={{ textAlign: 'center', padding: '20px 0', margin: 0 }}>No orders yet today.</p> : (
        <table className="tn">
          <thead><tr><th>Hour</th><th className="r">Orders</th><th className="r">Revenue</th><th className="r">Change</th></tr></thead>
          <tbody>
            {list.map(r => (
              <tr key={r.hour} className={r.inProgress ? 'cur' : undefined}>
                <td><b>{hourLabel(r.hour)}</b>{r.inProgress && <span className="lv">LIVE</span>}</td>
                <td className="r">{fmtN(r.orders)}</td>
                <td className="r"><b>{fmt(r.rev)}</b><div className="muted" style={{ fontSize: 11 }}>{fmt(r.prevRev)}</div></td>
                <td className="r">{r.inProgress ? <span className="muted" style={{ fontSize: 11.5 }}>{m} of 60 min</span> : <Delta cur={r.rev} prev={r.prevRev} />}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r">{fmtN(t.cur.orders)}</td><td className="r">{fmt(t.cur.rev)}</td><td className="r"><Delta cur={t.cur.rev} prev={t.cmp.rev} /></td></tr></tfoot>
        </table>
      )}
    </section>
  )
}

function Payment({ data }) {
  const pv = paymentView(data)
  const pn = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  return (
    <section className="card sec" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="sh"><div><h3>Payment mix</h3><p>% of revenue · % of orders</p></div></div>
      <div className="stk">{pv.rows.map(r => <i key={r.key} style={{ width: `${r.revShare}%`, background: PAY_COLORS[r.key] }} />)}</div>
      <div>
        {pv.rows.map(r => (
          <div key={r.key} className="li">
            <span className="a"><i className="sw" style={{ background: PAY_COLORS[r.key], marginRight: 7 }} />{r.key}</span>
            <span className="vv tn">{fmt(r.rev)}</span>
            <span className="s tn">{r.revShare.toFixed(1)}% of rev · {fmtN(r.orders)} orders ({r.orderShare.toFixed(1)}%)</span>
            <span className="dd"><Delta cur={r.rev} prev={r.prevRev} /></span>
          </div>
        ))}
      </div>
      <div className="pst">
        {pv.codShare && <div><div className="t">COD share of rev</div><div className="v tn">{pv.codShare.cur.toFixed(1)}%</div><div className="s">{pn} {pv.codShare.prev.toFixed(1)}%</div></div>}
        <div><div className="t">Avg order</div><div className="v tn">{fmtAov(pv.aov.prepaid)}</div><div className="s">prepaid · {fmtAov(pv.aov.cod)} COD</div></div>
      </div>
      <div className="ins"><span aria-hidden="true">💡</span><span>{pv.insight}</span></div>
    </section>
  )
}

function Sources({ data }) {
  const [all, setAll] = useState(false)
  const sv = sourceView(data)
  const list = all ? sv.rows : sv.rows.slice(0, T.topSources)
  const max = Math.max(1, ...sv.rows.map(r => r.share))
  return (
    <section className="card sec" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="sh"><div><h3>Traffic sources</h3><p>D2C AOV {fmtAov(sv.d2cAov)} · red AOV = {T.aovGapPct}%+ below</p></div></div>
      <div>
        {list.map(r => (
          <div key={r.key} className="li">
            <span className="a" title={r.raw || r.key}>{r.name}</span>
            <span className="vv tn">{fmt(r.rev)}</span>
            <span className="s tn">{fmtN(r.orders)} orders{r.utm ? '' : ' · no UTM'} · AOV <b style={r.lowAov ? { color: BAD } : undefined}>{fmtAov(r.aov)}</b></span>
            <span className="dd"><Delta cur={r.rev} prev={r.prevRev} /></span>
            <span className="bar"><i style={{ width: `${r.share / max * 100}%` }} /></span>
          </div>
        ))}
      </div>
      {sv.rows.length > T.topSources && <button type="button" className="lk" style={{ alignSelf: 'flex-start', marginBottom: 8 }} onClick={() => setAll(a => !a)}>{all ? 'Show top 5' : `All ${sv.rows.length} →`}</button>}
      {sv.insight && <div className="ins"><span aria-hidden="true">💡</span><span>{sv.insight}</span></div>}
    </section>
  )
}

function Products({ data, onOpenProduct }) {
  const [mode, setMode] = useState('variants')
  const [all, setAll] = useState(false)
  const prods = productView(data)
  const fams = familyView(data)
  const list = mode === 'variants' ? prods : fams
  const vis = all ? list : list.slice(0, T.topProducts)
  const max = Math.max(1, ...list.map(r => r.share))
  return (
    <section className="card sec">
      <div className="sh"><div><h3>Top products</h3><p>Share of product sales ({fmt(data.productTotals?.value || 0)})</p></div></div>
      <div className="tg"><Seg label="Group" value={mode} onChange={v => { setMode(v); setAll(false) }} options={[['variants', 'Variants'], ['families', 'Families']]} /></div>
      <div className="famw">
        {fams.slice(0, 4).map(f => (
          <div key={f.family}><div className="n">{f.family}</div><div className="v tn">{fmt(f.value)}</div><div className="muted" style={{ fontSize: 11.5 }}>{f.share.toFixed(1)}%</div><div className="b"><i style={{ width: `${f.share / Math.max(1, fams[0].share) * 100}%` }} /></div></div>
        ))}
      </div>
      <div>
        {vis.map((p, i) => mode === 'variants' ? (
          <div key={p.sku} className="li click" role="button" tabIndex={0} onClick={() => onOpenProduct(p)} onKeyDown={e => { if (e.key === 'Enter') onOpenProduct(p) }}>
            <span className="a">{i + 1}. {p.name}{p.variant && <span className="vchip">{p.variant}</span>}</span>
            <span className="vv tn">{fmt(p.value)}</span>
            <span className="s tn"><span className="mono">{p.sku}</span> · {fmtN(p.units)} units · {p.share.toFixed(1)}%</span>
            <span className="dd"><Delta cur={p.value} prev={p.prevValue} /></span>
            <span className="bar"><i style={{ width: `${p.share / max * 100}%` }} /></span>
          </div>
        ) : (
          <div key={p.family} className="li">
            <span className="a">{i + 1}. {p.family}</span>
            <span className="vv tn">{fmt(p.value)}</span>
            <span className="s tn">{p.variants} variants · {fmtN(p.units)} units · {p.share.toFixed(1)}%</span>
            <span className="dd"><Delta cur={p.value} prev={p.prevValue} /></span>
            <span className="bar"><i style={{ width: `${p.share / max * 100}%` }} /></span>
          </div>
        ))}
      </div>
      {list.length > T.topProducts && <button type="button" className="lk" onClick={() => setAll(a => !a)}>{all ? 'Show top 10' : `Show all ${list.length} →`}</button>}
    </section>
  )
}

export default function HourlyMobile({ data, rows, date, today, setDate, store, setStore, loading, error, reload, at, canAsk, onAsk, onOpenProduct }) {
  return (
    <div className="hrx hrm">
      <style>{SHARED_CSS}{CSS}</style>
      <div className="ctl">
        <Seg label="Store" value={store} onChange={setStore} options={HOURLY_STORES} />
        <div className="row">
          <input type="date" aria-label="Day" value={date} max={today} min="2024-01-01" onChange={e => e.target.value && setDate(e.target.value)} />
          {date !== today && <button type="button" className="btn" onClick={() => setDate(today)}>Today</button>}
          <button type="button" className="btn" onClick={reload} disabled={loading} aria-label="Refresh"><span className={loading ? 'spin' : undefined} aria-hidden="true">↻</span></button>
        </div>
      </div>
      {error && <div className="err">{data ? `Not refreshed: ${error}. Showing the last loaded data.` : `Could not load hourly sales: ${error}`}</div>}
      {!data && loading && <><div className="skel" style={{ height: 300 }} /><div className="skel" style={{ height: 160 }} /><div className="skel" style={{ height: 300 }} /></>}
      {data && <>
        <Hero data={data} rows={rows} at={at} canAsk={canAsk} onAsk={onAsk} />
        <Insights data={data} rows={rows} />
        <Kpis data={data} rows={rows} />
        <Chart data={data} rows={rows} />
        <Hours data={data} rows={rows} />
        <div className="g2"><Payment data={data} /><Sources data={data} /></div>
        <Products data={data} onOpenProduct={onOpenProduct} />
        <p className="foot">
          <b>Source:</b> Shopify orders, MyFrido + Mobility stores (POS excluded, cancelled included), synced every 30–40 min{data.isToday && data.cutoff ? `; last sync ${istClock(data.cutoff)} IST` : ''}.
          {' '}<b>Projection:</b> yesterday's remaining hours × today's pace. <b>Product value:</b> price × qty − item discount; share is out of all products.
        </p>
      </>}
    </div>
  )
}
