// Sales > D2C > Hourly, desktop (≥ 1024 px). Structure per HOURLY_PAGE_PROMPT.md:
// store row · live hero + auto insights · 5 KPI tiles · revenue by hour (+ 3 stat tiles) · hour by hour ·
// payment mix + traffic sources · top products · footer. The app header (title, date, "vs", Live pill) is in App.jsx.
import { useMemo, useState } from 'react'
import { ComposedChart, Bar, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceDot } from 'recharts'
import { C, fmt, fmtN } from '../../../../utils.js'
import { HOURLY_STORES, istClock, hourLabel, hourRange, shortDate, tableRows, REFRESH_MS } from '../hourlyModel.js'
import { projection, liveStats, insightCards, chartRows, chartStats, kpiTiles, paymentView, sourceView, productView, familyView, fmtAov, minutesIn } from '../insights.js'
import { HOURLY_THRESHOLDS as T } from '../thresholds.js'
import { Delta, Seg, PaceBar, CompareBars, MiniBars } from '../ui.jsx'
import { SHARED_CSS, TAG_STYLE, PAY_COLORS, GOOD, BAD } from '../theme.js'

const CSS = `
.hrd{display:flex;flex-direction:column;gap:16px;padding:0}
/* Store row = the same underlined sub-tabs as Sales > D2C (ChannelTabV2 .sr) */
.hrd .srow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-bottom:1px solid #dfe6e2}
.hrd .srow .tb{font:inherit;font-size:14px;font-weight:600;padding:8px 16px;background:none;border:0;border-bottom:2px solid transparent;color:#5d6762;cursor:pointer;margin-bottom:-1px}
.hrd .srow .tb:hover{color:var(--t1,#18221d)}.hrd .srow .tb[aria-selected=true]{color:var(--acc,#1f5a3d);border-bottom-color:var(--acc,#1f5a3d)}
.hrd .srow .rf{margin:0 0 6px auto;display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:12.5px;font-weight:600;color:var(--acc,#1f5a3d);background:#fff;border:1px solid #cfe0d6;border-radius:999px;padding:6px 14px;cursor:pointer}
.hrd .srow .rf:hover{background:#f2f7f4}.hrd .srow .rf:disabled{opacity:.55;cursor:default}
.hrd .hero{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:20px;padding:20px 22px;border-radius:18px;color:#fff;background:linear-gradient(125deg,var(--acc,#1F6F5C) 0%,var(--acd,#0E3F34) 100%);box-shadow:var(--sh2);min-height:268px}
.hrd .hero .k{display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:700;letter-spacing:.08em;opacity:.92}
.hrd .hero .big{font-size:44px;font-weight:700;letter-spacing:-.025em;line-height:1.05;margin:6px 0 6px}
.hrd .hero .vs{display:flex;align-items:center;gap:8px;font-size:12.5px;opacity:.95;flex-wrap:wrap}
.hrd .hero .left{display:flex;flex-direction:column;gap:12px;min-width:0}
.hrd .hero .ls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.hrd .hero .ls>div{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:8px 10px;min-width:0}
.hrd .hero .ls .t{font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;opacity:.78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrd .hero .ls .v{font-size:15px;font-weight:700;margin-top:2px;white-space:nowrap}
.hrd .hero .ls .s{font-size:11.5px;opacity:.82;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrd .hero .acts{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:auto}
.hrd .hero .hb{font:inherit;font-size:12.5px;font-weight:700;border-radius:10px;padding:7px 12px;border:0;background:#fff;color:var(--acd,#0E3F34);cursor:pointer}
.hrd .hero .hb:hover{opacity:.92}
.hrd .hero .nx{font-size:12px;opacity:.8}
.hrd .hero .right{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:1fr;gap:10px;min-width:0}
.hrd .hero .ic{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:6px;min-width:0}
.hrd .hero .ic h4{margin:0;font-size:14px;font-weight:700;line-height:1.3}
.hrd .hero .ic p{margin:0;font-size:12.5px;opacity:.85;line-height:1.4}
.hrd .hero .empty{grid-column:1/-1;display:flex;align-items:center;justify-content:center;opacity:.75;font-size:13px}
.hrd .kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}
.hrd .kpi{padding:14px 18px;display:flex;flex-direction:column;gap:6px}
.hrd .kpi .h{display:flex;justify-content:space-between;align-items:center;gap:8px}
.hrd .kpi .l{font-size:11.5px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.05em}
.hrd .kpi .vr{display:flex;align-items:flex-end;justify-content:space-between;gap:10px}
.hrd .kpi .v{font-size:24px;font-weight:700;letter-spacing:-.02em;line-height:1.1}
.hrd .kpi .c{font-size:12px;color:var(--t2,#42544E);line-height:1.35;min-height:32px;flex:1}
.hrd .kpi .mini{width:44%;max-width:120px}
.hrd .ch{padding:var(--card-pad,20px 22px)}
.hrd .cth{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:10px}
.hrd .cth h3{margin:0;font-size:15px;font-weight:700}
.hrd .cth p{margin:3px 0 0;font-size:12px;color:var(--t3,#72847E)}
.hrd .lg{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--t2,#42544E);margin-top:6px}
.hrd .lg span{display:inline-flex;align-items:center;gap:6px}
.hrd .sw{width:10px;height:10px;border-radius:3px;display:inline-block}
.hrd .swd{width:12px;height:10px;border-radius:3px;display:inline-block;border:1.5px dashed var(--acc,#1F6F5C);background:repeating-linear-gradient(135deg,rgba(var(--acc-rgb,31,111,92),.22) 0 2px,transparent 2px 5px)}
.hrd .swl{width:16px;border-top:2px dashed var(--t3,#72847E);display:inline-block}
.hrd .tg{display:flex;gap:8px;flex-wrap:wrap}
.hrd .cst{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
.hrd .cst>div{background:var(--hov,#F2F6F4);border-radius:12px;padding:10px 12px;min-width:0}
.hrd .cst .t{font-size:11px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.05em}
.hrd .cst .v{font-size:17px;font-weight:700;margin-top:3px}
.hrd .cst .s{font-size:12px;color:var(--t2,#42544E);margin-top:1px}
.hrd table{width:100%;border-collapse:separate;border-spacing:0}
.hrd th{font-size:10.5px;font-weight:700;color:var(--t3,#72847E);letter-spacing:.05em;text-transform:uppercase;text-align:left;padding:0 10px 8px;border-bottom:1px solid var(--b1,#E2E9E6);white-space:nowrap}
.hrd td{padding:7px 10px;border-bottom:1px solid var(--b1,#E2E9E6);vertical-align:middle;white-space:nowrap}
.hrd tbody tr:hover td{background:var(--hov,#F2F6F4)}
.hrd tr.cur td{background:var(--acl,#E6F2EE)}
.hrd tfoot td{position:sticky;bottom:0;background:var(--card,#fff);font-weight:700;border-top:2px solid var(--b2,#CBD8D3);border-bottom:0;padding-top:9px;padding-bottom:9px;z-index:1}
.hrd .r{text-align:right}
.hrd .lv{font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#fff;background:var(--acc,#1F6F5C);border-radius:4px;padding:1px 5px;margin-left:7px;vertical-align:1px}
.hrd .hb2{display:inline-block;position:relative;width:120px;height:8px;border-radius:4px;background:var(--hov,#F2F6F4);vertical-align:middle}
.hrd .hb2 i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:var(--acc,#1F6F5C)}
.hrd .hb2 u{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--t2,#42544E);border-radius:1px}
.hrd .g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}
.hrd .col{display:flex;flex-direction:column;gap:12px}
.hrd .pst{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.hrd .pst>div{background:var(--hov,#F2F6F4);border-radius:12px;padding:10px 12px}
.hrd .pst .t{font-size:11px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.05em}
.hrd .pst .v{font-size:16px;font-weight:700;margin-top:3px}
.hrd .pst .s{font-size:12px;color:var(--t2,#42544E)}
.hrd .lk{font:inherit;font-size:12.5px;font-weight:700;color:var(--acc,#1F6F5C);background:none;border:0;padding:0;cursor:pointer}
.hrd .fam{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.hrd .fam>div{border:1px solid var(--b1,#E2E9E6);border-radius:12px;padding:10px 12px;min-width:0}
.hrd .fam .n{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrd .fam .v{font-size:16px;font-weight:700;margin-top:3px;display:flex;align-items:center;gap:8px}
.hrd .fam .b{height:5px;border-radius:3px;background:var(--hov,#F2F6F4);margin-top:8px;position:relative;overflow:hidden}
.hrd .fam .b i{position:absolute;left:0;top:0;bottom:0;background:var(--acc,#1F6F5C)}
.hrd tr.click{cursor:pointer}
.hrd .pn{font-weight:600;max-width:420px;overflow:hidden;text-overflow:ellipsis;display:inline-block;vertical-align:bottom}
.hrd .foot{font-size:12px;color:var(--t3,#72847E);line-height:1.6;padding:4px 2px}
.hrd .foot b{color:var(--t2,#42544E);font-weight:600}
@media (max-width:1366px){.hrd .hero .big{font-size:40px}.hrd .kpi .v{font-size:22px}.hrd .hero .ic p{font-size:12px}}
@media (max-width:1180px){.hrd .kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.hrd .hero{grid-template-columns:minmax(0,1fr)}.hrd .g2{grid-template-columns:minmax(0,1fr)}.hrd .fam{grid-template-columns:repeat(2,minmax(0,1fr))}}
`

function StoreRow({ store, setStore, loading, reload }) {
  return (
    <div className="srow" role="tablist" aria-label="Store">
      {HOURLY_STORES.map(([v, l]) => <button key={v || 'all'} type="button" role="tab" className="tb" aria-selected={store === v} aria-pressed={store === v} onClick={() => setStore(v)}>{l}</button>)}
      <button type="button" className="rf" onClick={reload} disabled={loading}><span className={loading ? 'spin' : undefined} aria-hidden="true">↻</span>{loading ? 'Updating' : 'Refresh'}</button>
    </div>
  )
}

function Hero({ data, rows, at, canAsk, onAsk }) {
  const t = data.totals
  const proj = projection(data)
  const ls = liveStats(data, rows)
  const cards = insightCards(data, rows)
  const next = at ? istClock(new Date(at + REFRESH_MS).toISOString()) : null
  const pn = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  const tiles = data.isToday
    ? [
        ls.lastFull ? { t: `Last hour · ${hourLabel(ls.lastFull.hour)}`, v: fmt(ls.lastFull.rev), s: <Delta cur={ls.lastFull.rev} prev={ls.lastFull.prevRev} onDark /> } : null,
        ls.thisHour ? { t: `This hour · ${ls.thisHour.minutes} min`, v: fmt(ls.thisHour.rev), s: `${fmtN(ls.thisHour.orders)} orders so far` } : null,
        { t: 'Beat yesterday', v: `${ls.beat.n} of ${ls.beat.m}`, s: 'full hours so far' },
      ].filter(Boolean)
    : [
        ls.peak ? { t: 'Best hour', v: fmt(ls.peak.rev), s: `${hourRange(ls.peak.hour)} · ${fmtN(ls.peak.orders)} orders` } : null,
        { t: `Beat ${pn}`, v: `${ls.beat.n} of ${ls.beat.m}`, s: 'hours with sales' },
        { t: 'Orders', v: fmtN(t.cur.orders), s: <>vs {fmtN(t.cmp.orders)} <Delta cur={t.cur.orders} prev={t.cmp.orders} onDark /></> },
      ].filter(Boolean)
  return (
    <section className="hero" aria-label="Revenue so far and insights">
      <div className="left">
        <div>
          <div className="k">{data.isToday ? <><span className="pulse" aria-hidden="true" />REVENUE SO FAR · TILL {istClock(data.cutoff)}</> : <>DAY TOTAL · {shortDate(data.date).toUpperCase()}</>}</div>
          <div className="big tn">{fmt(t.cur.rev)}</div>
          <div className="vs"><Delta cur={t.cur.rev} prev={t.cmp.rev} onDark />vs {fmt(t.cmp.rev)} {data.isToday ? 'yesterday at this time' : `on ${pn}`} · {fmtN(t.cur.orders)} orders</div>
        </div>
        {proj && <PaceBar proj={proj} />}
        <div className="ls">{tiles.map(x => <div key={x.t}><div className="t" title={x.t}>{x.t}</div><div className="v tn">{x.v}</div><div className="s">{x.s}</div></div>)}</div>
        <div className="acts">
          {canAsk && <button type="button" className="hb" onClick={() => onAsk(data)}>✦ Ask NavAI about {data.isToday ? 'today' : shortDate(data.date)}</button>}
          {data.isToday && next && <span className="nx">Next update ≈ {next}</span>}
        </div>
      </div>
      <div className="right">
        {cards.length === 0 && <div className="ic empty">Insights appear once the first full hour is in.</div>}
        {cards.map(c => (
          <div key={c.tag} className="ic">
            <span><span className="tag" style={TAG_STYLE[c.tone]}>{c.tag}</span></span>
            <h4>{c.title}</h4>
            {c.lines.map(l => <p key={l}>{l}</p>)}
          </div>
        ))}
      </div>
    </section>
  )
}

function Kpis({ data, rows }) {
  const pn = data.isToday ? 'Yesterday' : shortDate(data.prevDate)
  return (
    <div className="kpis">
      {kpiTiles(data, rows).map(k => (
        <div key={k.k} className="card kpi">
          <div className="h"><span className="l">{k.label}</span>{k.deltaPts != null ? <Delta ptsValue={k.deltaPts} /> : <Delta cur={k.cur} prev={k.prev} lowerIsBetter={k.lowerIsBetter} />}</div>
          <div className="vr"><span className="v tn">{k.value}</span>{k.mini && data.isToday && <MiniBars rows={rows} valueOf={k.mini} />}</div>
          <div className="c">{k.context}</div>
          <CompareBars cur={k.cur} prev={k.prev} fv={k.fv} curLabel={data.isToday ? 'Today' : shortDate(data.date)} prevLabel={pn} lowerIsBetter={k.lowerIsBetter} />
        </div>
      ))}
    </div>
  )
}

function RevenueChart({ data, rows }) {
  const [view, setView] = useState('hourly')
  const [metric, setMetric] = useState('rev')
  const cum = view === 'cum'
  const { rows: cr, peak } = useMemo(() => chartRows(data, rows, metric), [data, rows, metric])
  const st = chartStats(data, rows)
  const f = metric === 'rev' ? fmt : fmtN
  const now = cr.find(r => r.inProgress)
  const pn = data.isToday ? 'Yesterday' : shortDate(data.prevDate)
  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const r = payload[0].payload
    const cv = cum ? (r.cum ?? r.projCum) : r.cur, pv = cum ? r.ydayCum : r.prev
    const isProj = !r.live && data.isToday
    return (
      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 12, padding: '10px 12px', fontSize: 12, boxShadow: C.sh3, minWidth: 200 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>{cum ? `Up to ${hourLabel((r.hour + 1) % 24)}` : hourRange(r.hour)}{r.inProgress ? ` · ${minutesIn(data)} of 60 min` : isProj ? ' · projected' : ''}</div>
        {isProj
          ? <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>Projected</span><b>{f(cum ? r.projCum : r.proj)}</b></div>
          : <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>{data.isToday ? 'Today' : shortDate(data.date)}</span><b>{f(cv)}</b></div>}
        {r.inProgress && !cum && r.liveFull != null && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: C.t2 }}><span>Projected full hour</span><span>{f(r.liveFull)}</span></div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 3, color: C.t2 }}><span>{pn}</span><span>{f(pv)}</span></div>
      </div>
    )
  }
  const hatch = <pattern id="hrdHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill={C.acc} fillOpacity="0.06" /><line x1="0" y1="0" x2="0" y2="6" stroke={C.acc} strokeOpacity="0.35" strokeWidth="2" /></pattern>
  return (
    <section className="card ch">
      <div className="cth">
        <div>
          <h3>{metric === 'rev' ? 'Revenue' : 'Orders'} by hour</h3>
          <div className="lg">
            <span><i className="sw" style={{ background: C.acc }} />{data.isToday ? 'Today' : shortDate(data.date)}</span>
            {data.isToday && <span><i className="sw" style={{ background: C.acc, opacity: 0.4 }} />This hour so far</span>}
            {data.isToday && <span><i className="swd" />Projected (yesterday × today's pace)</span>}
            <span><i className="swl" />{pn}</span>
          </div>
        </div>
        <div className="tg">
          <Seg label="View" value={view} onChange={setView} options={[['hourly', 'Hourly'], ['cum', 'Cumulative']]} />
          <Seg label="Metric" value={metric} onChange={setMetric} options={[['rev', 'Revenue'], ['orders', 'Orders']]} />
        </div>
      </div>
      <div style={{ width: '100%', height: 300 }}>
        <ResponsiveContainer>
          <ComposedChart data={cr} margin={{ top: 24, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
            <defs>
              {hatch}
              <linearGradient id="hrdArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.acc} stopOpacity={0.3} /><stop offset="100%" stopColor={C.acc} stopOpacity={0.02} /></linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: C.t3 }} interval={0} tickFormatter={(v, i) => (i % 2 === 0 ? v : '')} tickLine={false} axisLine={{ stroke: C.border2 }} />
            <YAxis tickFormatter={v => (v ? (metric === 'rev' ? fmt(v).replace('₹', '') : fmtN(Math.round(v))) : '0')} tick={{ fontSize: 11, fill: C.t3 }} width={50} tickLine={false} axisLine={false} />
            <Tooltip content={tip} cursor={{ fill: C.hov, opacity: 0.6 }} />
            {now && <ReferenceLine x={now.label} stroke={C.acc} strokeDasharray="2 3" label={{ value: `Now ${istClock(data.cutoff)}`, position: 'top', fill: C.acc, fontSize: 11, fontWeight: 700 }} />}
            {cum ? <>
              <Area dataKey="cum" type="monotone" stroke={C.acc} strokeWidth={2.5} fill="url(#hrdArea)" dot={false} isAnimationActive={false} />
              {data.isToday && <Line dataKey="projCum" type="monotone" stroke={C.acc} strokeDasharray="6 4" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />}
              <Line dataKey="ydayCum" type="monotone" stroke={C.t3} strokeDasharray="4 4" strokeWidth={1.75} dot={false} isAnimationActive={false} />
            </> : <>
              <Bar dataKey="done" stackId="h" fill={C.acc} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false} />
              <Bar dataKey="liveVal" stackId="h" fill={C.acc} fillOpacity={0.4} maxBarSize={34} isAnimationActive={false} />
              <Bar dataKey="liveRest" stackId="h" fill="transparent" stroke={C.acc} strokeDasharray="4 3" strokeWidth={1.5} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false} />
              <Bar dataKey="proj" stackId="h" fill="url(#hrdHatch)" stroke={C.acc} strokeOpacity={0.55} strokeDasharray="4 3" strokeWidth={1.25} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false} />
              <Line dataKey="yday" type="monotone" stroke={C.t3} strokeDasharray="5 4" strokeWidth={1.75} dot={false} isAnimationActive={false} />
              {peak && <ReferenceDot x={peak.label} y={peak.done} r={0} label={{ value: `Peak · ${f(peak.done)}`, position: 'top', fill: C.t1, fontSize: 11, fontWeight: 700 }} />}
            </>}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="cst">
        <div>
          <div className="t">{st.ahead >= 0 ? 'Ahead of' : 'Behind'} {data.isToday ? 'yesterday' : shortDate(data.prevDate)}</div>
          <div className="v tn" style={{ color: st.ahead >= 0 ? GOOD : BAD }}>{st.ahead >= 0 ? '+' : '−'}{fmt(Math.abs(st.ahead))}</div>
          <div className="s">{st.beat.n} of {st.beat.m} {data.isToday ? 'full ' : ''}hours beat {data.isToday ? 'yesterday' : 'the day before'}</div>
        </div>
        <div>
          <div className="t">{data.isToday ? "Yesterday's busiest stretch still to come" : 'Busiest stretch of the day'}</div>
          {st.stretch ? <><div className="v tn">{hourLabel(st.stretch.from)}–{hourLabel(st.stretch.to)}</div><div className="s">{fmt(st.stretch.value)} {data.isToday ? 'yesterday' : `in ${st.stretch.hours} hours`}</div></> : <><div className="v">—</div><div className="s">The day is almost over</div></>}
        </div>
        <div>
          {data.isToday && st.toCome != null
            ? <><div className="t">Still to come today</div><div className="v tn">≈ {fmt(st.toCome)}</div><div className="s">projected day ≈ {fmt(st.projected)}</div></>
            : <><div className="t">Peak hour</div><div className="v tn">{peak ? hourRange(peak.hour) : '—'}</div><div className="s">{peak ? f(peak.done) : ''}</div></>}
        </div>
      </div>
    </section>
  )
}

function HourTable({ data, rows }) {
  const list = tableRows(rows)
  const max = Math.max(1, ...list.map(r => Math.max(r.rev, r.prevRev)))
  const t = data.totals
  const pn = data.isToday ? 'Yesterday' : shortDate(data.prevDate)
  const m = minutesIn(data)
  return (
    <section className="card ch">
      <div className="cth"><div><h3>Hour by hour</h3><p>Bar = revenue · tick = same hour {data.isToday ? 'yesterday' : `on ${shortDate(data.prevDate)}`} · running total {data.isToday ? 'today / yesterday' : `${shortDate(data.date)} / ${shortDate(data.prevDate)}`}</p></div></div>
      {list.length === 0 ? <div className="muted" style={{ padding: '28px 0', textAlign: 'center' }}>No orders yet today.</div> : (
        <table className="tn">
          <thead><tr>
            <th>Hour</th><th className="r">Orders</th><th>Revenue vs {pn.toLowerCase()}</th><th className="r">{data.isToday ? 'Today' : shortDate(data.date)} ₹</th><th className="r">{pn} ₹</th><th className="r">Change</th><th className="r">AOV</th><th className="r">Running total</th>
          </tr></thead>
          <tbody>
            {list.map(r => (
              <tr key={r.hour} className={r.inProgress ? 'cur' : undefined}>
                <td><b>{hourRange(r.hour)}</b>{r.inProgress && <span className="lv">LIVE</span>}</td>
                <td className="r">{fmtN(r.orders)}</td>
                <td><span className="hb2"><i style={{ width: `${r.rev / max * 100}%`, opacity: r.inProgress ? 0.45 : 1 }} /><u style={{ left: `calc(${Math.min(100, r.prevRev / max * 100)}% - 1px)` }} /></span></td>
                <td className="r"><b>{fmt(r.rev)}</b></td>
                <td className="r muted">{fmt(r.prevRev)}</td>
                <td className="r">{r.inProgress ? <span className="muted">filling · {m} of 60 min</span> : <Delta cur={r.rev} prev={r.prevRev} />}</td>
                <td className="r">{r.orders ? fmtAov(r.aov) : '—'}</td>
                <td className="r">{fmt(r.cum)} <span className="muted">/ {fmt(r.prevCum)}</span></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr>
            <td>Total{data.isToday ? ` till ${istClock(data.cutoff)}` : ''}</td><td className="r">{fmtN(t.cur.orders)}</td><td /><td className="r">{fmt(t.cur.rev)}</td>
            <td className="r muted">{fmt(t.cmp.rev)}</td><td className="r"><Delta cur={t.cur.rev} prev={t.cmp.rev} /></td><td className="r">{fmtAov(t.cur.aov)}</td><td />
          </tr></tfoot>
        </table>
      )}
    </section>
  )
}

function PaymentCard({ data }) {
  const pv = paymentView(data)
  const pn = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  return (
    <section className="card ch col">
      <div className="cth" style={{ marginBottom: 0 }}><div><h3>Payment mix</h3><p>% of revenue and % of orders, change vs {pn}</p></div></div>
      <div className="stk" role="img" aria-label={pv.rows.map(r => `${r.key} ${r.revShare.toFixed(0)}% of revenue`).join(', ')}>
        {pv.rows.map(r => <i key={r.key} style={{ width: `${r.revShare}%`, background: PAY_COLORS[r.key] }} title={`${r.key} ${r.revShare.toFixed(1)}%`} />)}
      </div>
      <table className="tn">
        <thead><tr><th>Type</th><th className="r">Revenue</th><th className="r">% of rev</th><th className="r">Orders</th><th className="r">% of orders</th><th className="r">Change</th></tr></thead>
        <tbody>
          {pv.rows.map(r => (
            <tr key={r.key}>
              <td><i className="sw" style={{ background: PAY_COLORS[r.key], marginRight: 8, verticalAlign: -1, width: 10, height: 10, borderRadius: 3, display: 'inline-block' }} /><b>{r.key}</b></td>
              <td className="r"><b>{fmt(r.rev)}</b></td>
              <td className="r">{r.revShare.toFixed(1)}%</td>
              <td className="r">{fmtN(r.orders)}</td>
              <td className="r">{r.orderShare.toFixed(1)}%</td>
              <td className="r"><Delta cur={r.rev} prev={r.prevRev} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pst">
        {pv.codShare && <div><div className="t">COD share of revenue</div><div className="v tn">{pv.codShare.cur.toFixed(1)}% <Delta ptsValue={pv.codShare.cur - pv.codShare.prev} lowerIsBetter /></div><div className="s">{pn} {pv.codShare.prev.toFixed(1)}%</div></div>}
        <div><div className="t">Average order</div><div className="v tn">{fmtAov(pv.aov.prepaid)} <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>prepaid</span></div><div className="s">{fmtAov(pv.aov.cod)} COD</div></div>
      </div>
      <div className="ins"><span aria-hidden="true">💡</span><span>{pv.insight}</span></div>
    </section>
  )
}

function SourcesCard({ data }) {
  const [all, setAll] = useState(false)
  const sv = sourceView(data)
  const list = all ? sv.rows : sv.rows.slice(0, T.topSources)
  const max = Math.max(1, ...sv.rows.map(r => r.share))
  return (
    <section className="card ch col">
      <div className="cth" style={{ marginBottom: 0 }}>
        <div><h3>Traffic sources</h3><p>UTM source; orders without one by Shopify channel · D2C AOV {fmtAov(sv.d2cAov)}</p></div>
        {sv.rows.length > T.topSources && <button type="button" className="lk" onClick={() => setAll(a => !a)}>{all ? 'Top 5' : `All ${sv.rows.length} →`}</button>}
      </div>
      <div style={all ? { maxHeight: 360, overflow: 'auto' } : undefined}>
        <table className="tn">
          <thead><tr><th>Source</th><th>Share of revenue</th><th className="r">Revenue</th><th className="r">AOV</th><th className="r">Change</th></tr></thead>
          <tbody>
            {list.map(r => (
              <tr key={r.key}>
                <td title={r.raw || r.key}><b>{r.name}</b><div className="muted" style={{ fontSize: 11.5 }}>{fmtN(r.orders)} orders{r.utm ? '' : ' · no UTM'}</div></td>
                <td><span className="shb"><i style={{ width: `${r.share / max * 100}%` }} /></span>{r.share.toFixed(1)}%</td>
                <td className="r"><b>{fmt(r.rev)}</b></td>
                <td className="r" style={r.lowAov ? { color: BAD, fontWeight: 700 } : undefined} title={r.lowAov ? `More than ${T.aovGapPct}% below the D2C AOV` : undefined}>{fmtAov(r.aov)}</td>
                <td className="r"><Delta cur={r.rev} prev={r.prevRev} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sv.insight && <div className="ins"><span aria-hidden="true">💡</span><span>{sv.insight}</span></div>}
    </section>
  )
}

function ProductsCard({ data, onOpenProduct }) {
  const [mode, setMode] = useState('variants')
  const [all, setAll] = useState(false)
  const prods = productView(data)
  const fams = familyView(data)
  const list = mode === 'variants' ? prods : fams
  const vis = all ? list : list.slice(0, T.topProducts)
  const max = Math.max(1, ...list.map(r => r.share))
  const pn = data.isToday ? 'yesterday at this time' : shortDate(data.prevDate)
  return (
    <section className="card ch">
      <div className="cth">
        <div><h3>Top products {data.isToday ? 'today' : shortDate(data.date)}</h3><p>Share of product sales ({fmt(data.productTotals?.value || 0)} line value across all products) · change vs {pn}</p></div>
        <Seg label="Group" value={mode} onChange={v => { setMode(v); setAll(false) }} options={[['variants', 'Variants'], ['families', 'Product families']]} />
      </div>
      <div className="fam">
        {fams.slice(0, 4).map(f => (
          <div key={f.family}>
            <div className="n" title={f.family}>{f.family}</div>
            <div className="v tn">{fmt(f.value)} <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{f.share.toFixed(1)}%</span></div>
            <div className="b"><i style={{ width: `${f.share / Math.max(1, fams[0].share) * 100}%` }} /></div>
          </div>
        ))}
      </div>
      <table className="tn">
        <thead><tr>
          <th style={{ width: 36 }}>#</th><th>{mode === 'variants' ? 'Product' : 'Product family'}</th><th className="r">Units</th>
          {mode === 'variants' ? <th className="r">Orders</th> : <th className="r">Variants</th>}<th>Share</th><th className="r">Value</th><th className="r">Change</th>
        </tr></thead>
        <tbody>
          {vis.map((p, i) => mode === 'variants' ? (
            <tr key={p.sku} className="click" tabIndex={0} onClick={() => onOpenProduct(p)} onKeyDown={e => { if (e.key === 'Enter') onOpenProduct(p) }} title="Hourly sales and stock">
              <td className="muted">{i + 1}</td>
              <td><span className="pn" title={p.title}>{p.name}</span>{p.variant && <span className="vchip">{p.variant}</span>}<div className="mono">{p.sku}</div></td>
              <td className="r">{fmtN(p.units)}</td><td className="r">{fmtN(p.orders)}</td>
              <td><span className="shb"><i style={{ width: `${p.share / max * 100}%` }} /></span>{p.share.toFixed(1)}%</td>
              <td className="r"><b>{fmt(p.value)}</b></td>
              <td className="r"><Delta cur={p.value} prev={p.prevValue} /></td>
            </tr>
          ) : (
            <tr key={p.family}>
              <td className="muted">{i + 1}</td><td><span className="pn">{p.family}</span></td>
              <td className="r">{fmtN(p.units)}</td><td className="r">{p.variants}</td>
              <td><span className="shb"><i style={{ width: `${p.share / max * 100}%` }} /></span>{p.share.toFixed(1)}%</td>
              <td className="r"><b>{fmt(p.value)}</b></td>
              <td className="r"><Delta cur={p.value} prev={p.prevValue} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length > T.topProducts && <div style={{ marginTop: 10 }}><button type="button" className="lk" onClick={() => setAll(a => !a)}>{all ? 'Show top 10' : `Show all ${list.length} →`}</button></div>}
    </section>
  )
}

export function HourlyFooter({ data }) {
  return (
    <p className="foot">
      <b>Source:</b> Shopify orders from the MyFrido and Mobility stores (#MF / #FM; POS excluded; cancelled orders included, as on the D2C tab), synced every 30–40 min{data.cutoff && data.isToday ? `; last sync ${istClock(data.cutoff)} IST` : ''}. Hours are IST.
      {' '}<b>Projection:</b> today so far + yesterday's remaining hours × today's pace (today so far ÷ yesterday up to the same minute).
      {' '}<b>Product value:</b> price × quantity − item discount, before order-level discounts and shipping; product share is out of all products' line value.
    </p>
  )
}

export function HourlySkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} aria-busy="true" aria-label="Loading hourly sales">
      <div className="skel" style={{ height: 290 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 12 }}>{[0, 1, 2, 3, 4].map(k => <div key={k} className="skel" style={{ height: 150 }} />)}</div>
      <div className="skel" style={{ height: 380 }} />
    </div>
  )
}

export default function HourlyDesktop({ data, rows, store, setStore, loading, error, reload, at, canAsk, onAsk, onOpenProduct }) {
  return (
    <div className="hrx hrd">
      <style>{SHARED_CSS}{CSS}</style>
      <StoreRow store={store} setStore={setStore} loading={loading} reload={reload} />
      {error && <div className="err">{data ? `Not refreshed: ${error}. Showing the last loaded data.` : `Could not load hourly sales: ${error}`}</div>}
      {!data && loading && <HourlySkeleton />}
      {data && <>
        <Hero data={data} rows={rows} at={at} canAsk={canAsk} onAsk={onAsk} />
        <Kpis data={data} rows={rows} />
        <RevenueChart data={data} rows={rows} />
        <HourTable data={data} rows={rows} />
        <div className="g2">
          <PaymentCard data={data} />
          <SourcesCard data={data} />
        </div>
        <ProductsCard data={data} onOpenProduct={onOpenProduct} />
        <HourlyFooter data={data} />
      </>}
    </div>
  )
}
