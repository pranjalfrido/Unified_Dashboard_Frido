// Sales > D2C > Today's hourly sales (/sales/shopify/hourly).
// Reads raw Shopify orders (synced every ~30-40 min) through /api/bq { phase: 'd2c_hourly' }; compares with
// yesterday up to the same time. Same D2C rule as the D2C tab: #MF/#FM orders, POS excluded, cancelled included.
import { useMemo, useState } from 'react'
import { C, fmt, fmtN } from '../../utils.js'
import { ComposedChart, Bar, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine } from 'recharts'
import { useD2CHourly, hourRows, tableRows, withShare, pct, todayIST, istClock, hourLabel, hourRange, shortDate, paceFor, hourHighlights } from './hourlyModel.js'

// Status (good / bad) and the payment categories are fixed colours, not theme tokens (theme-token discipline).
const GOOD = '#0D9E68', BAD = '#B91C1C'
const PAY_COLORS = { Prepaid: null /* accent */, COD: '#F59E0B', 'Partial COD': '#8B5CF6' }
const DEFINITION = 'D2C = MyFrido + Mobility website/app orders (#MF / #FM). POS (Retail Store) excluded, cancelled orders included: the same rule as the D2C tab. MyFrido / Mobility split by order prefix. Revenue = order total incl. tax and shipping.'

const CSS = `
.d2ch{color:var(--t1,#16211D);font-size:13px;display:flex;flex-direction:column;gap:16px}
.d2ch *{box-sizing:border-box}
.d2ch .tnum{font-variant-numeric:tabular-nums}
.d2ch .hd{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px}
.d2ch .live{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:13px;color:var(--t2,#42544E)}
.d2ch .dot{width:8px;height:8px;border-radius:50%;background:${GOOD};animation:d2chPulse 2s infinite}
@keyframes d2chPulse{0%{box-shadow:0 0 0 0 rgba(13,158,104,.45)}70%{box-shadow:0 0 0 7px rgba(13,158,104,0)}100%{box-shadow:0 0 0 0 rgba(13,158,104,0)}}
@media (prefers-reduced-motion:reduce){.d2ch .dot{animation:none}}
.d2ch .info{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;border:1px solid var(--b2,#CBD8D3);color:var(--t3,#72847E);font-size:10px;font-weight:700;cursor:help}
.d2ch .tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.d2ch .seg{display:inline-flex;background:var(--hov,#F2F6F4);border:1px solid var(--b1,#E2E9E6);border-radius:10px;padding:2px}
.d2ch .seg button{font:inherit;font-size:12.5px;font-weight:600;border:0;background:none;color:var(--t2,#42544E);padding:6px 12px;border-radius:8px;cursor:pointer}
.d2ch .seg button[aria-pressed=true]{background:var(--card,#fff);color:var(--t1,#16211D);box-shadow:var(--sh1)}
.d2ch .inp{font:inherit;font-size:12.5px;border:1px solid var(--b2,#CBD8D3);border-radius:10px;padding:6px 9px;height:34px;background:var(--card,#fff);color:var(--t1,#16211D)}
.d2ch .btn{font:inherit;font-size:12.5px;font-weight:600;border-radius:10px;padding:0 13px;height:34px;cursor:pointer;border:1px solid var(--b2,#CBD8D3);background:var(--card,#fff);color:var(--t1,#16211D);display:inline-flex;align-items:center;gap:6px}
.d2ch .btn:hover{border-color:var(--acc,#1F6F5C);color:var(--acc,#1F6F5C)}
.d2ch .btn.on{background:var(--acc,#1F6F5C);color:var(--on-acc,#fff);border-color:var(--acc,#1F6F5C)}
.d2ch .btn:disabled{opacity:.55;cursor:default}
.d2ch .spin{display:inline-block;animation:d2chSpin 1s linear infinite}@keyframes d2chSpin{to{transform:rotate(360deg)}}
.d2ch .card{background:var(--card,#fff);border:1px solid var(--b1,#E2E9E6);border-radius:16px;padding:18px 20px;box-shadow:var(--sh1);min-width:0}
.d2ch .ct{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:14px}
.d2ch .ct h3{margin:0;font-size:15px;font-weight:700;letter-spacing:-.01em}
.d2ch .ct p{margin:3px 0 0;font-size:12px;color:var(--t3,#72847E)}
.d2ch .kpis{display:grid;grid-template-columns:minmax(0,1.5fr) repeat(4,minmax(0,1fr));gap:12px}
.d2ch .kpi{background:var(--card,#fff);border:1px solid var(--b1,#E2E9E6);border-radius:16px;padding:14px 18px;box-shadow:var(--sh1);min-width:0;display:flex;flex-direction:column;gap:6px}
.d2ch .kpi .l{font-size:12px;color:var(--t3,#72847E);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.d2ch .kpi .v{font-size:26px;font-weight:700;letter-spacing:-.02em;line-height:1.1}
.d2ch .kpi .c{font-size:12px;color:var(--t3,#72847E);display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.d2ch .kpi.hero{background:linear-gradient(135deg,var(--acc,#1F6F5C),var(--acd,#0E3F34));border:0;color:var(--on-acc,#fff)}
.d2ch .kpi.hero .l,.d2ch .kpi.hero .c{color:var(--on-acc,#fff);opacity:.88}
.d2ch .kpi.hero .v{font-size:32px}
.d2ch .kpi.hero .pace{margin-top:2px;padding-top:8px;border-top:1px solid rgba(255,255,255,.22);font-size:12.5px;opacity:.95}
.d2ch .kpi.hero .pace b{font-size:14px}
.d2ch .dl{font-size:11.5px;font-weight:700;border-radius:999px;padding:2px 8px;white-space:nowrap;display:inline-flex;align-items:center;gap:3px}
.d2ch .kpi.hero .dl{background:rgba(255,255,255,.95)!important;opacity:1}
.d2ch .mini{margin-top:auto;padding-top:8px;height:34px;display:flex;align-items:flex-end;gap:2px}
.d2ch .mini i{flex:1;max-width:10px;background:var(--acc,#1F6F5C);border-radius:2px 2px 0 0}
.d2ch .chips{display:flex;flex-wrap:wrap;gap:8px}
.d2ch .chip{display:inline-flex;align-items:center;gap:8px;background:var(--card,#fff);border:1px solid var(--b1,#E2E9E6);border-radius:999px;padding:5px 12px 5px 6px;font-size:12.5px;color:var(--t2,#42544E);box-shadow:var(--sh1);max-width:100%}
.d2ch .chip>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.d2ch .chip i{font-style:normal;width:22px;height:22px;flex:none;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;background:var(--acl,#E6F2EE)}
.d2ch .chip b{color:var(--t1,#16211D)}
.d2ch .legend{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:12px;color:var(--t2,#42544E)}
.d2ch .legend span{display:inline-flex;align-items:center;gap:6px}
.d2ch .sw{width:10px;height:10px;border-radius:3px;display:inline-block}
.d2ch .swl{width:16px;height:0;border-top:2px dashed;display:inline-block}
.d2ch .grid2{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;align-items:start}
.d2ch .stack{display:flex;flex-direction:column;gap:16px;min-width:0}
.d2ch table{width:100%;border-collapse:collapse}
.d2ch th{font-size:10.5px;font-weight:700;color:var(--t3,#72847E);letter-spacing:.05em;text-transform:uppercase;text-align:left;padding:0 8px 8px;border-bottom:1px solid var(--b1,#E2E9E6);white-space:nowrap}
.d2ch td{padding:7px 8px;border-bottom:1px solid var(--b1,#E2E9E6);vertical-align:middle;white-space:nowrap}
.d2ch tbody tr:hover td{background:var(--hov,#F2F6F4)}
.d2ch tr.prog td{background:var(--acl,#E6F2EE)}
.d2ch tfoot td{font-weight:700;border-bottom:0;border-top:2px solid var(--b2,#CBD8D3);padding-top:10px}
.d2ch .r{text-align:right}
.d2ch .m{color:var(--t3,#72847E);font-size:12px}
.d2ch .hbar{display:flex;align-items:center;gap:8px;justify-content:flex-end}
.d2ch .hbar .t{position:relative;width:90px;height:8px;border-radius:4px;background:var(--hov,#F2F6F4);flex:none}
.d2ch .hbar .t i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:var(--acc,#1F6F5C)}
.d2ch .hbar .t u{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--t2,#42544E);border-radius:1px;text-decoration:none}
.d2ch .hbar b{min-width:58px;text-align:right}
.d2ch .stk{display:flex;height:12px;border-radius:6px;overflow:hidden;background:var(--hov,#F2F6F4);margin:2px 0 8px;gap:2px}
.d2ch .stk i{display:block;height:100%}
.d2ch .lst{display:flex;flex-direction:column}
.d2ch .li{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;align-items:center;gap:12px;padding:9px 2px;border-bottom:1px solid var(--b1,#E2E9E6)}
.d2ch .lst>.li:last-child{border-bottom:0}
.d2ch .li .rk{width:22px;height:22px;border-radius:7px;background:var(--hov,#F2F6F4);color:var(--t2,#42544E);font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}
.d2ch .li .rk.dt{width:12px;height:12px;border-radius:4px;margin:0 5px}
.d2ch .li .nm{min-width:0}
.d2ch .li .nm .a{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.d2ch .li .nm .s{font-size:11.5px;color:var(--t3,#72847E);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:1px}
.d2ch .li .vl{text-align:right;white-space:nowrap}
.d2ch .li .vl b{display:block;font-size:13.5px}
.d2ch .li .vl span{font-size:11.5px;color:var(--t3,#72847E)}
.d2ch .li .sb{height:4px;border-radius:2px;background:var(--hov,#F2F6F4);margin-top:6px;position:relative;overflow:hidden}
.d2ch .li .sb i{position:absolute;left:0;top:0;bottom:0;background:var(--acc,#1F6F5C);opacity:.8}
.d2ch .li .dd{min-width:66px;text-align:right}
.d2ch .more{font:inherit;font-size:12.5px;font-weight:600;color:var(--acc,#1F6F5C);background:none;border:0;padding:10px 0 0;cursor:pointer}
.d2ch .prods{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px}
.d2ch .prods>.li:last-child,.d2ch .prods>.li:nth-last-child(2):nth-child(odd){border-bottom:0}
.d2ch .err{padding:14px 16px;border-radius:12px;background:#FDECEA;color:${BAD};font-size:13px}
.d2ch .empty{padding:36px 0;text-align:center;color:var(--t3,#72847E)}
.d2ch .skel{background:linear-gradient(90deg,var(--hov,#F2F6F4) 25%,var(--b1,#E2E9E6) 50%,var(--hov,#F2F6F4) 75%);background-size:200% 100%;animation:d2chSk 1.2s infinite;border-radius:16px}
@keyframes d2chSk{to{background-position:-200% 0}}
@media (max-width:1280px){.d2ch .kpis{grid-template-columns:repeat(4,minmax(0,1fr))}.d2ch .kpi.hero{grid-column:1/-1;flex-direction:row;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:10px 24px}.d2ch .kpi.hero .pace{border-top:0;padding-top:0;margin:0}}
@media (max-width:1100px){.d2ch .grid2{grid-template-columns:minmax(0,1fr)}.d2ch .prods{grid-template-columns:minmax(0,1fr)}.d2ch .prods>.li:nth-last-child(2):nth-child(odd){border-bottom:1px solid var(--b1,#E2E9E6)}}
@media (max-width:700px){
  .d2ch{gap:12px}
  .d2ch .kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .d2ch .kpi{padding:12px 14px}.d2ch .kpi .v{font-size:21px}.d2ch .kpi.hero{flex-direction:column;align-items:stretch}.d2ch .kpi.hero .v{font-size:30px}
  .d2ch .kpi.hero .pace{border-top:1px solid rgba(255,255,255,.22);padding-top:10px}
  .d2ch .card{padding:14px}.d2ch .hide-sm{display:none}.d2ch .hbar .t{width:40px}.d2ch .hbar b{min-width:0}
  .d2ch td,.d2ch th{padding-left:5px;padding-right:5px}
  .d2ch .hbar .t{display:none}.d2ch .li .nm .a{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.d2ch .live{align-items:flex-start}
  .d2ch .tools{width:100%}.d2ch .tools .seg{flex:1 1 100%}.d2ch .tools .seg button{flex:1}.d2ch .tools .inp{flex:1}
  .d2ch .li{gap:8px}.d2ch .li .dd{min-width:0}
}
`

function Delta({ cur, prev, lowerIsBetter }) {
  const p = pct(cur, prev)
  if (p == null) return <span className="dl" style={{ background: 'var(--hov,#F2F6F4)', color: 'var(--t3,#72847E)' }}>new</span>
  const zero = Math.abs(p) < 0.05
  const good = lowerIsBetter ? p < 0 : p > 0
  const col = zero ? 'var(--t3,#72847E)' : good ? GOOD : BAD
  return (
    <span className="dl tnum" style={{ color: col, background: zero ? 'var(--hov,#F2F6F4)' : good ? '#E3F5EC' : '#FBE5E2' }}>
      {zero ? '' : p > 0 ? '↑' : '↓'}{Math.abs(p) >= 1000 ? '999+' : Math.abs(p).toFixed(1)}%
    </span>
  )
}

function Seg({ value, options, onChange, label }) {
  return (
    <span className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  )
}

const fmtAov = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`

// Tiny per-hour bars at the foot of a KPI card: this metric hour by hour today (the hour still filling is lighter).
function MiniBars({ rows, valueOf }) {
  const live = rows.filter(r => r.live)
  if (live.length < 2) return null
  const vals = live.map(valueOf)
  const max = Math.max(...vals, 1)
  return (
    <div className="mini" aria-hidden="true">
      {live.map((r, k) => <i key={r.hour} style={{ height: `${Math.max(6, vals[k] / max * 100)}%`, opacity: r.inProgress ? 0.35 : 0.85 }} title={`${hourLabel(r.hour)}`} />)}
    </div>
  )
}

function Kpis({ data, rows }) {
  const { cur, cmp, prevFull } = data.totals
  const pace = paceFor(data)
  const by = data.isToday ? `yesterday till ${istClock(data.cutoff)}` : `on ${shortDate(data.prevDate)}`
  const small = [
    { k: 'orders', l: 'Orders', v: fmtN(cur.orders), c: cur.orders, p: cmp.orders, pv: fmtN(cmp.orders), f: r => r.orders },
    { k: 'aov', l: 'AOV', v: fmtAov(cur.aov), c: cur.aov, p: cmp.aov, pv: fmtAov(cmp.aov), f: r => r.aov },
    { k: 'units', l: 'Units', v: fmtN(cur.units), c: cur.units, p: cmp.units, pv: fmtN(cmp.units), f: r => r.units },
    { k: 'cancel', l: 'Cancelled', v: fmt(cur.cRev), c: cur.cRev, p: cmp.cRev, pv: fmt(cmp.cRev), low: true, note: `${fmtN(cur.cOrders)} orders`, f: r => r.cRev },
  ]
  return (
    <div className="kpis">
      <div className="kpi hero">
        <div>
          <div className="l">Revenue{data.isToday ? ' so far' : ''}</div>
          <div className="v tnum" style={{ margin: '4px 0 6px' }}>{fmt(cur.rev)}</div>
          <div className="c"><Delta cur={cur.rev} prev={cmp.rev} /> vs {fmt(cmp.rev)} {by}</div>
        </div>
        {pace != null
          ? <div className="pace">On pace for <b>≈ {fmt(pace)}</b> today · yesterday closed at {fmt(prevFull.rev)}</div>
          : !data.isToday && <div className="pace">{data.sub || 'D2C'} total for the day</div>}
      </div>
      {small.map(t => (
        <div key={t.k} className="kpi">
          <div className="l">{t.l}</div>
          <div className="v tnum">{t.v}</div>
          <div className="c"><Delta cur={t.c} prev={t.p} lowerIsBetter={t.low} /><span>vs {t.pv}{t.note ? ` · ${t.note}` : ''}</span></div>
          <MiniBars rows={rows} valueOf={t.f} />
        </div>
      ))}
    </div>
  )
}

function Highlights({ data, rows }) {
  const { peak, gain } = hourHighlights(rows)
  const pre = data.payment.find(p => p.key === 'Prepaid')
  const curOrders = data.totals.cur.orders, cmpOrders = data.totals.cmp.orders
  const preShare = pre && curOrders ? pre.orders / curOrders * 100 : null
  const prePrev = pre && cmpOrders ? pre.prevOrders / cmpOrders * 100 : null
  const top = data.products[0]
  const chips = [
    peak && { i: '⏰', t: <>Peak hour <b>{hourRange(peak.hour)}</b> · {fmt(peak.rev)}</> },
    gain && { i: '▲', t: <>Best vs yesterday <b>{hourLabel(gain.hour)}</b> · +{fmt(gain.rev - gain.prevRev)}</> },
    preShare != null && { i: '₹', t: <>Prepaid <b>{preShare.toFixed(0)}%</b> of orders{prePrev != null && ` (yesterday ${prePrev.toFixed(0)}%)`}</> },
    top && { i: '★', t: <>Top product <b>{top.title.split(' · ')[0]}</b> · {fmt(top.value)}</> },
  ].filter(Boolean)
  if (!chips.length) return null
  return <div className="chips">{chips.map((c, k) => <span key={k} className="chip"><i aria-hidden="true">{c.i}</i><span>{c.t}</span></span>)}</div>
}

function HourlyChart({ data, rows }) {
  const [mode, setMode] = useState('hourly')
  const cum = mode === 'cum'
  const nowRow = rows.find(r => r.inProgress)
  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const r = payload[0].payload
    const cv = cum ? r.cum : r.curRev, pv = cum ? r.prevCum : r.prevRev
    return (
      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 12, padding: '10px 12px', fontSize: 12, boxShadow: C.sh3, minWidth: 190 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>{cum ? `Up to ${hourLabel((r.hour + 1) % 24)}` : hourRange(r.hour)}{r.inProgress ? ' · in progress' : ''}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span><span className="sw" style={{ background: C.acc, marginRight: 6 }} />{shortDate(data.date)}</span><b>{cv == null ? '—' : fmt(cv)}</b></div>
        {!cum && cv != null && <div style={{ color: C.t3, textAlign: 'right' }}>{fmtN(r.curOrders)} orders</div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 4, color: C.t2 }}><span>{shortDate(data.prevDate)}</span><span>{fmt(pv)}</span></div>
        {cv != null && pv > 0 && !r.inProgress && <div style={{ marginTop: 6, textAlign: 'right' }}><Delta cur={cv} prev={pv} /></div>}
      </div>
    )
  }
  return (
    <div className="card">
      <div className="ct">
        <div>
          <h3>Revenue by hour</h3>
          <div className="legend" style={{ marginTop: 6 }}>
            <span><i className="sw" style={{ background: C.acc }} />{data.isToday ? 'Today' : shortDate(data.date)}</span>
            <span><i className="swl" style={{ borderColor: C.t3 }} />{data.isToday ? 'Yesterday' : shortDate(data.prevDate)}</span>
            {data.isToday && !cum && <span className="m">lighter bar = current hour, still filling</span>}
          </div>
        </div>
        <Seg label="Chart view" value={mode} onChange={setMode} options={[['hourly', 'Hourly'], ['cum', 'Cumulative']]} />
      </div>
      <div style={{ width: '100%', height: 290 }}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ top: 16, right: 6, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="d2chArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.acc} stopOpacity={0.32} /><stop offset="100%" stopColor={C.acc} stopOpacity={0.02} /></linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: C.t3 }} interval="preserveStartEnd" minTickGap={18} tickLine={false} axisLine={{ stroke: C.border2 }} />
            <YAxis tickFormatter={v => (v ? fmt(v).replace('₹', '') : '0')} tick={{ fontSize: 11, fill: C.t3 }} width={48} tickLine={false} axisLine={false} />
            <Tooltip content={tip} cursor={{ fill: C.hov, opacity: 0.7 }} />
            {nowRow && <ReferenceLine x={nowRow.label} stroke={C.acc} strokeDasharray="2 3" label={{ value: 'Now', position: 'top', fill: C.acc, fontSize: 11, fontWeight: 700 }} />}
            {cum
              ? <Area dataKey="cum" type="monotone" stroke={C.acc} strokeWidth={2.5} fill="url(#d2chArea)" dot={false} isAnimationActive={false} connectNulls={false} />
              : <Bar dataKey="curRev" radius={[5, 5, 0, 0]} maxBarSize={30} isAnimationActive={false}>
                  {rows.map(r => <Cell key={r.hour} fill={C.acc} fillOpacity={r.inProgress ? 0.4 : 1} />)}
                </Bar>}
            <Line dataKey={cum ? 'prevCum' : 'prevRev'} type="monotone" stroke={C.t3} strokeDasharray="5 4" strokeWidth={1.75} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function HourlyTable({ data, rows }) {
  const list = tableRows(rows)
  const max = Math.max(1, ...list.map(r => Math.max(r.rev, r.prevRev)))
  const t = data.totals
  return (
    <div className="card">
      <div className="ct"><div><h3>Hour by hour</h3><p>Bar = revenue · tick = same hour {data.isToday ? 'yesterday' : `on ${shortDate(data.prevDate)}`}</p></div></div>
      {list.length === 0 ? <div className="empty">No orders yet today.</div> : (
        <div style={{ overflowX: 'auto' }}>
          <table className="tnum">
            <thead><tr>
              <th>Hour</th><th className="r">Orders</th><th className="r">Revenue</th>
              <th className="r hide-sm">{data.isToday ? 'Yesterday' : shortDate(data.prevDate)}</th><th className="r">Change</th><th className="r hide-sm">Running total</th>
            </tr></thead>
            <tbody>
              {list.map(r => (
                <tr key={r.hour} className={r.inProgress ? 'prog' : undefined}>
                  <td><b>{hourLabel(r.hour)}</b>{r.inProgress && <span className="m"> · live</span>}</td>
                  <td className="r">{fmtN(r.orders)}</td>
                  <td className="r"><span className="hbar"><span className="t"><i style={{ width: `${r.rev / max * 100}%` }} /><u style={{ left: `calc(${Math.min(100, r.prevRev / max * 100)}% - 1px)` }} /></span><b>{fmt(r.rev)}</b></span></td>
                  <td className="r m hide-sm">{fmt(r.prevRev)}</td>
                  <td className="r">{r.inProgress ? <span className="m">filling</span> : <Delta cur={r.rev} prev={r.prevRev} />}</td>
                  <td className="r hide-sm">{fmt(r.cum)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <td>Total</td><td className="r">{fmtN(t.cur.orders)}</td><td className="r">{fmt(t.cur.rev)}</td>
              <td className="r m hide-sm">{fmt(t.cmp.rev)}</td><td className="r"><Delta cur={t.cur.rev} prev={t.cmp.rev} /></td><td className="hide-sm" />
            </tr></tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

function Payment({ data }) {
  const rows = withShare(data.payment)
  const color = k => PAY_COLORS[k] || C.acc
  return (
    <div className="card">
      <div className="ct"><div><h3>Payment mix</h3><p>Share of revenue</p></div></div>
      {rows.length === 0 ? <div className="empty">No orders.</div> : <>
        <div className="stk" role="img" aria-label={rows.map(r => `${r.key} ${r.share.toFixed(0)}%`).join(', ')}>
          {rows.map(r => <i key={r.key} style={{ width: `${r.share}%`, background: color(r.key) }} />)}
        </div>
        <div className="lst tnum">
          {rows.map(r => (
            <div key={r.key} className="li">
              <span className="rk dt" style={{ background: color(r.key) }} />
              <div className="nm"><div className="a">{r.key}</div><div className="s">{fmtN(r.orders)} orders · {r.share.toFixed(1)}%</div></div>
              <div className="vl"><b>{fmt(r.rev)}</b><span>vs {fmt(r.prevRev)}</span></div>
              <div className="dd"><Delta cur={r.rev} prev={r.prevRev} /></div>
            </div>
          ))}
        </div>
      </>}
    </div>
  )
}

function RankList({ title, sub, items, show = 8, empty = 'No orders.', render }) {
  const [all, setAll] = useState(false)
  const rows = withShare(items)
  const vis = all ? rows : rows.slice(0, show)
  return (
    <div className="card">
      <div className="ct"><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div></div>
      {rows.length === 0 ? <div className="empty">{empty}</div> : <>
        {render(vis)}
        {rows.length > show && <button type="button" className="more" onClick={() => setAll(a => !a)}>{all ? 'Show less' : `Show all ${rows.length}`}</button>}
      </>}
    </div>
  )
}

const ListItem = ({ rank, name, nameTitle, meta, value, share, prev, cur }) => (
  <div className="li">
    <span className="rk">{rank}</span>
    <div className="nm" title={nameTitle}>
      <div className="a">{name}</div>
      <div className="s">{meta}</div>
      <div className="sb"><i style={{ width: `${Math.max(2, share)}%` }} /></div>
    </div>
    <div className="vl"><b>{fmt(value)}</b><span>{share.toFixed(1)}%</span></div>
    <div className="dd"><Delta cur={cur} prev={prev} /></div>
  </div>
)

function Skeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} aria-busy="true" aria-label="Loading hourly sales">
      <div className="kpis">{[0, 1, 2, 3, 4].map(k => <div key={k} className="skel" style={{ height: 128 }} />)}</div>
      <div className="skel" style={{ height: 360 }} />
      <div className="grid2"><div className="skel" style={{ height: 420 }} /><div className="skel" style={{ height: 420 }} /></div>
    </div>
  )
}

export default function D2CHourlyPage() {
  const today = todayIST()
  const [date, setDate] = useState(today)
  const [sub, setSub] = useState('')
  const { data, loading, error, reload } = useD2CHourly(date, sub)
  const rows = useMemo(() => hourRows(data), [data])
  const isToday = date === today
  const fresh = data && data.date === date && data.sub === sub

  const store = sub ? ` · ${sub}` : ''
  return (
    <div className="d2ch">
      <style>{CSS}</style>
      <div className="hd">
        <div className="live">
          {data && fresh && data.isToday && <span><span className="dot" aria-hidden="true" style={{ display: 'inline-block', marginRight: 7, verticalAlign: 'middle' }} />Live{store} · synced up to <b>{istClock(data.cutoff)}</b> IST · compared with yesterday till the same time</span>}
          {data && fresh && !data.isToday && <span>Full day <b>{shortDate(data.date)}</b>{store} compared with {shortDate(data.prevDate)}</span>}
          {!data && loading && <span>Loading…</span>}
          <span className="info" title={DEFINITION} aria-label={DEFINITION} role="img" tabIndex={0}>i</span>
        </div>
        <div className="tools">
          <Seg label="Store" value={sub} onChange={setSub} options={[['', 'All D2C'], ['MyFrido', 'MyFrido'], ['Mobility', 'Mobility']]} />
          <input className="inp" type="date" aria-label="Date" value={date} max={today} min="2024-01-01" onChange={e => e.target.value && setDate(e.target.value)} />
          {!isToday && <button type="button" className="btn on" onClick={() => setDate(today)}>Back to today</button>}
          <button type="button" className="btn" onClick={reload} disabled={loading} title={isToday ? 'Also refreshes on its own every 5 minutes' : undefined}>
            <span className={loading ? 'spin' : undefined} aria-hidden="true">↻</span>{loading ? 'Updating' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div className="err">Could not load hourly sales: {error}</div>}
      {!data && loading && <Skeleton />}
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, opacity: loading && !fresh ? 0.5 : 1, transition: 'opacity .15s' }}>
          <Kpis data={data} rows={rows} />
          <Highlights data={data} rows={rows} />
          <HourlyChart data={data} rows={rows} />
          <div className="grid2">
            <HourlyTable data={data} rows={rows} />
            <div className="stack">
              <Payment data={data} />
              <RankList title="Traffic sources" sub="UTM source; orders without one, by Shopify channel" items={data.sources} show={5}
                render={vis => <div className="lst tnum">{vis.map((r, k) => (
                  <ListItem key={r.key} rank={k + 1} name={r.utm ? r.label : r.label.replace('No UTM · ', '')} nameTitle={r.raw || r.key}
                    meta={`${fmtN(r.orders)} orders${r.utm ? '' : ' · no UTM'}`} value={r.rev} share={r.share} cur={r.rev} prev={r.prevRev} />
                ))}</div>} />
            </div>
          </div>
          <RankList title="Top products" sub="By line value (price × qty − item discount) · top 25" show={10}
            items={data.products.map(p => ({ ...p, rev: p.value }))}
            render={vis => <div className="lst prods tnum">{vis.map((p, k) => (
              <ListItem key={p.sku} rank={k + 1} name={p.title} nameTitle={`${p.title} · ${p.sku}`}
                meta={`${p.sku} · ${fmtN(p.units)} units · ${fmtN(p.orders)} orders`} value={p.value} share={p.share} cur={p.value} prev={p.prevValue} />
            ))}</div>} />
        </div>
      )}
    </div>
  )
}
