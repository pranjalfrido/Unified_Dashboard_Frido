// Sales > International, phone / tablet (<1024 px). Same numbers as the desktop page (./desktop/model.js builds both), in the
// D2C phone format: store sub-tabs in the phone header (./intlPlatform.js; a toggle on tablets, which have no phone header),
// the shared trend card and pace card, then ranked cards (numbered rows with a bar, Show all, tap for details).
import { useMemo, useState } from 'react'
import { C, fmtN } from '../../utils.js'
import { rsTotal as fmt, rsUnit } from '../../responsive/phoneMoney.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import CompactRankRow from '../../responsive/CompactRankRow.jsx'
import MobileRankedList from '../../responsive/MobileRankedList.jsx'
import BottomSheet from '../../responsive/BottomSheet.jsx'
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
import { useIntlPlatform, setIntlPlatform } from './intlPlatform.js'
import { heroModel, heroTrend, heroPace, insights, countryPanel, storeMonths, closedNote, storesTable, attentionModel, sourcesModel, dayLabel, placesModel, REGION_WORD, nriModel, NRI_TIP } from './desktop/model.js'

const M = C.m
const muted = { fontSize: 12.5, color: M.muted, lineHeight: 1.45 }
const count = (v, one, many = `${one}s`) => `${fmtN(v)} ${v === 1 ? one : many}`
const TABS = [{ id: '', label: 'Overall' }, { id: 'Shopify', label: 'Shopify' }, { id: 'Amazon', label: 'Amazon' }]
const pctText = v => (v == null || !isFinite(v) ? '—' : `${v.toFixed(1)}%`)
const vsText = v => (v == null ? '—' : `${v >= 0 ? '▲' : '▼'}${Math.abs(v).toFixed(1)}%`)
// Numbered rows with a bar (the D2C Top states look), "Show all N" grows the list in place.
function RankRows({ rows, top = 8, noun, onSelect }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, top)
  const max = Math.max(...rows.map(r => r.raw || 0), 0) || 1
  if (!rows.length) return <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>No data for this period</div>
  return (
    <>
      {shown.map((r, i) => <CompactRankRow key={r.key} name={r.name} value={r.value} pct={r.pct} delta={r.delta} barPct={((r.raw || 0) / max) * 100} barColor={r.barColor}
        last={i === shown.length - 1} onClick={onSelect ? () => onSelect(r) : undefined} />)}
      {rows.length > top && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? `Show top ${top}` : `Show all ${rows.length} ${noun}`}</ShowAllButton>}
    </>
  )
}
const Tiles = ({ items }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
    {items.map(([k, v]) => (
      <div key={k} style={{ background: M.soft, borderRadius: M.radius.tile, padding: '10px 12px', minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.03em', color: M.muted }}>{k}</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: M.ink, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>{v}</div>
      </div>
    ))}
  </div>
)
// Theme: up / down only for good / bad and alerts (an unfulfilled order is an alert); no amber, no per-store colours.
const TONE = { good: M.up, bad: M.down, warn: M.down, nu: M.muted }
const Dot = ({ tone }) => <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: TONE[tone] || M.muted, flex: 'none', marginTop: 6 }} />
const Chg = ({ v, isNew }) => (isNew ? <span style={{ fontSize: 12, fontWeight: 700, color: M.up }}>new</span> : v == null ? <span style={{ color: M.muted }}>—</span> : <DeltaBadge delta={v} size={12} />)

// ── 1. Trend card: the desktop hero's numbers as the shared phone KPI + chart card ──────────────────────────────────────
function Trend({ data, layout }) {
  const h = useMemo(() => heroModel(data), [data])
  const rows = useMemo(() => heroTrend(data, { groupBy: 'daily' }).map(r => ({ ...r, days: 1 })), [data])
  const nDays = Math.max(1, Math.round((Date.parse(data.end) - Date.parse(data.start)) / 86400000) + 1)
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
    { key: 'perDay', label: 'Revenue per day', tileLabel: 'Avg / day', value: fmt(h.ex / nDays), delta: h.delta, sub: `${nDays} days · was ${fmt(h.prevEx / nDays)}`, def: 'Revenue without VAT ÷ days in the period.',
      point: r => r.revenue / (r.days || 1), prevPoint: r => (r.prevRevenue == null ? null : r.prevRevenue / (r.days || 1)), fmtPoint: fmt },
    { key: 'custs', label: 'Customers', value: k.custs.value, delta: k.custs.delta ?? undefined, deltasHidden: k.custs.delta == null, sub: k.custs.was, def: k.custs.tip || 'Distinct buyers in the period.', point: () => null },
    { key: 'cxl', label: 'Cancelled', value: k.cxl.value, sub: `${k.cxl.chip} · ${k.cxl.was}`, deltasHidden: true, def: k.cxl.tip, point: () => null },
    { key: 'ref', label: 'Refunded', value: k.ref.value, sub: `${k.ref.chip} of revenue · ${k.ref.was}`, deltasHidden: true, def: k.ref.tip, point: () => null },
  ]
  return <MasterTrendCard key={`${data.start}|${data.end}|${data.platform}`} metrics={metrics} rawRows={rows} groupTrend={groupSumTrend} start={data.start} end={data.end} layout={layout} />
}

// ── 2. Highlights: the desktop hero's bullets ───────────────────────────────────────────────────────────────────────
function Highlights({ data, today }) {
  const ins = useMemo(() => insights(data, today), [data, today])
  if (!ins.length) return null
  return (
    <Card title="Highlights" sub={`${rangeLabel(data.start, data.end)} vs ${rangeLabel(data.prevStart, data.prevEnd)}`}>
      {ins.map(x => <div key={x.key} style={{ display: 'flex', gap: 8, fontSize: 13, color: M.ink, lineHeight: 1.45, marginTop: 6 }}><Dot tone={x.tone} /><span>{x.text}</span></div>)}
    </Card>
  )
}

// ── 3. Store / country share (the D2C Channel share look; tap a store for its numbers) ──────────────────────────────────
function ShareCard({ data }) {
  const [view, setView] = useState('store')
  const [sel, setSel] = useState(null)
  const st = useMemo(() => storesTable(data), [data])
  const cp = useMemo(() => countryPanel(data), [data])
  const stores = st.rows.filter(r => r.ex > 0 || r.gone).map((r, i) => ({ key: r.store, name: `${i + 1}. ${r.store}`, raw: r.ex, value: fmt(r.ex), pct: pctText(r.share), delta: r.isNew || r.gone ? null : r.delta, item: r }))
  const countries = cp.rows.map((r, i) => ({ key: r.country, name: `${i + 1}. ${r.name}`, raw: r.ex, value: fmt(r.ex), pct: pctText(r.share), delta: r.prevEx ? r.delta : null }))
  const s = sel
  return (
    <Card title={view === 'store' ? 'Store share' : 'Country share'} sub="₹ without VAT · share · ▲/▼ vs previous period"
      right={<SegmentToggle label="Show" value={view} onChange={setView} options={[{ id: 'store', label: 'Store' }, { id: 'country', label: 'Country' }]} />}>
      {view === 'store' ? <RankRows rows={stores} noun="stores" onSelect={r => setSel(r.item)} /> : <RankRows rows={countries} noun="countries" />}
      {view === 'country' && cp.note && <InfoStrip text={cp.note} style={{ marginTop: 8 }} />}
      <BottomSheet open={!!s} onClose={() => setSel(null)} title={s?.store || ''} subtitle={rangeLabel(data.start, data.end)}>
        {s && <Tiles items={[['Revenue', fmt(s.ex)], ['With VAT', fmt(s.inv)], ['Local currency', s.local], ['Share', pctText(s.share)], ['Orders', fmtN(s.orders)], ['AOV', rsUnit(s.aov)],
          ['Units', fmtN(s.units)], ['vs Prev', s.isNew ? 'new' : vsText(s.delta)], ['Cancelled', fmtN(s.cxl)], ['Refunded', fmt(s.refund)]]} />}
      </BottomSheet>
    </Card>
  )
}

// ── 4. By state and city (the desktop card: State / City toggle, a country toggle, tap a state for its cities) ─────────
function Places({ data }) {
  const [view, setView] = useState('state')
  const [country, setCountry] = useState('')
  const [sel, setSel] = useState(null)
  const pm = useMemo(() => placesModel(data, { country }), [data, country])
  const inSel = useMemo(() => (sel ? placesModel(data, { country, region: sel }) : null), [data, country, sel])
  if (!(data.places || []).length || !pm.states.length) return null
  const word = country ? REGION_WORD[country] || 'State' : 'State'
  const row = (r, i, sub) => ({ key: r.key, name: `${i + 1}. ${r.name}${sub ? ` · ${sub}` : ''}`, raw: r.ex, value: fmt(r.ex), pct: pctText(r.share), delta: r.isNew || r.gone ? null : r.delta, item: r })
  const states = pm.states.map((r, i) => row(r, i, country ? '' : r.country))
  const cities = pm.cities.map((r, i) => row(r, i, [r.regionName === r.name ? '' : r.regionName, country ? '' : r.country].filter(Boolean).join(', ')))
  const s = sel ? pm.states.find(x => x.key === sel) : null
  return (
    <Card title={view === 'state' ? `By ${word.toLowerCase()}` : 'By city'} sub="Shipping address · ₹ without VAT · share · ▲/▼ vs previous period"
      right={<SegmentToggle label="Show" value={view} onChange={setView} options={[{ id: 'state', label: word === 'State' ? 'State' : word }, { id: 'city', label: 'City' }]} />}>
      {pm.countries.length > 1 && (
        <div style={{ marginBottom: 8 }}>
          <SegmentToggle label="Country" value={country} onChange={c => { setCountry(c); setSel(null) }} options={[{ id: '', label: 'All' }, ...pm.countries.map(c => ({ id: c, label: c }))]} />
        </div>
      )}
      {pm.insight && <div style={{ ...muted, marginBottom: 6 }}>{pm.insight}</div>}
      {view === 'state'
        ? <RankRows key={`s${country}`} rows={states} noun="states" onSelect={r => setSel(r.key)} />
        : <RankRows key={`c${country}`} rows={cities} noun="cities" />}
      {pm.notes.length > 0 && <InfoStrip text={pm.notes.join(' · ')} detail="Cities are cleaned up: spelling, case and Arabic names are merged (Abu-Dhabi, abudhabi and أبوظبي are Abu Dhabi). Shopify UAE buyers often type a neighbourhood (Deira, Al Nahda), which is kept." style={{ marginTop: 8 }} />}
      <BottomSheet open={!!s} onClose={() => setSel(null)} title={s?.name || ''} subtitle={`${rangeLabel(data.start, data.end)} · cities`}>
        {s && <>
          <Tiles items={[['Revenue', fmt(s.ex)], ['Share', pctText(s.share)], ['Orders', fmtN(s.orders)], ['vs Prev', s.isNew ? 'new' : vsText(s.delta)]]} />
          <div style={{ marginTop: 12 }}><RankRows rows={(inSel?.cities || []).map((r, i) => row(r, i, ''))} noun="cities" /></div>
        </>}
      </BottomSheet>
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
          <div style={{ fontSize: M.type.listValue, fontWeight: 700, color: M.ink }}>{r.store}</div>
          <div style={{ fontSize: 12, color: M.muted }}>{r.quiet ? `no sales since ${r.lastSale || 'the start'}` : r.liveLabel ? `live since ${r.liveLabel}` : r.isBest && !tot ? 'best month of the 12' : `best ${r.best ? `${r.best.label} · ${val(r.best.v)}` : '—'}`}</div>
        </div>
        <MiniBars values={r.series.map(x => x.v)} labels={r.series.map(x => `${x.label} ${val(x.v)}`)} width={96} height={28} label={`${r.store}, last 12 months`} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: sm.partial ? 'repeat(4,minmax(0,1fr))' : 'repeat(3,minmax(0,1fr))', gap: 6, marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>
        <div><div style={{ fontSize: 12, color: M.muted }}>{sm.endLabel}{sm.partial ? ' so far' : ''}</div><div style={{ fontSize: M.type.listValue, fontWeight: 700, color: M.ink }}>{val(r.soFar)}</div></div>
        {sm.partial && <div><div style={{ fontSize: 12, color: M.muted }}>At pace</div><div style={{ fontSize: M.type.listValue, fontWeight: 700, color: M.ink }}>{r.pace > 0 ? val(r.pace) : '—'}</div></div>}
        <div><div style={{ fontSize: 12, color: M.muted }}>vs {sm.prevLabel}</div><div style={{ fontSize: 13 }}><Chg v={r.vsLast} isNew={r.newVsLast} /></div></div>
        <div><div style={{ fontSize: 12, color: M.muted }}>vs {sm.lyLabel}</div><div style={{ fontSize: 13 }}><Chg v={r.vsLy} isNew={r.newVsLy} /></div></div>
      </div>
    </div>
  )
  return (
    <Card title="Stores, month by month" sub={`Last 12 months to ${sm.endLabel}${sm.partial ? ` · pace = so far ÷ ${sm.k} days × ${sm.dim}` : ''}`}
      right={<SegmentToggle label="Measure" value={metric} onChange={setMetric} options={[{ id: 'ex', label: '₹' }, { id: 'orders', label: 'Orders' }]} />}>
      {sm.rows.map((r, i) => block(r, i === sm.rows.length - 1 && sm.rows.length < 2))}
      {(sm.rows.length > 1 || sm.closed.length > 0) && block(sm.total, true, true)}
      {sm.closed.length > 0 && <div style={{ fontSize: 12, color: M.muted, marginTop: 4 }}>{closedNote(sm.closed)}</div>}
    </Card>
  )
}

// ── 5. Products (the D2C Categories card: Product / Category, sort chips, Show all, tap for details) ──────────────────
const PROD_SORTS = [
  { key: 'ex', label: 'Revenue', value: r => r.ex, format: r => fmt(r.ex) },
  { key: 'vsPrev', label: 'vs Prev', value: r => r.delta, format: r => (r.isNew ? 'new' : vsText(r.delta)) },
  { key: 'units', label: 'Units', value: r => r.units, format: r => fmtN(r.units) },
  { key: 'orders', label: 'Orders', value: r => r.orders, format: r => fmtN(r.orders) },
]
function categoryRows(rows) {
  const by = new Map()
  for (const p of rows) {
    const k = p.category || 'Uncategorised'
    const c = by.get(k) || { cat: k, n: 0, ex: 0, prevEx: 0, units: 0, orders: 0 }
    c.n++; c.ex += p.ex; c.prevEx += p.prevEx || 0; c.units += p.units; c.orders += p.orders
    by.set(k, c)
  }
  const total = rows.reduce((a, p) => a + p.ex, 0)
  return [...by.values()].map(c => ({ ...c, share: total ? c.ex / total * 100 : 0, delta: c.prevEx ? (c.ex / c.prevEx - 1) * 100 : null, isNew: !c.prevEx }))
}
function Products({ data }) {
  const [view, setView] = useState('product')
  const rows = useMemo(() => productRows(data), [data])
  const cats = useMemo(() => categoryRows(rows), [rows])
  const period = rangeLabel(data.start, data.end)
  return (
    <Card title={view === 'product' ? 'Products' : 'Categories'} right={<SegmentToggle label="Show" value={view} onChange={setView} options={[{ id: 'product', label: 'Product' }, { id: 'category', label: 'Category' }]} />}>
      {view === 'product' ? (
        <MobileRankedList title={null} noun="products" items={rows} itemKey={r => r.key} name={r => r.name} sub={r => `${r.stores}${r.sku ? ` · ${r.sku}` : ''}`}
          groupOf={r => r.category || 'Uncategorised'} searchText={r => `${r.name} ${r.sku || ''} ${r.category || ''}`} sorts={PROD_SORTS} sheetSubtitle={period} topN={8}
          secondary={(r, k) => (k === 'ex' ? `${pctText(r.share)}${r.isNew ? ' · new' : ''}` : `Revenue ${fmt(r.ex)}`)}
          details={PROD_SORTS.map(x => ({ label: x.label, value: x.format })).concat([{ label: 'Share', value: r => pctText(r.share) }, { label: 'Category', value: r => r.category || '—' }, { label: 'Stores', value: r => r.stores }])} />
      ) : (
        <MobileRankedList title={null} noun="categories" items={cats} itemKey={r => r.cat} name={r => r.cat} sub={r => `${r.n} product${r.n === 1 ? '' : 's'}`}
          searchText={r => r.cat} sorts={PROD_SORTS} sheetSubtitle={period} topN={8} compact
          secondary={(r, k) => (k === 'ex' ? pctText(r.share) : `Revenue ${fmt(r.ex)}`)}
          details={PROD_SORTS.map(x => ({ label: x.label, value: x.format })).concat([{ label: 'Products', value: r => fmtN(r.n) }])} />
      )}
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
    <Card title="Fulfilment" sub="Shopify orders not shipped yet · % of the store's orders">
      {a.allFulfilled && <InfoStrip text="All Shopify orders in this period are fulfilled." />}
      {unf.map((r, i) => (
        <CompactRankRow key={r.key} name={r.store} value={count(r.orders, 'order')} pct={`${r.share.toFixed(0)}%`} valueColor={r.tone === 'nu' ? undefined : M.down} noBar
          sub={`not fulfilled · oldest ${dayLabel(r.oldest)}, ${count(r.age, 'day')} ago`} last={i === unf.length - 1 && !other.length} />
      ))}
      {other.map((r, i) => <CompactRankRow key={r.key} name={r.title} lines={2} value="" pct="" sub={r.sub} noBar last={i === other.length - 1} />)}
      {list.length > 0 && <>
        {open && <div style={{ marginTop: 10 }}>{list.map((o, i) => (
          <CompactRankRow key={`${o.store}-${o.order}`} name={`${o.order} · ${o.store}`} value={fmt(o.ex)} sub={`${dayLabel(o.d)} · ${count(o.units, 'unit')} · ${count(Math.max(0, Math.round((Date.parse(today) - Date.parse(o.d)) / 86400000)), 'day')} old`} noBar last={i === list.length - 1} />
        ))}</div>}
        <ShowAllButton onClick={() => setOpen(v => !v)}>{open ? 'Hide the orders' : `Show the ${count(list.length, 'open order')}`}</ShowAllButton>
      </>}
    </Card>
  )
}

// ── 7. India link (NRI check): the desktop card, store rows as ranked rows ──────────────────────────────────────────
function IndiaLink({ data }) {
  const n = useMemo(() => nriModel(data), [data])
  if (data.platform === 'Amazon' || !n.has) return null
  const pts = n.ptsChange
  return (
    <Card title="India link · NRI check" sub="Shopify orders with at least one link to India">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 24, fontWeight: 700, color: M.ink, fontVariantNumeric: 'tabular-nums' }}>{pctText(n.share)}</span>
        <span style={muted}>{count(n.flagged, 'order')} of {fmtN(n.orders)}{n.flaggedEx > 0 ? ` · ${fmt(n.flaggedEx)}` : ''}{pts != null ? ` · ${pts > 0 ? '+' : pts < 0 ? '−' : '±'}${Math.abs(pts).toFixed(1)} pts vs before` : ''}</span>
      </div>
      {n.stores.length > 1 && <div style={{ marginTop: 6 }}>{n.stores.map((r, i) => (
        <CompactRankRow key={r.store} name={r.store} value={`${fmtN(r.flagged)} of ${fmtN(r.orders)}`} pct={pctText(r.share)} barPct={Math.min(100, r.share * 4)} last={i === n.stores.length - 1} />
      ))}</div>}
      {n.signals.length > 0 && <div style={{ ...muted, marginTop: 8 }}>{n.signals.map(x => `${x.label} ${fmtN(x.n)}`).join(' · ')}</div>}
      <InfoStrip text="A floor, not a full count · Amazon can’t be checked" detail={NRI_TIP} style={{ marginTop: 8 }} />
    </Card>
  )
}

// ── 8. Traffic sources (the D2C Return reasons look) ────────────────────────────────────────────────────────────────
function Sources({ data }) {
  const s = useMemo(() => sourcesModel(data), [data])
  if (data.platform === 'Amazon') return null
  const orders = s.rows.reduce((a, r) => a + r.orders, 0)
  const rows = s.rows.map(r => ({ key: r.src, name: r.src, raw: r.ex, value: fmt(r.ex), pct: pctText(r.share) }))
  return (
    <Card title="Where Shopify orders come from" sub={`${s.rows.length} sources · ${count(orders, 'order')} · ₹ without VAT`}>
      <RankRows rows={rows} top={6} noun="sources" />
      {data.rates.length > 0 && <div style={{ ...muted, marginTop: 10 }}>Rates used: {data.rates.map(r => `${monLabel(r.mon)} USD ₹${r.usd.toFixed(2)} · AED ₹${r.aed.toFixed(2)} · GBP ₹${r.gbp.toFixed(2)}`).join(' | ')}</div>}
    </Card>
  )
}

export default function IntlMobile({ start, end }) {
  const pf = useIntlPlatform()
  const { data, loading, error, reload } = useIntlSales(start, end, pf)
  const bp = useBreakpoint()
  const phoneHeader = bp.width <= 768 || bp.isPhoneLandscape // the phone header carries the store tabs (App.jsx Topnav)
  const layout = bp.isPhoneLandscape ? 'landscape' : bp.width >= 768 ? 'tablet' : 'phone'
  const today = todayIST()
  const pace = useMemo(() => (data ? heroPace(data, today) : null), [data, today])
  const sk = { background: 'linear-gradient(90deg,#f2f6f4 25%,#e6ece9 50%,#f2f6f4 75%)', backgroundSize: '200% 100%', borderRadius: M.radius.card }
  return (
    <div className="sales-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }}>
      {!phoneHeader && (
        // Tablets have no phone header: the same green sub-tab strip (MobilePageHeader's .mph-r3 / .mph-tab), as a rounded band.
        <div className="mph" style={{ borderRadius: M.radius.tile, overflow: 'hidden' }}>
          <div className="mph-bar" style={{ paddingTop: 0 }}>
            <div role="tablist" aria-label="Store" className="mph-r3 mph-even" style={{ background: 'none', boxShadow: 'none' }}>
              {TABS.map(t => <button key={t.label} type="button" role="tab" className="mph-tab" aria-selected={t.id === pf} onClick={() => setIntlPlatform(t.id)} style={{ height: 40 }}>{t.label}</button>)}
            </div>
          </div>
        </div>
      )}
      {error && !data && <Card title="International sales could not load"><div style={muted}>{error}</div><ShowAllButton onClick={reload}>Retry</ShowAllButton></Card>}
      {!data && !error && [320, 200, 240].map(h => <div key={h} aria-hidden="true" style={{ ...sk, height: h }} />)}
      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
          <Trend data={data} layout={layout} />
          {pace && <PaceCardMobile pace={pace} note="Revenue without VAT, in ₹." />}
          <Highlights data={data} today={today} />
          <ShareCard data={data} />
          <Places data={data} />
          <Products data={data} />
          <StoreMonths data={data} />
          <Fulfilment data={data} today={today} />
          <IndiaLink data={data} />
          <Sources data={data} />
          <InfoStrip text="Amounts in ₹ at each month's average rate · US has no VAT" detail={RULES_TEXT} />
        </div>
      )}
    </div>
  )
}
