// Sales > D2C > Hourly sales, desktop (≥ 1024 px), in the live Sales > D2C page style. Built from the D2C page's own pieces:
// the hero card look (HEADLINE_CSS) and its Chart, the Top movers list, the mix bars and best-seller rows (WhatSold), the
// sub-tab row and the Sales card / table styles. Numbers and sentences come from desktopModel.js (pure, unit-tested).
// The phone layout (../mobile) is separate and unchanged.
import { useMemo, useRef, useState } from 'react'
import { fmt, fmtN } from '../../../../overview/desktop/money.js'
import { Chart } from '../../../../overview/desktop/SalesTrend.jsx'
import Info, { INFO_CSS } from '../../../../overview/desktop/InfoTip.jsx'
import { useViewportWidth } from '../../../../responsive/useBreakpoint.js'
import { navigateAction } from '../../../../actions/actionNav.js'
import { SV2_CSS, Delta, Seg, Modal } from '../../../desktop/ui.jsx'
import { HEADLINE_CSS } from '../../../desktop/HeadlineCard.jsx'
import { MOVERS_CSS, MoversList } from '../../../desktop/MoversCard.jsx'
import { WHATSOLD_CSS, MIX_SHADES, MixRows } from '../../../desktop/WhatSold.jsx'
import { CHANNEL_TAB_CSS } from '../../../desktop/ChannelTabV2.jsx'
import { istClock, istHour, hourLabel, hourRange, shortDate } from '../hourlyModel.js'
import {
  rupees, ptText, heroView, kpiStrip, chartSeries, hourTable, MOVER_KINDS, moverItems, topMovers,
  trafficView, paymentMixView, bestView, productTable, restOfDay, PROJECTION_TEXT, PRODUCT_SALES_TEXT,
} from './desktopModel.js'

// Only what the D2C pieces do not already style.
const CSS = `
.hrv .sr .back{font:inherit;font-size:13px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:8px 12px 8px 0;margin-bottom:-1px;white-space:nowrap}
.hrv .sr .back:hover{text-decoration:underline}
.hrv .sr .vsep{width:1px;height:20px;background:#dfe6e2;margin:0 4px 0 0}
.hrv .sr .ob.live.on{background:#1f5a3d;border-color:#1f5a3d;color:#fff;cursor:default}.hrv .sr .ob.live.on .lvd{background:#7fe0ae}
.hrv .sr .ob.live.on:hover{background:#1f5a3d}
.hrv .hc .pace.hp{background:#eef6f1;flex-basis:clamp(340px,28vw,400px)}
.hrv .hp .h b{font-size:22px}.hrv .hp .h .pv{display:inline-flex;align-items:center;gap:8px}
.hrv .hp .sub{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:11.5px;color:#76807b;margin-top:2px}
.hrv .hp .pb{position:relative;height:9px;border-radius:6px;background:#dde7e1;margin:10px 0 6px}
.hrv .hp .pb i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:#1f5a3d}
.hrv .hp .pb s{position:absolute;top:0;bottom:0;border:1.5px dashed #1f5a3d;border-left:0;border-radius:0 6px 6px 0;opacity:.55;box-sizing:border-box}
.hrv .hp .pb u{position:absolute;top:-4px;bottom:-4px;width:3px;border-radius:2px;background:#E0B341}
.hrv .hp .pl{font-size:11px}
.hrv .hc .leg i.pj{border-top:3px dotted rgba(31,90,61,.6)}
.hrv .hc .lab .warn{color:#b7791f;text-transform:none;letter-spacing:0;font-weight:600}
.hrv .tw{max-height:min(760px,72vh);overflow:auto;scrollbar-width:thin}
.hrv .ht thead th{position:sticky;top:0;z-index:2}
.hrv .ht tfoot td{position:sticky;bottom:0;background:#f3f6f4;font-weight:700;border-top:1px solid #e3e9e5;z-index:2}
.hrv .ht tr.now td{background:#f1f8f4}
.hrv .ht .live{display:inline-block;margin-left:6px;font-size:9.5px;font-weight:800;letter-spacing:.06em;color:#fff;background:#0D9E68;border-radius:4px;padding:1px 5px;vertical-align:1px}
.hrv .ht .vb{position:relative;display:inline-block;width:120px;height:6px;border-radius:4px;background:#eef1ef;vertical-align:middle}
.hrv .ht .vb i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#1f5a3d}.hrv .ht tr.now .vb i{background:#7fb79a}
.hrv .ht .vb u{position:absolute;top:-3px;bottom:-3px;width:2px;border-radius:1px;background:#18221d;opacity:.55}
.hrv .ht .fill{font-size:11.5px;color:#76807b;white-space:nowrap}
.hrv .ht .rt{white-space:nowrap}.hrv .ht .rt .m{margin-left:2px}
.hrv .tp .fam{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:4px 0 14px}
.hrv .tp .fam>div{border:1px solid #e3e9e5;border-radius:12px;padding:10px 12px;min-width:0}
.hrv .tp .fam .n{font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrv .tp .fam .v{font-size:16px;font-weight:700;margin-top:3px;display:flex;align-items:center;gap:8px}.hrv .tp .fam .v .m{font-size:12px;font-weight:600;color:#76807b}.hrv .tp .fam .v .d{margin-left:auto}
.hrv .tp .fam .b{height:5px;border-radius:3px;background:#eef1ef;margin-top:8px;position:relative;overflow:hidden}
.hrv .tp .fam .b i{position:absolute;left:0;top:0;bottom:0;background:#1f5a3d}
.hrv .tp .tpw{overflow-x:auto;scrollbar-width:thin}
.hrv .tp .pt{width:100%;min-width:1040px}
.hrv .tp .pt td{vertical-align:middle}
.hrv .tp .pt tr.click{cursor:pointer}.hrv .tp .pt tr.click:hover td{background:#f6f9f7}
.hrv .tp .pc{max-width:0}
.hrv .tp .pl{display:flex;align-items:center;gap:6px;min-width:0}
.hrv .tp .pn{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.hrv .tp .chip{flex:none;line-height:15px;font-size:10.5px;font-weight:700;color:#1f5a3d;background:#e6f0ea;border-radius:5px;padding:0 6px;white-space:nowrap}
.hrv .tp .sku{font-size:11.5px;color:#76807b;margin-top:2px;display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden}
.hrv .tp .sub{font-size:11px;color:#76807b;margin-top:2px;font-weight:500;white-space:nowrap}
.hrv .tp .sub .dl{font-size:10.5px;padding:0 5px}
.hrv .tp .shr{display:flex;align-items:center;gap:8px}
.hrv .tp .shb{position:relative;display:inline-block;flex:1;max-width:100px;height:6px;border-radius:4px;background:#eef1ef;overflow:hidden}
.hrv .tp .shb i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#1f5a3d}
.hrv .tp .spk{display:block}
@media (max-width:1180px){.hrv .tp .fam{grid-template-columns:repeat(2,minmax(0,1fr))}}
.hrv .tm .st{width:100%;min-width:1000px}
.hrv .tm .st td{vertical-align:middle}
.hrv .tm .sub,.hrv .tp .sub{font-size:11px;color:#76807b;margin-top:2px;font-weight:500;white-space:nowrap}
.hrv .tm .shr,.hrv .tp .shr{display:flex;align-items:center;gap:8px}
.hrv .tm .shb{position:relative;display:inline-block;flex:1;max-width:100px;height:6px;border-radius:4px;background:#eef1ef;overflow:hidden}
.hrv .tm .shb i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#1f5a3d}
.hrv .tm .tpw{overflow-x:auto;scrollbar-width:thin}
.hrv .tm .lk{font:inherit;font-size:12.5px;font-weight:700;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0;white-space:nowrap}.hrv .tm .lk:hover{text-decoration:underline}
.hrv .aovt .tl em{display:block;font-style:normal;font-size:11px;color:#76807b;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrv .tpw.scr{overscroll-behavior:contain}
.hrv .tp .new{font-size:11px;font-weight:700;color:#1f8a4c;background:#e3f2e9;border-radius:6px;padding:2px 7px}
.hrv .tpw.scr thead th{position:sticky;top:0;z-index:2;background:#fff;box-shadow:inset 0 -1px 0 #e3e9e5}
.hrv .tpw.scr tr.fold.stick td{position:sticky;bottom:0;z-index:2;background:#f3f6f4;box-shadow:inset 0 1px 0 #e3e9e5}
.hrv .pm .pmt{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:2px 0 14px}
.hrv .pm .pmt>div{background:#f6f8f7;border-radius:12px;padding:10px 12px;min-width:0}
.hrv .pm .pmt .l,.hrv .rest2 .l{display:block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b}
.hrv .pm .pmt .v,.hrv .rest2 .kv .v{display:flex;align-items:center;gap:8px;margin:4px 0 2px}.hrv .pm .pmt .v b{font-size:18px}
.hrv .pm .pmt .m{display:block;font-size:11.5px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrv .rest2 .rg{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.9fr);gap:28px;align-items:start}
.hrv .rest2 .rs{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.hrv .rest2 .rs .big{grid-column:1/-1;background:#eef6f1;border-radius:14px;padding:14px 16px}
.hrv .rest2 .rs .big b{display:block;font-size:30px;line-height:1.15;margin:4px 0 2px;letter-spacing:-.01em}
.hrv .rest2 .rs .kv{background:#f6f8f7;border-radius:12px;padding:10px 12px;min-width:0}
.hrv .rest2 .kv .v b{font-size:17px}
.hrv .rest2 .m{font-size:11.5px;color:#76807b}
.hrv .rest2 .rs .m{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrv .rest2 .sh{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:12.5px;font-weight:700;margin-bottom:8px}
.hrv .rest2 .sh .m{font-weight:500;text-align:right}
.hrv .rest2 .k{display:inline-block;width:9px;height:9px;border-radius:2px;margin:0 3px 0 8px;vertical-align:-1px}
.hrv .rest2 .k.past,.hrv .rest2 .strip .past i{background:#d5ddd9}.hrv .rest2 .k.now,.hrv .rest2 .strip .now i{background:#7fb79a}.hrv .rest2 .k.ahead,.hrv .rest2 .strip .ahead i{background:#1f5a3d}
.hrv .rest2 .strip{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:3px;height:84px;align-items:end;border-bottom:1px solid #e3e9e5}
.hrv .rest2 .strip .c{height:100%;display:flex;align-items:flex-end}.hrv .rest2 .strip .c i{display:block;width:100%;border-radius:3px 3px 0 0}
.hrv .rest2 .strip .now{background:repeating-linear-gradient(90deg,transparent 0 45%,#1f5a3d33 45% 55%,transparent 55%)}
.hrv .rest2 .sl{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:3px;font-size:10.5px;color:#76807b;margin:4px 0 12px;white-space:nowrap}
.hrv .rest2 .stt{width:100%}
.hrv .rest2 .stt tr.pass td{opacity:.5}
.hrv .rest2 .tip{margin-top:16px;background:#eef6f1;border-radius:12px;padding:12px 14px;font-size:12.5px;line-height:1.5;color:#18221d}.hrv .rest2 .tip b{color:#1f5a3d}
@media (max-width:1180px){.hrv .rest2 .rg{grid-template-columns:minmax(0,1fr)}.hrv .pm .pmt{grid-template-columns:repeat(2,minmax(0,1fr))}}
.hrv .aovt{margin-top:auto;padding-top:14px}
.hrv .aovt h4{margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b}
.hrv .aovt .tl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.hrv .aovt .tl>div{background:#f6f8f7;border-radius:10px;padding:8px 10px;min-width:0}
.hrv .aovt .tl span{display:block;font-size:11.5px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrv .aovt .tl b{font-size:15px}.hrv .aovt .tl .low b{color:#c0392b}
.hrv .skel{background:linear-gradient(90deg,#f2f6f4 25%,#e6ece9 50%,#f2f6f4 75%);background-size:200% 100%;animation:hrvSk 1.2s infinite;border-radius:18px}
@keyframes hrvSk{to{background-position:-200% 0}}
.hrv .err{padding:12px 14px;border-radius:12px;background:#fdecea;color:#c0392b;font-size:13px}
.hrv .pgfoot{font-size:12px;color:#76807b;line-height:1.6;margin:0}
`
const DESKTOP_STORES = [['', 'All D2C'], ['MyFrido', 'MyFrido'], ['Mobility', 'Mobility']]
const prevNameOf = data => (data.isToday ? 'yesterday' : shortDate(data.prevDate))
const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })); a.download = name; a.click(); URL.revokeObjectURL(a.href) }

function SubRow({ store, setStore, data }) {
  const live = !data || data.isToday
  return (
    <div className="sr" role="tablist" aria-label="Store">
      <button type="button" className="back" onClick={() => navigateAction({ page: 'sales', sub: 'shopify', sub2: 'overall' })}>← D2C overview</button>
      <span className="vsep" aria-hidden="true" />
      {DESKTOP_STORES.map(([v, l]) => <button key={v || 'all'} type="button" role="tab" className="tb" aria-selected={store === v} aria-pressed={store === v} onClick={() => setStore(v)}>{l}</button>)}
      <span className="sp" />
      <span className="ob live on" aria-current="page"><i className="lvd" aria-hidden="true" />{live ? 'Hourly sales · live' : `Hourly sales · ${shortDate(data.date)}`}</span>
      <button type="button" className="ob" onClick={() => navigateAction({ page: 'sales', sub: 'shopify', sub2: 'return_analysis' })}>Return analysis →</button>
    </div>
  )
}

function Hero({ data, rows, error, store }) {
  const vw = useViewportWidth()
  const h = heroView(data)
  const kpis = kpiStrip(data)
  const [sel, setSel] = useState('rev')
  const [cum, setCum] = useState(false)
  const { series, metric, marks, now } = useMemo(() => chartSeries(data, rows, sel, cum), [data, rows, sel, cum])
  const p = h.pace
  const pn = h.prevName
  const signed = v => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}%`
  return (
    <section className="card hc" aria-label="Hourly sales headline">
      <div className="top">
        <div style={{ minWidth: 0 }}>
          <div className="lab">
            {data.isToday ? <>{store || 'D2C'} · Revenue so far · till {istClock(data.cutoff) || '—'}</> : <>{store || 'D2C'} · Revenue · {shortDate(data.date)}, day total</>}
            <Info label="What is this revenue?" text="Gross revenue incl. GST of D2C orders (#MF / #FM, POS excluded, cancelled included), the same rule as the D2C tab. Read from the Shopify order sync, which runs every 30–40 minutes." />
            {error && <span className="warn">· not refreshed, showing the last load</span>}
          </div>
          <div className="big"><b>{fmt(h.rev)}</b><Delta value={h.delta} /></div>
          <div className="ctx"><span>{fmtN(h.orders)} orders · {fmtN(h.units)} units · {fmt(h.cmpRev)} {data.isToday ? `${pn} at this time` : `on ${pn}`}</span></div>
        </div>
        {p && (
          <div className="pace hp">
            <div className="h"><span>On pace for <Info label="How is the pace worked out?" text={PROJECTION_TEXT} /></span><span className="pv"><b>{fmt(p.projected)}</b>{p.vsClose != null && <Delta value={p.vsClose} />}</span></div>
            <div className="sub"><span>{pn} closed {fmt(p.prevClose)}</span></div>
            <div className="pb" role="img" aria-label={`${p.donePct.toFixed(0)}% of the projected day is done`}>
              <i style={{ width: `${p.fillPct}%` }} />
              {p.projPct > p.fillPct && <s style={{ left: `${p.fillPct}%`, width: `${p.projPct - p.fillPct}%` }} />}
              {p.closePct != null && <u style={{ left: `calc(${p.closePct}% - 1px)` }} title={`${pn} closed ${fmt(p.prevClose)}`} />}
            </div>
            <div className="pl"><em>{p.donePct.toFixed(0)}% of the day done · {Math.floor(p.hoursLeft)} hrs left</em><em>{p.toBeat > 0 ? `${fmt(p.toBeat)} more to beat ${pn}` : `Already past ${pn}'s close`}</em></div>
          </div>
        )}
      </div>
      <div className="kpis" role="group" aria-label="Click a number to chart it" style={{ gridTemplateColumns: `repeat(${kpis.length},minmax(0,1fr))` }}>
        {kpis.map(q => {
          const body = <>
            <span className="l">{q.label}<Info label={`What is ${q.label}?`} text={q.tip} /></span>
            <span className="vr"><span className="v">{q.value}</span><Delta value={q.delta} lowerIsBetter={q.lower} unit={q.unit} /></span>
            <span className="f"><span>{q.was}</span></span>
          </>
          return q.none
            ? <div key={q.key} className="kpi static">{body}</div>
            : <div key={q.key} role="button" tabIndex={0} className="kpi" aria-pressed={sel === q.key} onClick={() => setSel(sel === q.key ? 'rev' : q.key)} onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSel(sel === q.key ? 'rev' : q.key) } }}>{body}</div>
        })}
      </div>
      <div className="cl">
        <span>Charting <b>{metric.label} by hour</b> · click any number above to chart it</span>
        <Seg label="Chart view" value={cum ? 'cum' : 'hourly'} onChange={v => setCum(v === 'cum')} options={[['hourly', 'Hourly'], ['cum', 'Cumulative']]} />
      </div>
      <Chart rows={series} metric={metric} groupBy="hourly" partialLast={false} height={vw >= 1440 ? 260 : 200} shade={false} marks={marks}
        xLabel={r => hourLabel(r.hour)} tipLabel={r => hourRange(r.hour)} prevName={pn} now={now != null ? { i: now, label: `Now ${istClock(data.cutoff)}` } : null} />
      <div className="leg">
        <span><i />{data.isToday ? 'Today' : shortDate(data.date)}</span><span><i className="p" />{data.isToday ? 'Yesterday' : shortDate(data.prevDate)}</span>
        {metric.proj && <span><i className="pj" />Rest of today, projected</span>}
        <span className="sp" />
        {marks.best && <span><span className="dot" style={{ background: '#1f8a4c' }} />{hourRange(marks.best.i)} best hour · {signed(marks.best.pct)} vs average</span>}
        {marks.low && <span><span className="dot" style={{ background: '#c0392b' }} />{hourRange(marks.low.i)} weakest · {signed(marks.low.pct)} vs average</span>}
      </div>
    </section>
  )
}

function HourTable({ data, rows }) {
  const [by, setBy] = useState('rev')
  const t = useMemo(() => hourTable(data, rows), [data, rows])
  const pn = prevNameOf(data)
  const o = by === 'orders'
  const csv = () => {
    const head = ['Hour', 'Orders', 'Revenue', `${pn} orders`, `${pn} revenue`, 'AOV', 'Running today', `Running ${pn}`]
    const body = t.rows.map(r => [hourRange(r.hour), r.orders, Math.round(r.rev), r.prevOrders, Math.round(r.prevRev), Math.round(r.aov), Math.round(r.cumRev), Math.round(r.prevCumRev)])
    download(`d2c_hourly_${data.date}${data.sub ? `_${data.sub}` : ''}.csv`, [head, ...body].map(l => l.map(c => `"${c}"`).join(',')).join('\n'))
  }
  return (
    <section className="card" aria-label="Hour by hour">
      <div className="ct">
        <div><h3>Hour by hour</h3><span className="s">{data.isToday ? `vs ${pn} at the same hour` : `vs ${pn}`}</span></div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Seg label="Compare by" value={by} onChange={setBy} options={[['rev', 'Revenue'], ['orders', 'Orders']]} />
          <button type="button" className="btn ghost" onClick={csv}>↓ Export</button>
        </div>
      </div>
      <div className="tw">
        <table className="ht">
          <thead><tr>
            <th>Hour</th><th className="r">Orders</th><th className="r">Revenue</th><th>Vs {pn}</th><th className="r">{data.isToday ? 'Yesterday' : shortDate(data.prevDate)}</th><th className="r">Change</th><th className="r">AOV</th><th className="r">Running {data.isToday ? 'today' : ''} / {pn}</th>
          </tr></thead>
          <tbody>
            {t.rows.map(r => (
              <tr key={r.hour} className={r.inProgress ? 'now' : undefined}>
                <td className="b nw">{hourRange(r.hour)}{r.inProgress && <span className="live">LIVE</span>}</td>
                <td className="r">{fmtN(r.orders)}</td>
                <td className="r b">{fmt(r.rev)}</td>
                <td><span className="vb" title={`${o ? fmtN(r.orders) : fmt(r.rev)} vs ${o ? fmtN(r.prevOrders) : fmt(r.prevRev)} ${pn}`}><i style={{ width: `${(o ? r.barOrd : r.barRev) * 100}%` }} /><u style={{ left: `calc(${(o ? r.tickOrd : r.tickRev) * 100}% - 1px)` }} /></span></td>
                <td className="r m">{o ? fmtN(r.prevOrders) : fmt(r.prevRev)}{r.inProgress && <span className="m"> · full hr</span>}</td>
                <td className="r">{r.inProgress ? <span className="fill">filling · {r.minutes ?? 0} of 60 min</span> : <Delta value={o ? r.deltaOrd : r.deltaRev} />}</td>
                <td className="r">{r.orders ? rupees(r.aov) : '—'}</td>
                <td className="r rt"><b>{fmt(r.cumRev)}</b><span className="m"> / {fmt(r.prevCumRev)}</span></td>
              </tr>
            ))}
            {t.rows.length === 0 && <tr><td colSpan={8} className="empty">No orders yet today.</td></tr>}
          </tbody>
          <tfoot><tr>
            <td>Total{data.isToday ? ` till ${istClock(data.cutoff)}` : ''}</td><td className="r">{fmtN(t.total.orders)}</td><td className="r">{fmt(t.total.rev)}</td><td />
            <td className="r">{o ? fmtN(t.total.prevOrders) : fmt(t.total.prevRev)}</td><td className="r"><Delta value={o ? t.total.deltaOrd : t.total.deltaRev} /></td><td className="r">{rupees(t.total.aov)}</td><td />
          </tr></tfoot>
        </table>
      </div>
    </section>
  )
}

function Movers({ data, rows }) {
  const [kind, setKind] = useState('products')
  const [open, setOpen] = useState(false)
  const opener = useRef(null)
  const items = useMemo(() => moverItems(data, rows, kind), [data, rows, kind])
  const { growing, falling } = useMemo(() => topMovers(items, 5), [items])
  const pn = prevNameOf(data)
  const cmp = data.isToday ? `${pn} at this time` : pn
  const signed = v => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`
  const all = useMemo(() => [...items].sort((a, b) => Math.abs(b.change) - Math.abs(a.change)), [items])
  return (
    <section className="card mv" aria-label="Top movers">
      <div className="ct"><div><h3>Top movers</h3><span className="s">biggest ₹ change vs {cmp}</span></div><Seg label="Movers of" value={kind} onChange={setKind} options={MOVER_KINDS} /></div>
      <div className="cols"><MoversList tone="g" rows={growing} empty={`Nothing grew vs ${cmp}.`} /><MoversList tone="f" rows={falling} empty={`Nothing fell vs ${cmp}.`} /></div>
      <div className="foot2"><span className="m">Ranked by ₹ change, so small items with big % swings don't crowd the list{kind === 'products' ? ' · products by product sales' : ''}</span>
        <button type="button" className="btn" ref={opener} onClick={() => setOpen(true)}>View all movers →</button></div>
      {open && (
        <Modal title="All movers" sub={`${MOVER_KINDS.find(k => k[0] === kind)[1]} · ₹ change vs ${cmp}`} onClose={() => { setOpen(false); opener.current?.focus() }}>
          <table>
            <thead><tr><th>#</th><th>Name</th><th className="r">{data.isToday ? 'Today' : shortDate(data.date)}</th><th className="r">{data.isToday ? 'Yesterday' : shortDate(data.prevDate)}</th><th className="r">₹ change</th><th className="r">% change</th></tr></thead>
            <tbody>{all.map((r, i) => (
              <tr key={r.key}><td className="m">{i + 1}</td><td><b>{r.name}</b>{r.sub && <span className="m"> · {r.sub}</span>}</td><td className="r">{fmt(r.rev)}</td><td className="r m">{fmt(r.prev)}</td>
                <td className="r b" style={{ color: r.change >= 0 ? '#1f8a4c' : '#c0392b' }}>{signed(r.change)}</td><td className="r">{r.isNew ? <span className="pill good">new</span> : <Delta value={r.pct} />}</td></tr>
            ))}</tbody>
          </table>
        </Modal>
      )}
    </section>
  )
}

// "Show all" without growing the card: the list keeps the height it had collapsed and scrolls inside instead.
function useFixedExpand() {
  const ref = useRef(null)
  const [all, setAll] = useState(false)
  const [h, setH] = useState(null)
  const toggle = () => {
    if (!all) setH(ref.current?.offsetHeight || null)
    else if (ref.current) ref.current.scrollTop = 0
    setAll(a => !a)
  }
  const reset = () => { setAll(false); if (ref.current) ref.current.scrollTop = 0 }
  const style = all && h ? { maxHeight: h, overflowY: 'auto' } : undefined
  return { ref, all, toggle, reset, style }
}

function TrafficMix({ data }) {
  const v = useMemo(() => trafficView(data), [data])
  const { ref: listRef, all, toggle, style: listStyle } = useFixedExpand()
  const pn = prevNameOf(data)
  const shown = all ? v.table : v.table.slice(0, v.rows.length)
  const rest = v.table.slice(v.rows.length)
  const colour = (name, i) => MIX_SHADES[Math.min(MIX_SHADES.length - 1, v.barCur.findIndex(c => c.name === name))] || (i < v.rows.length ? MIX_SHADES[0] : '#c9d3ce')
  const tone = x => (x == null || Math.abs(x) < 0.05 ? undefined : x >= 0 ? '#1f8a4c' : '#c0392b')
  return (
    <section className="card ws tm" aria-label="Traffic mix">
      <div className="ct"><div><h3>Traffic mix</h3><span className="s">how each source's share of revenue shifted · orders, AOV and ₹ change by source</span></div></div>
      <MixRows prev={v.barPrev} prevLabel={data.isToday ? 'Yesterday' : shortDate(data.prevDate)} cur={v.barCur} curLabel={data.isToday ? 'Today' : shortDate(data.date)} />
      <p className="why">{v.sentence}{v.moverSentence && <> {v.moverSentence}</>}</p>
      <div className={`tpw${all ? ' scr' : ''}`} ref={listRef} style={listStyle}>
        <table className="st">
          <colgroup><col /><col style={{ width: 96 }} /><col style={{ width: 120 }} /><col style={{ width: 110 }} /><col style={{ width: 104 }} /><col style={{ width: 190 }} /><col style={{ width: 104 }} /><col style={{ width: 96 }} /></colgroup>
          <thead><tr>
            <th>Source</th><th className="r">Orders</th><th className="r">Revenue</th>
            <th className="r">₹ change <Info label="₹ change" text={`Revenue minus ${pn}'s revenue${data.isToday ? ' at the same minute' : ''}. Adds up to the total change across all sources.`} /></th>
            <th className="r">AOV <Info label="AOV by source" text={`Revenue ÷ orders. Red when more than ${v.lowGap}% below the D2C average of ${rupees(v.d2cAov)} (5+ orders).`} /></th>
            <th>Share of revenue</th><th className="r">Share of orders</th><th className="r">Growth</th>
          </tr></thead>
          <tbody>
            {shown.map((x, i) => (
              <tr key={x.key}>
                <td><div className="cn"><span className="dot" style={{ background: colour(x.name, i) }} /><div className="cl"><b title={x.name}>{x.name}</b><span className="m">{x.kind}</span></div></div></td>
                <td className="r">{fmtN(x.orders)}<div className="sub">was {fmtN(x.prevOrders || 0)}</div></td>
                <td className="r b">{fmt(x.rev)}<div className="sub">{fmt(x.prevRev || 0)} {pn}</div></td>
                <td className="r" style={{ color: tone(x.change), fontWeight: 600 }}>{x.change === 0 ? '—' : `${x.change > 0 ? '+' : '−'}${fmt(Math.abs(x.change))}`}</td>
                <td className="r"><span style={{ color: x.low ? '#c0392b' : undefined, fontWeight: x.low ? 700 : undefined }}>{x.orders ? rupees(x.aov) : '—'}</span><div className="sub">{x.prevAov ? `was ${rupees(x.prevAov)}` : '\u00a0'}</div></td>
                <td><div className="shr"><span className="shb"><i style={{ width: `${x.share / v.maxShare * 100}%` }} /></span><span>{x.share.toFixed(1)}%</span></div>
                  <div className="sub" style={{ color: tone(x.shareChange) }}>{x.shareChange == null ? '\u00a0' : `${ptText(x.shareChange)} vs ${pn}`}</div></td>
                <td className="r">{x.orderShare.toFixed(1)}%<div className="sub">{x.prevOrderShare == null ? '\u00a0' : `was ${x.prevOrderShare.toFixed(1)}%`}</div></td>
                <td className="r">{x.isNew ? <span className="new">new</span> : <Delta value={x.growth} />}</td>
              </tr>
            ))}
            {rest.length > 0 && <tr className={`fold${all ? ' stick' : ''}`}><td colSpan={8}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>{all ? `Showing all ${v.table.length} sources` : `${rest.length} smaller sources · ${fmt(v.foldedRev)} (${v.foldedShare.toFixed(1)}%)`}</span>
              <button type="button" className="lk" onClick={toggle}>{all ? 'Show top 5' : `Show all ${v.table.length} sources →`}</button>
            </div></td></tr>}
          </tbody>
        </table>
      </div>
      {v.aovTiles.length > 0 && (
        <div className="aovt">
          <h4>Average order by source <Info label="Average order by source" text={`Revenue ÷ orders for each source (5+ orders). Red when more than ${v.lowGap}% below the D2C average of ${rupees(v.d2cAov)}.`} /></h4>
          <div className="tl">{v.aovTiles.map(x => <div key={x.name} className={x.low ? 'low' : undefined} title={x.gap == null ? '' : `${x.gap >= 0 ? '+' : '−'}${Math.abs(x.gap).toFixed(0)}% vs D2C average`}><span>{x.name}</span><b>{rupees(x.aov)}</b><em>{x.gap == null ? '' : `${x.gap >= 0 ? '+' : '−'}${Math.abs(x.gap).toFixed(0)}% vs D2C avg ${rupees(v.d2cAov)}`}</em></div>)}</div>
        </div>
      )}
    </section>
  )
}

// Mini chart of one product's sales by hour: today's bars, yesterday's dashed line (same scale).
function Spark({ v, pv, now }) {
  const W = 126, H = 28, bw = W / 24
  const max = Math.max(1, ...v, ...pv)
  const y = x => H - 1 - x / max * (H - 3)
  const line = pv.map((x, i) => `${(i + 0.5) * bw},${y(x)}`).join(' ')
  return (
    <svg className="spk" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="#e3e9e5" />
      {v.map((x, i) => x > 0 && <rect key={i} x={i * bw + 0.6} width={bw - 1.2} y={y(x)} height={H - 1 - y(x)} rx="1" fill={now != null && i === now ? '#7fb79a' : '#1f5a3d'} />)}
      <polyline points={line} fill="none" stroke="#18221d" strokeOpacity=".45" strokeWidth="1.2" strokeDasharray="2 2" />
    </svg>
  )
}

// Top products: full-width table (as before the redesign), variants or product families, top 10 with "Show all".
function TopProducts({ data, onOpenProduct }) {
  const [mode, setMode] = useState('variants')
  const { ref: listRef, all, toggle, reset, style: listStyle } = useFixedExpand()
  const b = useMemo(() => bestView(data), [data])
  const t = useMemo(() => productTable(data, mode), [data, mode])
  const fams = useMemo(() => productTable(data, 'families').rows, [data])
  const v = mode === 'variants'
  const list = t.rows
  const vis = all ? list : list.slice(0, 10)
  const pnShort = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  const pn = data.isToday ? 'yesterday at this time' : shortDate(data.prevDate)
  const famMax = Math.max(1, fams[0]?.share || 0)
  const nowHr = data.isToday && data.cutoff ? istHour(data.cutoff) : null
  const cols = v ? 11 : 9
  return (
    <section className="card tp" aria-label="Top products">
      <div className="ct">
        <div><h3>Top products {data.isToday ? 'today' : shortDate(data.date)}</h3><span className="s">share of product sales ({fmt(data.productTotals?.value || 0)} across all products) · change vs {pn}{v ? ' · click a row for hourly sales and stock' : ''}</span></div>
        <Seg label="Group" value={mode} onChange={x => { setMode(x); reset() }} options={[['variants', 'Variants'], ['families', 'Product families']]} />
      </div>
      {fams.length > 0 && (
        <div className="fam">
          {fams.slice(0, 4).map(f => (
            <div key={f.family}>
              <div className="n" title={f.family}>{f.family}</div>
              <div className="v">{fmt(f.value)} <span className="m">{f.share.toFixed(1)}%</span><span className="d">{f.isNew ? <span className="new">new</span> : <Delta value={f.delta} />}</span></div>
              <div className="b"><i style={{ width: `${f.share / famMax * 100}%` }} /></div>
            </div>
          ))}
        </div>
      )}
      <div className={`tpw${all ? ' scr' : ''}`} ref={listRef} style={listStyle}>
        <table className="pt">
          <colgroup>
            <col style={{ width: 32 }} /><col /><col style={{ width: 78 }} /><col style={{ width: 72 }} /><col style={{ width: 92 }} />
            <col style={{ width: 172 }} />{v && <col style={{ width: 144 }} />}{v && <col style={{ width: 98 }} />}<col style={{ width: 112 }} /><col style={{ width: 92 }} />
          </colgroup>
          <thead><tr>
            <th>#</th><th>{v ? 'Product' : 'Product family'}</th>
            <th className="r">Units</th><th className="r">{v ? 'Orders' : 'Variants'}</th>
            <th className="r">Avg price <Info label="Avg price" text="Product sales ÷ units: the average price a unit sold for after item discounts. Shows the earlier price underneath only when it moved by 0.5% or more." /></th>
            <th>Share of product sales</th>
            {v && <th>Sales by hour <Info label="Sales by hour" text={`Bars: this product's sales in each hour ${data.isToday ? 'today (light bar = hour still filling)' : 'that day'}. Dashed line: ${pnShort}, same scale.`} /></th>}
            {v && <th className="r">Peak hour</th>}
            <th className="r">Product sales</th><th className="r">Vs {pnShort}</th>
          </tr></thead>
          <tbody>
            {vis.map((p, i) => {
              const cells = <>
                <td className="m">{i + 1}</td>
                <td className="pc">{v
                  ? <><div className="pl"><span className="pn" title={p.title}>{p.name}</span></div><div className="sku">{p.variant && <span className="chip">{p.variant}</span>}<span>{p.sku}</span></div></>
                  : <span className="pn">{p.family}</span>}</td>
                <td className="r">{fmtN(p.units)}<div className="sub">was {fmtN(p.prevUnits || 0)}</div></td>
                <td className="r">{v ? fmtN(p.orders) : p.variants}</td>
                <td className="r">{p.price == null ? '—' : rupees(p.price)}<div className="sub">{p.priceDelta != null && Math.abs(p.priceDelta) >= 0.5 ? `was ${rupees(p.prevPrice)}` : '\u00a0'}</div></td>
                <td><div className="shr"><span className="shb"><i style={{ width: `${p.share / t.maxShare * 100}%` }} /></span><span>{p.share.toFixed(1)}%</span></div>
                  <div className="sub" style={{ color: p.shareChange == null ? undefined : p.shareChange >= 0 ? '#1f8a4c' : '#c0392b' }}>{p.shareChange == null ? '\u00a0' : `${ptText(p.shareChange)} vs ${pnShort}`}</div></td>
                {v && <td>{p.spark ? <Spark v={p.spark.v} pv={p.spark.pv} now={nowHr} /> : <span className="m">—</span>}</td>}
                {v && <td className="r">{p.peak == null ? '—' : <>{hourRange(p.peak)}<div className="sub">{fmt(p.peakValue)}</div></>}</td>}
                <td className="r b">{fmt(p.value)}<div className="sub">{fmt(p.prevValue || 0)} {pnShort}</div></td>
                <td className="r">{p.isNew ? <span className="new">new</span> : <Delta value={p.delta} />}</td>
              </>
              return v
                ? <tr key={p.key} className="click" tabIndex={0} onClick={() => onOpenProduct(p)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenProduct(p) } }} title="Hourly sales and stock">{cells}</tr>
                : <tr key={p.key}>{cells}</tr>
            })}
            {vis.length === 0 && <tr><td colSpan={cols} className="empty">No products sold yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="foot" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span>Top 10 = <b>{b.topShare.toFixed(0)}%</b> of product sales <Info label="What are product sales?" text={PRODUCT_SALES_TEXT} /> · <b style={{ color: '#c0392b' }}>{b.fell}</b> fell · <b style={{ color: '#1f8a4c' }}>{b.grew}</b> grew</span>
        {list.length > 10 && <button type="button" className="btn ghost" onClick={toggle}>{all ? 'Show top 10' : `Show all ${list.length} →`}</button>}
      </div>
    </section>
  )
}

function PaymentMix({ data }) {
  const v = useMemo(() => paymentMixView(data), [data])
  const pn = prevNameOf(data)
  const tone = x => (x == null || Math.abs(x) < 0.05 ? undefined : x >= 0 ? '#1f8a4c' : '#c0392b')
  const colour = name => MIX_SHADES[Math.min(MIX_SHADES.length - 1, Math.max(0, v.barCur.findIndex(c => c.name === name)))]
  return (
    <section className="card ws tm pm" aria-label="Payment mix">
      <div className="ct"><div><h3>Payment mix</h3><span className="s">share of revenue and orders by payment type · AOV and cancellations per type</span></div></div>
      <div className="pmt">
        {v.tiles.map(t => (
          <div key={t.key}>
            <span className="l">{t.label}</span>
            <div className="v"><b>{t.value}</b>{t.delta != null && <Delta value={t.delta} unit={t.unit} lowerIsBetter={t.lower} />}</div>
            <span className="m">{t.sub}</span>
          </div>
        ))}
      </div>
      <MixRows prev={v.barPrev} prevLabel={data.isToday ? 'Yesterday' : shortDate(data.prevDate)} cur={v.barCur} curLabel={data.isToday ? 'Today' : shortDate(data.date)} />
      <p className="why">{v.sentence}</p>
      <div className="tpw">
        <table className="st">
          <colgroup><col /><col style={{ width: 96 }} /><col style={{ width: 120 }} /><col style={{ width: 104 }} /><col style={{ width: 100 }} /><col style={{ width: 184 }} /><col style={{ width: 100 }} /><col style={{ width: 132 }} /><col style={{ width: 92 }} /></colgroup>
          <thead><tr>
            <th>Payment type</th><th className="r">Orders</th><th className="r">Revenue</th>
            <th className="r">₹ change</th><th className="r">AOV</th><th>Share of revenue</th><th className="r">Share of orders</th>
            <th className="r">Cancelled <Info label="Cancelled by payment type" text="Revenue of orders cancelled so far, the number of those orders and the share of this type's orders that were cancelled. Cancelled orders are still in revenue, as on the D2C tab." /></th>
            <th className="r">Growth</th>
          </tr></thead>
          <tbody>
            {v.table.map(x => (
              <tr key={x.key}>
                <td><div className="cn"><span className="dot" style={{ background: colour(x.name) }} /><div className="cl"><b>{x.name}</b><span className="m">{x.key === 'Prepaid' ? 'paid online at checkout' : x.key === 'COD' ? 'cash on delivery' : 'part paid now, rest on delivery'}</span></div></div></td>
                <td className="r">{fmtN(x.orders)}<div className="sub">was {fmtN(x.prevOrders || 0)}</div></td>
                <td className="r b">{fmt(x.rev)}<div className="sub">{fmt(x.prevRev || 0)} {pn}</div></td>
                <td className="r" style={{ color: tone(x.change), fontWeight: 600 }}>{x.change === 0 ? '—' : `${x.change > 0 ? '+' : '−'}${fmt(Math.abs(x.change))}`}</td>
                <td className="r">{x.orders ? rupees(x.aov) : '—'}<div className="sub">{x.prevAov ? `was ${rupees(x.prevAov)}` : '\u00a0'}</div></td>
                <td><div className="shr"><span className="shb"><i style={{ width: `${x.share / v.maxShare * 100}%` }} /></span><span>{x.share.toFixed(1)}%</span></div>
                  <div className="sub" style={{ color: tone(x.shareChange) }}>{x.shareChange == null ? '\u00a0' : `${ptText(x.shareChange)} vs ${pn}`}</div></td>
                <td className="r">{x.orderShare.toFixed(1)}%<div className="sub">{x.prevOrderShare == null ? '\u00a0' : `was ${x.prevOrderShare.toFixed(1)}%`}</div></td>
                <td className="r">{x.cOrders ? <>{fmt(x.cRev)}<div className="sub">{fmtN(x.cOrders)} orders · {x.cancelRate.toFixed(1)}%{x.prevCancelRate != null ? ` (was ${x.prevCancelRate.toFixed(1)}%)` : ''}</div></> : <span className="m">none</span>}</td>
                <td className="r">{x.isNew ? <span className="new">new</span> : <Delta value={x.growth} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function RestOfToday({ data, rows }) {
  const r = useMemo(() => restOfDay(data, rows), [data, rows])
  if (!r) return null
  const max = Math.max(1, ...r.strip.map(x => x.prev))
  const LABELS = { 0: '12 AM', 6: '6 AM', 12: '12 PM', 18: '6 PM', 23: '11 PM' }
  return (
    <section className="card rest2" aria-label="Rest of today">
      <div className="ct"><div><h3>Rest of today</h3><span className="s">what yesterday did from here, and what today needs to beat it</span></div></div>
      <div className="rg">
        <div className="rs">
          <div className="big">
            <span className="l">Needed to beat yesterday</span>
            <b style={{ color: r.beaten ? '#1f8a4c' : undefined }}>{r.beaten ? 'Already beaten' : fmt(r.toBeat)}</b>
            <span className="m">yesterday closed {fmt(r.prevClose)} · today so far {fmt(data.totals.cur.rev)}</span>
          </div>
          <div className="kv"><span className="l">Projected close</span><div className="v"><b>{fmt(r.projected)}</b><Delta value={r.vsClose} /></div><span className="m">vs {fmt(r.prevClose)} yesterday</span></div>
          <div className="kv"><span className="l">Still to come</span><div className="v"><b>{fmt(r.toCome)}</b></div><span className="m">at today's pace ({r.pace >= 1 ? '+' : '−'}{Math.abs((r.pace - 1) * 100).toFixed(0)}% vs yesterday)</span></div>
          <div className="kv"><span className="l">Pace needed from here</span><div className="v"><b>{r.beaten || r.needVsYest == null ? '—' : `${r.needVsYest >= 0 ? '+' : '−'}${Math.abs(r.needVsYest).toFixed(0)}%`}</b></div><span className="m">{r.beaten ? 'yesterday already beaten' : 'vs yesterday over the same remaining hours'}</span></div>
          <div className="kv"><span className="l">Time left</span><div className="v"><b>{r.hoursLeft.toFixed(1)} hrs</b></div><span className="m">to midnight IST</span></div>
        </div>
        <div className="rv">
          <div className="sh">
            <span>Yesterday by hour</span>
            <span className="m"><i className="k past" /> behind us <i className="k now" /> filling now <i className="k ahead" /> still ahead · {fmt(r.aheadTotal)} still ahead{r.bestAhead ? ` · biggest: ${hourRange(r.bestAhead.hour)} ${fmt(r.bestAhead.prev)}` : ''}</span>
          </div>
          <div className="strip" role="img" aria-label={`Yesterday's revenue by hour; ${fmt(r.aheadTotal)} of it is still ahead of now`}>
            {r.strip.map(x => <div key={x.hour} className={`c ${x.state}`} title={`${hourRange(x.hour)} yesterday: ${fmt(x.prev)}`}><i style={{ height: `${Math.max(x.prev > 0 ? 3 : 0, x.prev / max * 100)}%` }} /></div>)}
          </div>
          <div className="sl">{r.strip.map(x => <span key={x.hour}>{LABELS[x.hour] || ''}</span>)}</div>
          <table className="stt">
            <thead><tr><th>Stretch</th><th className="r">Yesterday</th><th className="r">Share of its day</th><th className="r">Still ahead</th><th className="r">At today's pace</th></tr></thead>
            <tbody>
              {r.stretches.map(s => (
                <tr key={s.key} className={s.passed ? 'pass' : undefined}>
                  <td className="b">{s.label}</td><td className="r">{fmt(s.value)}</td><td className="r">{s.share.toFixed(0)}%</td>
                  <td className="r">{s.passed ? <span className="m">behind us</span> : s.ahead < s.value ? fmt(s.ahead) : 'all'}</td>
                  <td className="r b">{s.passed || !s.ahead ? '—' : `≈ ${fmt(s.atPace)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="tip"><b>Tip · </b>{r.tip}</div>
    </section>
  )
}

function Footer({ data }) {
  return (
    <p className="pgfoot">
      <b>Source:</b> Shopify orders from the MyFrido and Mobility stores (#MF / #FM; POS excluded; cancelled included, as on the D2C tab), synced every 30–40 min{data.isToday && data.cutoff ? `; last sync ${istClock(data.cutoff)} IST` : ''}. Hours are IST; yesterday is cut at the same minute.
      {' '}<b>{PROJECTION_TEXT.split(':')[0]}:</b>{PROJECTION_TEXT.slice(PROJECTION_TEXT.indexOf(':') + 1)}
      {' '}<b>{PRODUCT_SALES_TEXT.split(':')[0]}:</b>{PRODUCT_SALES_TEXT.slice(PRODUCT_SALES_TEXT.indexOf(':') + 1)}
    </p>
  )
}

function Skeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} aria-busy="true" aria-label="Loading hourly sales">
      <div className="skel" style={{ height: 560 }} />
      <div className="skel" style={{ height: 380 }} />
    </div>
  )
}

export default function HourlyDesktop({ data, rows, store, setStore, loading, error, onOpenProduct }) {
  return (
    <div className="sv2 page hrv">
      <style>{SV2_CSS}{CHANNEL_TAB_CSS}{INFO_CSS}{HEADLINE_CSS}{MOVERS_CSS}{WHATSOLD_CSS}{CSS}</style>
      <SubRow store={store} setStore={setStore} data={data} />
      {error && !data && <div className="err">Could not load hourly sales: {error}</div>}
      {!data && loading && <Skeleton />}
      {data && <>
        <Hero data={data} rows={rows} error={error} store={store} />
        <HourTable data={data} rows={rows} />
        <Movers data={data} rows={rows} />
        <TrafficMix data={data} />
        <PaymentMix data={data} />
        {data.isToday && <RestOfToday data={data} rows={rows} />}
        <TopProducts data={data} onOpenProduct={onOpenProduct} />
        <Footer data={data} />
      </>}
    </div>
  )
}
