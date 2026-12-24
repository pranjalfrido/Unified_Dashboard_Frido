import { useEffect, useRef, useState } from 'react'
import { partialRef } from '../../shell/PartialBits.jsx'
import { istTodayStr, dayMonLabel } from '../../shell/partialDay.js'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import ScrollTabs from '../../sales/desktop/ScrollTabs.jsx'
import { Seg } from '../../shell/Seg.jsx'
import FilterDrawer from '../../shell/FilterDrawer.jsx'
import { prevRange } from '../../overview/usePrevPeriod.js'
import { rangeShort } from './perfFmt.js'
import { SERIES, kGap, BAR_UNDER, LINE_ONE } from '../../shell/seriesPalette.js'

// Logistics › Performance, new desktop layout: the strip (Forward / Reverse, Filters, Export), the headline, the two KPI rows and the trend chart.
// Display only: every number is the same expression today's hero / KPI cards use (k = current period, pk = previous period).
const GOOD = '#2f7a55', BAD = '#b5483b'
const n = v => (v || 0).toLocaleString('en-IN')
const p1 = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—')
const rt = (a, b) => (b ? (a / b) * 100 : null)   // the rate itself, so the tile change is the change of the rate (same as the insight sentence)
const d1 = v => (v != null ? `${(+v).toFixed(1)}d` : '—')
const big = v => (v == null ? '—' : v >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(v))
const gmv = v => (v == null ? '—' : v >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(1)} L` : v.toLocaleString('en-IN'))

// Same rule as today's LKpiCard badge: change % of cur vs prev; hidden when prev is 0 / missing or the change is >= 999%.
function chgOf(cur, prev, invert) {
  if (cur == null || prev == null || prev === 0) return null
  const c = ((cur - prev) / prev) * 100
  if (Math.abs(c) >= 999) return null
  const flat = Math.abs(c).toFixed(1) === '0.0'   // rounds to 0.0%: grey, not red/green
  return { text: `${c >= 0 ? '▲' : '▼'} ${Math.abs(c).toFixed(1)}%`, tone: flat ? 'nu' : (invert ? c < 0 : c >= 0) ? 'good' : 'bad' }
}

export function PerfInsight({ lines, title = 'What this says' }) {
  if (!lines || !lines.length) return null
  return (
    <div className="xg-insight" role="note" aria-label={title}>
      <div className="xg-it">{title}</div>
      {lines.map((l, i) => <div key={i} className="xg-il"><i className={`xg-dot ${l.tone}`} />{l.text}</div>)}
    </div>
  )
}

function Tile({ t, sel, onClick }) {
  const key = e => { if (onClick && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onClick() } }
  return (
    <div role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={key} className={`xc-kpi${sel ? ' sel' : ''}`} onClick={onClick} aria-pressed={onClick ? !!sel : undefined}>
      <div className="xc-eye">{t.label}{t.info && <InfoPopover text={t.info} label={`About ${t.label}`} />}</div>
      <div className="xc-kv">{t.value}</div>
      <div className="xc-kf">
        {t.chg && <span className={`xc-chip ${t.chg.tone}`}>{t.chg.text}</span>}
        <span title={t.sub}>{t.sub}</span>
      </div>
    </div>
  )
}

export function PerfHeadV2({ k, pk, trendData, gran, setGran, dirLabel, start, end, service = 'all' }) {
  const [mode, setMode] = useState('main')
  const P = pk || {}
  const tot = k.total_shipments
  const rev = dirLabel === 'Reverse'
  const status = [
    ['Delivered', k.delivered, GOOD],
    ['In transit', (k.in_transit || 0) + (k.pickup_pending || 0), '#8fb8a0'],
    ['RTO', k.rto, BAD],
    ['Cancelled', k.cancelled, '#b4bcb7'],
  ]
  const hero = chgOf(tot, P.total_shipments, false)
  const tiles1 = [
    rev
      ? { label: 'Failed pickup %', value: p1(k.cancelled, tot), sub: `${n(k.cancelled)} of ${n(tot)} pickups`, chg: chgOf(rt(k.cancelled, tot), rt(P.cancelled, P.total_shipments), true), info: 'Reverse pickups that were cancelled (the customer return never got collected) ÷ all reverse shipments created in the period. Reverse shipments are not returned to origin, so this is the Reverse equivalent of RTO %. A rise is bad (red).' }
      : { label: 'RTO %', value: p1(k.rto, tot), sub: `${n(k.rto)} of ${n(tot)} shipments`, chg: chgOf(rt(k.rto, tot), rt(P.rto, P.total_shipments), true), info: 'Shipments returned to origin (RTO) ÷ all shipments created in the period. A rise is bad (red).' },
    { label: 'FASR % (of att.)', value: p1(k.delivered_1attempt, k.total_ofd_attempts), sub: `${p1(k.delivered_1attempt, tot)} of total`, chg: chgOf(rt(k.delivered_1attempt, k.total_ofd_attempts), rt(P.delivered_1attempt, P.total_ofd_attempts)), info: rev ? 'First-attempt success rate: reverse pickups completed on the first attempt ÷ reverse pickups attempted.' : 'First-attempt success rate: delivered on the first attempt ÷ shipments attempted.' },
    { label: 'RASR % (of att.)', value: p1(k.delivered_multi, k.total_ofd_attempts), sub: `${p1(k.delivered_multi, tot)} of total`, chg: chgOf(rt(k.delivered_multi, k.total_ofd_attempts), rt(P.delivered_multi, P.total_ofd_attempts)), info: rev ? 'Re-attempt success rate: reverse pickups completed after more than one attempt ÷ reverse pickups attempted.' : 'Re-attempt success rate: delivered after more than one attempt ÷ shipments attempted.' },
    { label: 'Multi-att del', value: big(k.delivered_multi), sub: `${p1(k.delivered_multi, tot)} of total`, chg: chgOf(k.delivered_multi, P.delivered_multi), info: rev ? 'Reverse pickups completed on the second attempt or later.' : 'Delivered on the second attempt or later.' },
    { label: 'Total attempted', value: big(k.total_ofd_attempts), sub: `${p1(k.total_ofd_attempts, tot)} of total`, chg: chgOf(k.total_ofd_attempts, P.total_ofd_attempts), info: rev ? 'Reverse pickups the courier attempted at least once.' : 'Shipments that went out for delivery at least once.' },
  ]
  const spd = (label, key, sub, info, mk) => ({ label, value: d1(k[key]), sub, chg: chgOf(k[key], P[key], true), info, mode: mk })
  const tiles2 = [
    spd('Avg processing', 'avg_processing', 'Order → AWB', 'Days from order to AWB (label created).', 'avg_processing_days'),
    spd('Avg pickup', 'avg_pickup', 'AWB → pickup', 'Days from AWB to the courier picking the parcel up.', 'avg_pickup_days'),
    spd('Avg in-transit', 'avg_intransit', 'Pickup → delivery', 'Days from pickup to delivery.', 'avg_intransit_days'),
    spd('Avg fulfilment', 'avg_fulfilment', 'Order → delivery', 'Days from order to delivery.', 'avg_fulfilment_days'),
    spd('Avg RTO TAT', 'avg_rto_tat', 'RTO marked → RTO delivered', 'Days from the RTO mark to the parcel reaching us.'),
  ]
  // SDD/NDD only (no SDD/NDD reverse, and Standard / All mix in surface parcels where "same day" has no meaning): delivered on the order date / the day after, over delivered shipments
  const sddTiles = service === 'SDD/NDD' && !rev ? [
    { label: 'Delivered same day %', value: p1(k.delivered_same_day, k.delivered), sub: `${n(k.delivered_same_day)} of ${n(k.delivered)} delivered`, chg: chgOf(rt(k.delivered_same_day, k.delivered), rt(P.delivered_same_day, P.delivered)), info: 'SDD/NDD shipments delivered on the order date ÷ delivered shipments. Order date and delivery date are the same fields Avg fulfilment uses; shipments with no delivery date are not counted as delivered here.' },
    { label: 'Delivered next day %', value: p1(k.delivered_next_day, k.delivered), sub: `${n(k.delivered_next_day)} of ${n(k.delivered)} delivered`, chg: chgOf(rt(k.delivered_next_day, k.delivered), rt(P.delivered_next_day, P.delivered)), info: 'SDD/NDD shipments delivered the calendar day after the order date (not same day, not later) ÷ delivered shipments.' },
  ] : []
  const speedMode = mode !== 'main'
  const pr = prevRange(start, end)
  const chartData = trendData
  const caption = speedMode ? 'Average days · order → AWB, AWB → pickup, pickup → delivery, order → delivery' : 'Shipments, delivered % and RTO %'
  return (
    <section className="xc-card" aria-label="Headline">
      <div className="xc-hero">
        <div>
          <div className="xc-eye">Total shipments<InfoPopover text="Every shipment created in the selected period, after the page filters." label="About total shipments" /></div>
          <div className="xc-big">{n(tot)}{hero && <span className={`xc-chip ${hero.tone}`} style={{ fontSize: 13 }}>{hero.text}</span>}</div>
          <div className="xc-ctx">{dirLabel} · {rangeShort(start, end)} · GMV ₹{gmv(k.total_value)}{pr ? ` · vs ${rangeShort(pr.start, pr.end)}` : ''}</div>
        </div>
        <div className="xc-box">
          <div className="xc-bt"><div className="xc-eye">Shipment status<InfoPopover text="Delivered, still moving (in transit + pickup pending), returned to origin (RTO) and cancelled, as a share of all shipments. Lost and damaged are not shown." label="About shipment status" /></div><div className="xc-tot">{p1(k.delivered, tot)} delivered</div></div>
          <div className="xc-sbar" role="img" aria-label={status.map(s => `${s[0]} ${p1(s[1], tot)}`).join(', ')}>{status.filter(s => s[1] > 0).map(s => <i key={s[0]} style={{ flex: `${s[1]} 0 0`, background: s[2] }} />)}</div>
          <div className="xc-sleg">{status.map(s => <span key={s[0]}><i className="xc-sw" style={{ background: s[2] }} />{s[0]}<b>{p1(s[1], tot)}</b></span>)}</div>
        </div>
      </div>
      <div className="xg-kgrp">
        <div className="xg-kh">Delivery</div>
        <div className="xc-kpis">{tiles1.map(t => <Tile key={t.label} t={t} />)}</div>
      </div>
      {sddTiles.length > 0 && (
        <div className="xg-kgrp">
          <div className="xg-kh">Same / next-day delivery<span>SDD/NDD only · of delivered shipments</span></div>
          <div className="xc-kpis">{sddTiles.map(t => <Tile key={t.label} t={t} />)}</div>
        </div>
      )}
      <div className="xg-kgrp">
        <div className="xg-kh">Speed<span>days, lower is better · click a tile to chart it</span></div>
        <div className="xc-kpis">{tiles2.map(t => <Tile key={t.label} t={t} sel={t.mode && mode === t.mode} onClick={t.mode ? () => setMode(m => (m === t.mode ? 'main' : t.mode)) : undefined} />)}</div>
      </div>
      <div className="xg-chead">
        <div className="xc-chcap">Charting <b>{caption}</b>{speedMode ? '' : ' · click a Speed tile to switch'}</div>
        <select className="xg-sel" aria-label="Trend granularity" value={gran} onChange={e => setGran(e.target.value)}>{['Daily', 'Weekly', 'Monthly'].map(o => <option key={o}>{o}</option>)}</select>
      </div>
      <div className="xg-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} barCategoryGap={kGap(chartData.length)}>
            <CartesianGrid stroke="#eef2f0" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} minTickGap={18} />
            {speedMode
              ? <YAxis tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={34} tickFormatter={v => `${v}d`} />
              : <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={44} tickFormatter={v => (v >= 1000 ? `${v / 1000}k` : v)} />}
            {!speedMode && <YAxis yAxisId="r" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={36} tickFormatter={v => `${v}%`} />}
            {!speedMode && <YAxis yAxisId="r2" orientation="right" domain={[0, 'auto']} tick={{ fontSize: 11, fill: BAD }} tickLine={false} axisLine={false} width={36} tickFormatter={v => `${v}%`} />}
            <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }} formatter={(v, name) => (typeof v === 'number' && /%/.test(name) ? [`${v.toFixed(1)}%`, name] : [v, name])} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            {!speedMode && <Bar yAxisId="l" dataKey="total" name="Shipments" fill={BAR_UNDER} radius={[3, 3, 0, 0]} maxBarSize={34} />}
            {!speedMode && <Line connectNulls yAxisId="r" type="monotone" dataKey="del_pct" name="Delivered %" stroke={LINE_ONE} strokeWidth={2} dot={{ r: 2.5 }} />}
            {!speedMode && <Line connectNulls yAxisId="r2" type="monotone" dataKey="rto_pct" name="RTO %" stroke={BAD} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2.5 }} />}
            {partialRef(gran === 'Daily' && chartData.length > 1 && chartData.at(-1)?.label === dayMonLabel() && String(end || "").slice(0, 10) >= istTodayStr() ? chartData.at(-1).label : null, { yAxisId: speedMode ? undefined : 'l' })}
            {speedMode && [['avg_processing_days', 'Order → AWB', SERIES[0]], ['avg_pickup_days', 'AWB → pickup', SERIES[1]], ['avg_intransit_days', 'Pickup → delivery', SERIES[2]], ['avg_fulfilment_days', 'Order → delivery', SERIES[3]]].map(([key, name, col]) => (
              <Line connectNulls key={key} type="monotone" dataKey={key} name={name} stroke={col} strokeWidth={mode === key ? 3 : 1.6} strokeOpacity={mode === key ? 1 : 0.55} dot={false} />))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

// The strip: Forward / Reverse pills on the left; Filters and Export on the right.
const SERVICE_OPTS = [['all', 'All'], ['Standard', 'Standard'], ['SDD/NDD', 'SDD/NDD']]
export function PerfStripV2({ dir, onDir, service = 'all', onService, filterContent, activeCount, chips, onClear, exportItems }) {
  const [eo, setEo] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!eo) return
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setEo(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [eo])
  const right = (
    <div className="pv2-ctl xc-strip-r" ref={ref}>
      {onService && <Seg options={SERVICE_OPTS} value={service === 'Regular' ? 'Standard' : service} onChange={onService} label="Service type: Standard or SDD/NDD" />}
      <FilterDrawer count={activeCount} chips={chips} onClear={onClear}>{filterContent}</FilterDrawer>
      {exportItems?.length > 0 && (
        <div style={{ position: 'relative' }}>
          <button type="button" className="pv2-btn" aria-haspopup="menu" aria-expanded={eo} onClick={() => setEo(o => !o)}>Export ▾</button>
          {eo && <div className="pv2-menu" role="menu">{exportItems.map(it => <button key={it.label} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setEo(false); it.onClick() }}>{it.label}</button>)}</div>}
        </div>
      )}
    </div>
  )
  return (
    <ScrollTabs activeKey={dir} right={right}>
      {[['forward', 'Forward'], ['reverse', 'Reverse']].map(([id, l]) => (
        <button key={id} type="button" role="tab" aria-selected={dir === id} className={`stab${dir === id ? ' active' : ''}`} onClick={() => dir !== id && onDir(id)}>{l}</button>
      ))}
    </ScrollTabs>
  )
}
