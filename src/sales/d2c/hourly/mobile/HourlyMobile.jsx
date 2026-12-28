// Sales > D2C > Hourly sales, phone and tablet (< 1024 px), in the Sales › D2C phone style (SalesMobileView): the green
// header (App: HourlyPhoneHeader) carries the date, ⋯ and the store sub-tabs; the page is the same card stack as the D2C
// tab - master trend card (hero + hourly chart + KPI tiles), a pace card, then compact list cards. Every number comes
// from desktop/desktopModel.js, so the phone and the laptop always agree.
import { useMemo, useState } from 'react'
import { C, fmtN } from '../../../../utils.js'
import { rsTotal as fmt } from '../../../../responsive/phoneMoney.js'
import { useBreakpoint } from '../../../../responsive/useBreakpoint.js'
import MasterTrendCard from '../../../../responsive/MasterTrendCard.jsx'
import CompactRankRow from '../../../../responsive/CompactRankRow.jsx'
import SegmentToggle from '../../../../responsive/SegmentToggle.jsx'
import InfoStrip from '../../../../responsive/InfoStrip.jsx'
import InfoPopover from '../../../../responsive/InfoPopover.jsx'
import DeltaBadge from '../../../../responsive/DeltaBadge.jsx'
import MixBar, { MixLegend } from '../../../../responsive/MixBar.jsx'
import { Card, ShowAllButton, KV } from '../../../../responsive/CardKit.jsx'
import { istClock, istHour, hourRange, shortDate } from '../hourlyModel.js'
import {
  rupees, ptText, heroView, kpiStrip, chartSeries, hourTable, MOVER_KINDS, moverItems, topMovers,
  trafficView, paymentMixView, productTable, bestView, restOfDay, PROJECTION_TEXT, PRODUCT_SALES_TEXT,
} from '../desktop/desktopModel.js'

const M = C.m
const SHADES = [M.green, M.g2, M.g3, '#bcd6c6', M.g4, '#c9cfcb']
const ident = r => r
const sgnMoney = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v))}`
const muted = { fontSize: 12, color: M.muted }

function Row({ label, children, sub }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${M.line}`, fontSize: M.type.body, color: M.ink }}>
      <span style={{ color: M.muted, minWidth: 0 }}>{label}{sub && <span style={{ display: 'block', fontSize: 12 }}>{sub}</span>}</span>
      <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', flexShrink: 0, textAlign: 'right' }}>{children}</span>
    </div>
  )
}

// ── Master trend card: hero + hourly chart (today vs yesterday, ⋯ = hourly / cumulative) + KPI tiles ─────────────
function Trend({ data, rows, layout }) {
  const [cum, setCum] = useState(false)
  const hero = heroView(data)
  const kpis = kpiStrip(data)
  const pn = data.isToday ? 'yesterday at this time' : `on ${shortDate(data.prevDate)}`
  const nowIdx = data.isToday && data.cutoff ? istHour(data.cutoff) : -1
  // Per hour: each chartable metric today / yesterday. The hour still filling is plotted with what it has so far (faded).
  const trend = useMemo(() => {
    const keys = ['rev', 'orders', 'aov', 'units', 'cancel']
    const S = Object.fromEntries(keys.map(k => [k, chartSeries(data, rows, k, cum).series]))
    const src = { rev: r => r.rev || 0, orders: r => r.orders || 0, units: r => r.units || 0, cancel: r => r.cRev || 0 }
    const run = { rev: 0, orders: 0, units: 0, cancel: 0 }
    return rows.map((r, i) => {
      const o = { date: i, hour: r.hour }
      for (const k of keys) { o[k] = S[k][i].cur; o[`p_${k}`] = S[k][i].prev }
      if (i === nowIdx) {
        for (const k of Object.keys(src)) o[k] = (cum ? run[k] : 0) + src[k](r)
        o.aov = o.orders ? o.rev / o.orders : null
      }
      if (r.live && !r.inProgress) for (const k of Object.keys(src)) run[k] += src[k](r)
      return o
    })
  }, [data, rows, cum, nowIdx])
  const fmtFor = { rev: fmt, orders: fmtN, aov: rupees, units: fmtN, cancel: fmt }
  const metrics = [
    { key: 'rev', label: data.isToday ? `Revenue till ${istClock(data.cutoff) || '—'}` : `Revenue · ${shortDate(data.date)}`, tileLabel: 'Revenue', value: fmt(hero.rev), delta: hero.delta,
      sub: `${fmtN(hero.orders)} orders · ${fmt(hero.cmpRev)} ${pn}`, def: 'Revenue so far today (cancelled included, as on the D2C tab), compared with yesterday up to the same minute.' },
    ...kpis.map(k => ({ key: k.key, label: k.label, value: k.value, delta: k.delta, deltaPts: k.unit === 'pts', lowerIsBetter: !!k.lower, sub: k.was, def: k.tip })),
  ].map(x => (!fmtFor[x.key] ? x : { ...x, point: r => r[x.key], prevPoint: r => r[`p_${x.key}`], fmtPoint: fmtFor[x.key] }))
  const note = data.isToday
    ? <InfoStrip icon="●" text={`Live · synced ${istClock(data.cutoff) || '—'} IST · refreshes every 5 min`} detail={PROJECTION_TEXT} />
    : <InfoStrip text={`Day total for ${shortDate(data.date)}, compared with ${shortDate(data.prevDate)}`} />
  return (
    <MasterTrendCard key={`${data.date}|${data.sub}`} metrics={metrics} rawRows={trend} groupTrend={ident} layout={layout} fillLast note={note} granularity="daily"
      windowMenu={{ title: 'Show as', options: [{ id: 'hourly', label: 'Hourly' }, { id: 'cum', label: 'Cumulative' }], value: cum ? 'cum' : 'hourly', onChange: id => setCum(id === 'cum') }}
      hourly={{ grainLabel: 'Hourly', names: [data.isToday ? 'Today' : shortDate(data.date), data.isToday ? 'Yesterday' : shortDate(data.prevDate)], partialIdx: nowIdx, pointLabel: r => `${hourRange(r.hour)}${cum ? ' · running total' : ''}` }} />
  )
}

// ── Today's pace (like "December pace") ─────────────────────────────────────────────────────────────────────────────
function Pace({ data }) {
  const h = heroView(data), p = h.pace
  if (!p) return null
  return (
    <section aria-label="Today's pace" style={{ background: M.card, borderRadius: M.radius.card, padding: 16, boxShadow: M.cardShadow, minWidth: 0 }}>
      <h2 style={{ margin: 0, fontSize: M.type.cardTitle, fontWeight: 700, color: M.ink, display: 'inline-flex', alignItems: 'center', gap: 6 }}>Today's pace
        <InfoPopover title="Today's pace" text={`${PROJECTION_TEXT} The marker on the bar is yesterday's close.`} /></h2>
      <div style={{ fontSize: M.type.hero, fontWeight: 700, color: M.ink, letterSpacing: '-.02em', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{fmt(p.projected)}</div>
      <div style={muted}>projected for today</div>
      <div role="img" aria-label={`${p.donePct.toFixed(0)}% of the projected day is done`} style={{ position: 'relative', height: 8, borderRadius: 6, background: M.line, margin: '12px 0 6px' }}>
        <i style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${p.fillPct}%`, borderRadius: 6, background: M.green }} />
        {p.closePct != null && <u style={{ position: 'absolute', top: -3, bottom: -3, width: 2, left: `${p.closePct}%`, background: M.ink, textDecoration: 'none' }} />}
      </div>
      <div style={{ ...muted, marginBottom: 6, fontVariantNumeric: 'tabular-nums' }}>{fmt(data.totals.cur.rev)} so far · {p.donePct.toFixed(0)}% of the day · {Math.max(0, p.hoursLeft).toFixed(0)} hrs left</div>
      <Row label="vs yesterday at this time"><DeltaBadge delta={h.delta} size={13} /></Row>
      <Row label="vs yesterday's close" sub={`yesterday closed ${fmt(p.prevClose)}`}><DeltaBadge delta={p.vsClose} size={13} /></Row>
      <Row label="Needed to beat yesterday">{p.toBeat > 0 ? fmt(p.toBeat) : <span style={{ color: M.up }}>Already beaten</span>}</Row>
    </section>
  )
}

// ── Rest of today: yesterday's hours still ahead, stretches at today's pace, pace needed ───────────────────────────
function RestOfToday({ data, rows }) {
  const r = useMemo(() => restOfDay(data, rows), [data, rows])
  if (!r) return null
  const max = Math.max(1, ...r.strip.map(x => x.prev))
  const tone = { past: M.g4, now: M.g3, ahead: M.green }
  const pace = `${r.pace >= 1 ? '+' : '−'}${Math.abs((r.pace - 1) * 100).toFixed(0)}%`
  return (
    <Card title="Rest of today" sub={`What yesterday did from here · ${fmt(r.aheadTotal)} still ahead`}>
      <div role="img" aria-label={`Yesterday's revenue by hour; ${fmt(r.aheadTotal)} of it is still ahead`} style={{ display: 'grid', gridTemplateColumns: 'repeat(24, minmax(0,1fr))', gap: 2, height: 52, alignItems: 'end', borderBottom: `1px solid ${M.line}` }}>
        {r.strip.map(x => <i key={x.hour} title={`${hourRange(x.hour)} yesterday: ${fmt(x.prev)}`} style={{ display: 'block', height: `${Math.max(x.prev > 0 ? 3 : 0, x.prev / max * 100)}%`, background: tone[x.state], borderRadius: '2px 2px 0 0' }} />)}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', ...muted, margin: '4px 0 6px' }}><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span></div>
      {r.stretches.map(s => (
        <Row key={s.key} label={<span style={{ color: s.passed ? M.muted : M.ink, fontWeight: 600 }}>{s.label}</span>} sub={s.passed ? 'behind us' : `${s.share.toFixed(0)}% of its day${s.ahead && s.ahead < s.value ? ` · ${fmt(s.ahead)} still ahead` : ''}`}>
          {fmt(s.value)}{!s.passed && s.ahead > 0 && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: M.muted }}>≈ {fmt(s.atPace)} at today's pace</span>}
        </Row>
      ))}
      <Row label={<span style={{ color: M.ink, fontWeight: 600 }}>Pace needed from here</span>} sub={`today is running ${pace} vs yesterday`}>
        <span style={{ color: r.beaten ? M.up : r.needVsYest != null && r.pace - 1 >= r.needVsYest / 100 ? M.up : M.down }}>{r.beaten || r.needVsYest == null ? 'done' : `${r.needVsYest >= 0 ? '+' : '−'}${Math.abs(r.needVsYest).toFixed(0)}%`}</span>
      </Row>
      <InfoStrip icon="💡" text={`${r.tip}${r.bestAhead ? ` Biggest hour still ahead: ${hourRange(r.bestAhead.hour)} (${fmt(r.bestAhead.prev)} yesterday).` : ''}`} style={{ marginTop: 8 }} />
    </Card>
  )
}

// ── Hour by hour: newest first, top 8 + show all ────────────────────────────────────────────────────────────────────
function Hours({ data, rows }) {
  const [all, setAll] = useState(false)
  const t = useMemo(() => hourTable(data, rows), [data, rows])
  const list = [...t.rows].reverse()
  const shown = all ? list : list.slice(0, 8)
  const max = Math.max(1, ...list.map(r => r.rev))
  const pn = data.isToday ? 'yesterday' : shortDate(data.prevDate)
  return (
    <Card title="Hour by hour" sub={`Newest first · vs ${pn}${data.isToday ? ' at the same hour' : ''}`}>
      {shown.map((r, i) => (
        <CompactRankRow key={r.hour} name={<>{hourRange(r.hour)}{r.inProgress && <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 800, color: '#fff', background: '#0D9E68', borderRadius: 4, padding: '1px 5px', verticalAlign: 1 }}>LIVE</span>}</>}
          value={fmt(r.rev)} pct={`${fmtN(r.orders)} ord`} delta={r.inProgress ? null : r.deltaRev} barPct={r.rev / max * 100} last={i === shown.length - 1}
          sub={r.inProgress ? `filling · ${r.minutes ?? 0} of 60 min · ${pn} full hour ${fmt(r.prevRev)}` : `${pn} ${fmt(r.prevRev)} · AOV ${r.orders ? rupees(r.aov) : '—'} · running ${fmt(r.cumRev)}`} />
      ))}
      {list.length === 0 && <div style={{ ...muted, padding: '8px 0' }}>No orders yet today.</div>}
      {list.length > 8 && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? 'Show latest 8' : `Show all ${list.length} hours`}</ShowAllButton>}
      <div style={{ ...muted, marginTop: 8, display: 'flex', justifyContent: 'space-between' }}><span>Total{data.isToday ? ` till ${istClock(data.cutoff)}` : ''}</span><b style={{ color: M.ink }}>{fmt(t.total.rev)} · {fmtN(t.total.orders)} orders</b></div>
    </Card>
  )
}

// ── Top movers: products / hours / sources, growing and falling by ₹ change ─────────────────────────────────────────
function Movers({ data, rows }) {
  const [kind, setKind] = useState('products')
  const m = useMemo(() => topMovers(moverItems(data, rows, kind)), [data, rows, kind])
  const pn = data.isToday ? 'yesterday at this time' : shortDate(data.prevDate)
  const list = (items, up) => items.length
    ? items.map((x, i) => <CompactRankRow key={x.key} name={x.name} value={sgnMoney(x.change)} valueColor={up ? M.up : M.down} pct={x.isNew ? 'new' : x.pct == null ? '' : `${x.pct >= 0 ? '+' : '−'}${Math.abs(x.pct).toFixed(0)}%`} barPct={x.bar * 100} barColor={up ? undefined : M.down} sub={x.sub || undefined} last={i === items.length - 1} />)
    : <div style={{ ...muted, padding: '6px 0' }}>Nothing {up ? 'grew' : 'fell'}.</div>
  return (
    <Card title="Top movers" right={<SegmentToggle label="Movers by" value={kind} onChange={setKind} options={MOVER_KINDS.map(([id, label]) => ({ id, label }))} />} sub={`Biggest ₹ change vs ${pn}`}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: M.up, margin: '2px 0' }}>Growing</div>
      {list(m.growing, true)}
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: M.down, margin: '12px 0 2px' }}>Falling</div>
      {list(m.falling, false)}
    </Card>
  )
}

// ── Mix bars (yesterday / today) used by Traffic and Payment ────────────────────────────────────────────────────────
function MixPair({ data, prev, cur }) {
  const parts = list => list.map((p, i) => ({ key: p.name, label: p.name, value: p.share, color: SHADES[Math.min(i, SHADES.length - 1)] }))
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: '6px 10px', alignItems: 'start', margin: '2px 0 8px' }}>
      {prev && <><span style={muted}>{data.isToday ? 'Yesterday' : shortDate(data.prevDate)}</span><MixBar parts={parts(prev)} height={10} label="Earlier mix" style={{ marginTop: 3 }} /></>}
      <span style={muted}>{data.isToday ? 'Today' : shortDate(data.date)}</span><MixBar parts={parts(cur)} height={10} label="Current mix" style={{ marginTop: 3 }} />
      <MixLegend parts={parts(cur)} fmt={v => `${v.toFixed(0)}%`} style={{ gridColumn: '1 / -1', marginTop: 2 }} />
    </div>
  )
}

function Traffic({ data }) {
  const [all, setAll] = useState(false)
  const v = useMemo(() => trafficView(data), [data])
  const shown = all ? v.table : v.table.slice(0, 6)
  return (
    <Card title="Traffic mix" sub="Share of revenue by source">
      <MixPair data={data} prev={v.barPrev} cur={v.barCur} />
      <div style={{ ...muted, margin: '0 0 6px', lineHeight: 1.4 }}>{v.sentence}{v.moverSentence ? ` ${v.moverSentence}` : ''}</div>
      {shown.map((x, i) => (
        <CompactRankRow key={x.key} name={x.name} value={fmt(x.rev)} pct={`${x.share.toFixed(1)}%`} delta={x.isNew ? null : x.growth} barPct={x.share / v.maxShare * 100} last={i === shown.length - 1}
          sub={<>{fmtN(x.orders)} orders · AOV <span style={{ color: x.low ? M.down : undefined, fontWeight: x.low ? 700 : undefined }}>{rupees(x.aov)}</span> · {x.change >= 0 ? '+' : '−'}{fmt(Math.abs(x.change))} · {ptText(x.shareChange)}</>} />
      ))}
      {v.table.length > 6 && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? 'Show top 6' : `Show all ${v.table.length} sources`}</ShowAllButton>}
    </Card>
  )
}

function Payment({ data }) {
  const v = useMemo(() => paymentMixView(data), [data])
  return (
    <Card title="Payment mix" sub="Share of revenue; orders, AOV and cancellations per type">
      <KV items={v.tiles.map(t => ({ label: t.label, value: <>{t.value}{t.delta != null && <span style={{ marginLeft: 6 }}><DeltaBadge delta={t.delta} pts lowerIsBetter={t.lower} size={12} /></span>}</> }))} />
      <div style={{ height: 10 }} />
      <MixPair data={data} prev={v.barPrev} cur={v.barCur} />
      <div style={{ ...muted, margin: '0 0 6px', lineHeight: 1.4 }}>{v.sentence}</div>
      {v.table.map((x, i) => (
        <CompactRankRow key={x.key} name={x.name} value={fmt(x.rev)} pct={`${x.share.toFixed(1)}%`} delta={x.isNew ? null : x.growth} barPct={x.share / v.maxShare * 100} last={i === v.table.length - 1}
          sub={`${fmtN(x.orders)} orders · AOV ${x.orders ? rupees(x.aov) : '—'} · ${x.cOrders ? `${fmtN(x.cOrders)} cancelled (${x.cancelRate.toFixed(1)}%)` : 'no cancellations'}`} />
      ))}
    </Card>
  )
}

// ── Top products: variants / families, tap a variant for hourly sales and stock ─────────────────────────────────────
function Products({ data, onOpenProduct }) {
  const [mode, setMode] = useState('variants')
  const [all, setAll] = useState(false)
  const t = useMemo(() => productTable(data, mode), [data, mode])
  const b = useMemo(() => bestView(data), [data])
  const shown = all ? t.rows : t.rows.slice(0, 8)
  const v = mode === 'variants'
  return (
    <Card title={`Top products${data.isToday ? ' today' : ''}`} right={<SegmentToggle label="Group" value={mode} onChange={x => { setMode(x); setAll(false) }} options={[{ id: 'variants', label: 'Variants' }, { id: 'families', label: 'Families' }]} />}
      sub={<>Share of product sales ({fmt(data.productTotals?.value || 0)}) · top 10 = {b.topShare.toFixed(0)}% · <span style={{ color: M.down }}>{b.fell} fell</span> · <span style={{ color: M.up }}>{b.grew} grew</span> <InfoPopover title="Product sales" text={PRODUCT_SALES_TEXT} /></>}>
      {shown.map((p, i) => (
        <CompactRankRow key={p.key} name={v && p.variant ? `${p.name} · ${p.variant}` : p.name} value={fmt(p.value)} pct={`${p.share.toFixed(1)}%`} delta={p.isNew ? null : p.delta} barPct={p.share / t.maxShare * 100} last={i === shown.length - 1}
          onClick={v ? () => onOpenProduct(p) : undefined}
          sub={v ? `${p.sku} · ${fmtN(p.units)} units (was ${fmtN(p.prevUnits || 0)})${p.peak != null ? ` · peak ${hourRange(p.peak)}` : ''}` : `${p.variants} variants · ${fmtN(p.units)} units · avg ${p.price == null ? '—' : rupees(p.price)}`} />
      ))}
      {t.rows.length === 0 && <div style={{ ...muted, padding: '8px 0' }}>No products sold yet.</div>}
      {t.rows.length > 8 && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? 'Show top 8' : `Show all ${t.rows.length} ${v ? 'products' : 'families'}`}</ShowAllButton>}
    </Card>
  )
}

function Skeleton() {
  const s = { background: 'linear-gradient(90deg,#f2f6f4 25%,#e6ece9 50%,#f2f6f4 75%)', backgroundSize: '200% 100%', borderRadius: M.radius.card }
  return <>{[360, 200, 260].map(h => <div key={h} aria-hidden="true" style={{ ...s, height: h }} />)}</>
}

export default function HourlyMobile({ data, rows, loading, error, onOpenProduct }) {
  const bp = useBreakpoint()
  const layout = bp.isPhoneLandscape ? 'landscape' : bp.width >= 768 ? 'tablet' : 'phone'
  return (
    <div className="sales-mobile ov-mobile hr-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }} aria-busy={!data && loading}>
      {error && <InfoStrip icon="⚠" text={data ? `Not refreshed: ${error}. Showing the last loaded numbers.` : `Could not load hourly sales: ${error}`} />}
      {!data && loading && <Skeleton />}
      {data && <>
        <Trend data={data} rows={rows} layout={layout} />
        {data.isToday && <Pace data={data} />}
        {data.isToday && <RestOfToday data={data} rows={rows} />}
        <Hours data={data} rows={rows} />
        <Movers data={data} rows={rows} />
        <Traffic data={data} />
        <Payment data={data} />
        <Products data={data} onOpenProduct={onOpenProduct} />
        <p style={{ ...muted, lineHeight: 1.5, margin: '0 4px' }}>
          <b>Source:</b> Shopify orders from the MyFrido and Mobility stores (POS excluded, cancelled included, as on the D2C tab), synced every 30–40 min{data.isToday && data.cutoff ? `; last sync ${istClock(data.cutoff)} IST` : ''}. Hours are IST.
        </p>
      </>}
    </div>
  )
}
