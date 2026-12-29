// Sales > International, phone / tablet (<1024 px). Same numbers as the desktop page (./desktop/model.js builds both), laid
// out like the other channels' phone views: store tabs, the shared trend card (tap a tile to chart it, previous period dashed),
// the month pace card, then highlights, stores month by month, stores this period, products, fulfilment and traffic sources.
import { useMemo, useState } from 'react'
import { C, fmtN } from '../../utils.js'
import { rsTotal as fmt, rsUnit } from '../../responsive/phoneMoney.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import CompactRankRow from '../../responsive/CompactRankRow.jsx'
import MixBar from '../../responsive/MixBar.jsx'
import MiniBars from '../../responsive/MiniBars.jsx'
import DeltaBadge from '../../responsive/DeltaBadge.jsx'
import InfoStrip from '../../responsive/InfoStrip.jsx'
import SegmentToggle from '../../responsive/SegmentToggle.jsx'
import MasterTrendCard from '../../responsive/MasterTrendCard.jsx'
import { groupSumTrend } from '../../responsive/trend.js'
import { useBreakpoint } from '../../responsive/useBreakpoint.js'
import PaceCardMobile from '../PaceCardMobile.jsx'
import { todayIST } from '../../overview/desktop/salesTrendData.js'
import { useIntlSales, productRows, rangeLabel, monLabel, RULES_TEXT } from './intlModel.js'
import { heroModel, heroTrend, heroPace, insights, countryPanel, storeMonths, storesTable, attentionModel, sourcesModel, dayLabel } from './desktop/model.js'

const M = C.m
const muted = { fontSize: 12.5, color: M.muted, lineHeight: 1.45 }
const count = (v, one, many = `${one}s`) => `${fmtN(v)} ${v === 1 ? one : many}`
const TABS = [{ id: '', label: 'Overall' }, { id: 'Shopify', label: 'Shopify' }, { id: 'Amazon', label: 'Amazon' }]
const TONE = { good: M.up, bad: M.down, warn: M.amber, nu: M.muted }
const Dot = ({ tone }) => <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: TONE[tone] || M.muted, flex: 'none', marginTop: 6 }} />
const Chg = ({ v, isNew }) => (isNew ? <span style={{ fontSize: 11.5, fontWeight: 700, color: M.up }}>new</span> : v == null ? <span style={{ color: M.muted }}>—</span> : <DeltaBadge delta={v} size={11.5} />)

// ── 1. Trend card: the desktop hero's numbers as the shared phone KPI + chart card ──────────────────────────────────────
function Trend({ data, layout }) {
  const h = useMemo(() => heroModel(data), [data])
  const rows = useMemo(() => heroTrend(data, { groupBy: 'daily' }), [data])
  const c = data.totals.cur, p = data.totals.prev
  const k = Object.fromEntries(h.kpis.map(x => [x.key, x]))
  const metrics = [
    { key: 'ex', label: 'Revenue without VAT', tileLabel: 'Revenue', value: fmt(h.ex), delta: h.delta, sub: `${fmt(h.inv)} with VAT · was ${fmt(h.prevEx)}`,
      def: "What customers paid, without VAT (UAE 5%, UK 20%, US none), in ₹ at each month's average rate. Cancelled and ₹0 draft orders are left out.",
      point: r => r.revenue, prevPoint: r => r.prevRevenue, fmtPoint: fmt },
    { key: 'orders', label: 'Orders', value: fmtN(c.orders), delta: k.orders.delta, sub: `was ${fmtN(p.orders)}`, def: 'Orders in the period, cancelled ones left out.',
      point: r => r.orders, prevPoint: r => r.prevOrders, fmtPoint: fmtN },
    { key: 'aov', label: 'Average order', tileLabel: 'AOV', value: rsUnit(c.aov), delta: k.aov.delta, sub: `was ${rsUnit(p.aov)}`, def: 'Revenue without VAT ÷ orders, in ₹.',
      point: r => (r.orders ? r.revenue / r.orders : null), prevPoint: r => (r.prevOrders ? r.prevRevenue / r.prevOrders : null), fmtPoint: rsUnit },
    { key: 'units', label: 'Units', value: fmtN(c.units), delta: k.units.delta, sub: `was ${fmtN(p.units)}`, def: 'Units in orders that were not cancelled.',
      point: r => r.units, prevPoint: r => r.prevUnits, fmtPoint: fmtN },
    { key: 'custs', label: 'Customers', value: k.custs.value, delta: k.custs.delta ?? undefined, deltasHidden: k.custs.delta == null, sub: k.custs.was, def: k.custs.tip || 'Distinct buyers in the period.', point: () => null },
    { key: 'cxl', label: 'Cancelled', value: k.cxl.value, sub: `${k.cxl.chip} · ${k.cxl.was}`, deltasHidden: true, def: k.cxl.tip, point: () => null },
    { key: 'ref', label: 'Refunded', value: k.ref.value, sub: `${k.ref.chip} of revenue · ${k.ref.was}`, deltasHidden: true, def: k.ref.tip, point: () => null },
  ]
  return <MasterTrendCard key={`${data.start}|${data.end}|${data.platform}`} metrics={metrics} rawRows={rows} groupTrend={groupSumTrend} start={data.start} end={data.end} layout={layout} fillLast />
}

// ── 2. Highlights: the desktop hero's bullets and the country split ─────────────────────────────────────────────────────
function Highlights({ data, today }) {
  const ins = useMemo(() => insights(data, today), [data, today])
  const cp = useMemo(() => countryPanel(data), [data])
  if (!ins.length && !cp.rows.length) return null
  return (
    <Card title="Highlights" sub={`${rangeLabel(data.start, data.end)} vs ${rangeLabel(data.prevStart, data.prevEnd)}`}>
      {ins.map(x => <div key={x.key} style={{ display: 'flex', gap: 8, fontSize: 13, color: M.ink, lineHeight: 1.45, marginTop: 6 }}><Dot tone={x.tone} /><span>{x.text}</span></div>)}
      {cp.rows.length > 0 && <>
        <MixBar parts={cp.rows.map(r => ({ key: r.country, label: r.name, value: r.share, color: r.colour }))} height={10} fmt={v => `${v.toFixed(0)}%`} label="Revenue by country" style={{ marginTop: 14, marginBottom: 4 }} />
        {cp.rows.map((r, i) => (
          <CompactRankRow key={r.country} name={<><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: r.colour, marginRight: 6 }} />{r.name}</>}
            value={fmt(r.ex)} pct={`${r.share.toFixed(0)}%`} delta={r.prevEx ? r.delta : null} sub={r.prevEx ? `was ${fmt(r.prevEx)}` : 'new this period'} noBar last={i === cp.rows.length - 1} />
        ))}
        {cp.note && <div style={{ ...muted, color: M.amber, marginTop: 6 }}>{cp.note}</div>}
      </>}
    </Card>
  )
}

// ── 3. Stores, month by month (the desktop card, one block per store) ───────────────────────────────────────────────────
function StoreMonths({ data }) {
  const [metric, setMetric] = useState('ex')
  const sm = useMemo(() => storeMonths(data, { metric }), [data, metric])
  const val = v => (metric === 'orders' ? fmtN(v) : fmt(v))
  if (!sm.rows.length) return null
  const block = (r, last, tot = false) => (
    <div key={r.store} style={{ padding: '12px 0', borderBottom: last ? 'none' : `1px solid ${M.line}`, opacity: r.quiet ? 0.6 : 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: M.ink, display: 'flex', alignItems: 'center', gap: 6 }}>{!tot && <i style={{ width: 8, height: 8, borderRadius: 2, background: r.colour, flex: 'none' }} />}{r.store}</div>
          <div style={{ fontSize: 12, color: r.liveLabel && !r.quiet ? M.green : M.muted, fontWeight: r.liveLabel && !r.quiet ? 600 : 400 }}>{r.quiet ? `no sales since ${r.lastSale || 'the start'}` : r.liveLabel ? `live since ${r.liveLabel}` : r.isBest && !tot ? 'best month of the 12' : `best ${r.best ? `${r.best.label} · ${val(r.best.v)}` : '—'}`}</div>
        </div>
        <MiniBars values={r.series.map(x => x.v)} labels={r.series.map(x => `${x.label} ${val(x.v)}`)} width={96} height={28} label={`${r.store}, last 12 months`} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: sm.partial ? 'repeat(4,minmax(0,1fr))' : 'repeat(3,minmax(0,1fr))', gap: 6, marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>
        <div><div style={{ fontSize: 11, color: M.muted }}>{sm.endLabel}{sm.partial ? ' so far' : ''}</div><div style={{ fontSize: 13.5, fontWeight: 700, color: M.ink }}>{val(r.soFar)}</div></div>
        {sm.partial && <div><div style={{ fontSize: 11, color: M.muted }}>At pace</div><div style={{ fontSize: 13.5, fontWeight: 700, color: M.ink }}>{r.pace > 0 ? val(r.pace) : '—'}</div></div>}
        <div><div style={{ fontSize: 11, color: M.muted }}>vs {sm.prevLabel}</div><div style={{ fontSize: 13 }}><Chg v={r.vsLast} isNew={r.newVsLast} /></div></div>
        <div><div style={{ fontSize: 11, color: M.muted }}>vs {sm.lyLabel}</div><div style={{ fontSize: 13 }}><Chg v={r.vsLy} isNew={r.newVsLy} /></div></div>
      </div>
    </div>
  )
  return (
    <Card title="Stores, month by month" sub={`Last 12 months to ${sm.endLabel}${sm.partial ? ` · pace = so far ÷ ${sm.k} days × ${sm.dim}` : ''}`}
      right={<SegmentToggle label="Measure" value={metric} onChange={setMetric} options={[{ id: 'ex', label: '₹' }, { id: 'orders', label: 'Orders' }]} />}>
      {sm.rows.map((r, i) => block(r, i === sm.rows.length - 1 && sm.rows.length < 2))}
      {sm.rows.length > 1 && block(sm.total, true, true)}
    </Card>
  )
}

// ── 4. Stores this period ───────────────────────────────────────────────────────────────────────────────────────────────
function Stores({ data }) {
  const st = useMemo(() => storesTable(data), [data])
  if (!st.rows.length) return null
  return (
    <Card title="Stores this period" sub="Own currency · ₹ without VAT · share · change vs before">
      {st.rows.map((s, i) => (
        <CompactRankRow key={s.store} name={<><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.colour, marginRight: 6 }} />{s.store}</>}
          value={fmt(s.ex)} pct={`${s.share.toFixed(0)}%`} delta={s.isNew || s.gone ? null : s.delta} noBar last={i === st.rows.length - 1}
          sub={s.gone ? `no sales now` : `${s.local} · ${count(s.orders, 'order')} · AOV ${rsUnit(s.aov)}${s.isNew ? ' · new' : ''}${s.cxl ? ` · ${fmtN(s.cxl)} cancelled` : ''}${s.refund > 0 ? ` · ${fmt(s.refund)} refunded` : ''}`} />
      ))}
    </Card>
  )
}

// ── 5. Top products ─────────────────────────────────────────────────────────────────────────────────────────────────────
function Products({ data }) {
  const rows = useMemo(() => productRows(data), [data])
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 6)
  return (
    <Card title="Top products" sub="₹ without VAT · share · change vs before">
      {rows.length === 0 && <div style={{ ...muted, padding: '8px 0' }}>No products sold in this period.</div>}
      {shown.map((p, i) => (
        <CompactRankRow key={p.key} name={p.name} lines={2} value={fmt(p.ex)} pct={`${p.share.toFixed(0)}%`} delta={p.isNew ? null : p.delta} noBar last={i === shown.length - 1}
          sub={`${count(p.units, 'unit')} · ${p.stores}${p.isNew ? ' · new' : ''}`} />
      ))}
      {rows.length > 6 && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? 'Show top 6' : `Show all ${rows.length} products`}</ShowAllButton>}
    </Card>
  )
}

// ── 6. Fulfilment (the desktop "Needs attention" rows) ──────────────────────────────────────────────────────────────────
function Fulfilment({ data, today }) {
  const a = useMemo(() => attentionModel(data, today), [data, today])
  const [open, setOpen] = useState(false)
  if (data.platform === 'Amazon') return null
  const unf = a.rows.filter(r => r.kind === 'unf'), other = a.rows.filter(r => r.kind !== 'unf')
  const list = a.list.slice().sort((x, y) => (x.d < y.d ? -1 : 1))
  return (
    <Card title="Fulfilment" sub="Shopify orders in this period not shipped yet">
      {a.allFulfilled && <div style={{ display: 'flex', gap: 8, fontSize: 13, color: M.ink, marginTop: 4 }}><Dot tone="good" /><span>All orders in this period are fulfilled.</span></div>}
      {unf.map(r => (
        <div key={r.key} style={{ display: 'flex', gap: 8, fontSize: 13, color: M.ink, lineHeight: 1.45, marginTop: 6 }}><Dot tone={r.tone} />
          <span><b>{r.store}: {count(r.orders, 'order')}</b> not fulfilled ({r.share.toFixed(0)}% of its orders) · oldest {dayLabel(r.oldest)}, {count(r.age, 'day')} ago</span></div>
      ))}
      {other.map(r => (
        <div key={r.key} style={{ display: 'flex', gap: 8, fontSize: 13, color: M.ink, lineHeight: 1.45, marginTop: 8 }}><Dot tone={r.tone} />
          <span><b>{r.title}</b><span style={{ display: 'block', ...muted }}>{r.sub}</span></span></div>
      ))}
      {list.length > 0 && <>
        {open && <div style={{ marginTop: 10 }}>{list.map((o, i) => (
          <CompactRankRow key={`${o.store}-${o.order}`} name={`${o.order} · ${o.store}`} value={fmt(o.ex)} sub={`${dayLabel(o.d)} · ${count(o.units, 'unit')} · ${count(Math.max(0, Math.round((Date.parse(today) - Date.parse(o.d)) / 86400000)), 'day')} old`} noBar last={i === list.length - 1} />
        ))}</div>}
        <ShowAllButton onClick={() => setOpen(v => !v)}>{open ? 'Hide the orders' : `Show the ${count(list.length, 'open order')}`}</ShowAllButton>
      </>}
    </Card>
  )
}

// ── 7. Traffic sources + rates ──────────────────────────────────────────────────────────────────────────────────────────
function Sources({ data }) {
  const s = useMemo(() => sourcesModel(data), [data])
  if (data.platform === 'Amazon') return null
  const rows = s.rows.slice(0, 5)
  return (
    <Card title="Where Shopify orders come from" sub="UTM source or referring site · ₹ without VAT · share">
      {s.insight && <div style={{ ...muted, color: M.ink, marginBottom: 4 }}>{s.insight}</div>}
      {rows.map((r, i) => <CompactRankRow key={r.src} name={r.src} value={fmt(r.ex)} pct={`${r.share.toFixed(0)}%`} noBar sub={count(r.orders, 'order')} last={i === rows.length - 1} />)}
      {rows.length === 0 && <div style={muted}>No Shopify orders in this period.</div>}
      {data.rates.length > 0 && <div style={{ ...muted, marginTop: 10 }}>Rates used: {data.rates.map(r => `${monLabel(r.mon)} USD ₹${r.usd.toFixed(2)} · AED ₹${r.aed.toFixed(2)} · GBP ₹${r.gbp.toFixed(2)}`).join(' | ')}</div>}
    </Card>
  )
}

export default function IntlMobile({ start, end }) {
  const [pf, setPf] = useState('')
  const { data, loading, error, reload } = useIntlSales(start, end, pf)
  const bp = useBreakpoint()
  const layout = bp.isPhoneLandscape ? 'landscape' : bp.width >= 768 ? 'tablet' : 'phone'
  const today = todayIST()
  const pace = useMemo(() => (data ? heroPace(data, today) : null), [data, today])
  const sk = { background: 'linear-gradient(90deg,#f2f6f4 25%,#e6ece9 50%,#f2f6f4 75%)', backgroundSize: '200% 100%', borderRadius: M.radius.card }
  return (
    <div className="sales-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <SegmentToggle label="Store" options={TABS} value={pf} onChange={setPf} full style={{ flex: '1 1 auto' }} />
      </div>
      <div style={{ ...muted, fontSize: 12, marginTop: -4 }}>Amounts in ₹ at each month&apos;s average rate · US has no VAT</div>
      {error && !data && <Card title="International sales could not load"><div style={muted}>{error}</div><ShowAllButton onClick={reload}>Retry</ShowAllButton></Card>}
      {!data && !error && [320, 200, 240].map(h => <div key={h} aria-hidden="true" style={{ ...sk, height: h }} />)}
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
          <Trend data={data} layout={layout} />
          {pace && <PaceCardMobile pace={pace} note="Revenue without VAT, in ₹." />}
          <Highlights data={data} today={today} />
          <StoreMonths data={data} />
          <Stores data={data} />
          <Products data={data} />
          <Fulfilment data={data} today={today} />
          <Sources data={data} />
          <InfoStrip text="How these numbers are worked out" detail={RULES_TEXT} />
        </div>
      )}
    </div>
  )
}
