// Sales > International, phone / tablet (<1024 px): the same numbers as IntlDesktop in the mobile card style.
import { useMemo, useState } from 'react'
import { C, fmtN } from '../../utils.js'
import { fmt } from '../../overview/desktop/money.js'
import { Card, ShowAllButton, KV } from '../../responsive/CardKit.jsx'
import CompactRankRow from '../../responsive/CompactRankRow.jsx'
import MixBar from '../../responsive/MixBar.jsx'
import DeltaBadge from '../../responsive/DeltaBadge.jsx'
import InfoStrip from '../../responsive/InfoStrip.jsx'
import { SERIES } from '../../shell/seriesPalette.js'
import { useIntlSales, headline, countrySplit, storeRows, monthlySeries, productRows, summaryLines, localMoney, rangeLabel, monLabel, storeColour, shareOf, RULES_TEXT } from './intlModel.js'

const M = C.m
const muted = { fontSize: 12.5, color: M.muted, lineHeight: 1.45 }
const count = (v, one, many = `${one}s`) => `${fmtN(v)} ${v === 1 ? one : many}`

function Hero({ data }) {
  const h = headline(data)
  const cs = countrySplit(data)
  const lines = summaryLines(data)
  return (
    <Card title="International sales" sub={`Revenue without VAT, in ₹ · vs ${rangeLabel(data.prevStart, data.prevEnd)}`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '6px 0 2px' }}>
        <span style={{ fontSize: M.type.hero, fontWeight: 700, color: M.ink, fontVariantNumeric: 'tabular-nums' }}>{fmt(h.ex)}</span>
        <DeltaBadge delta={h.delta.ex} />
      </div>
      <div style={muted}>{fmt(h.inv)} with VAT · {fmtN(h.orders)} orders · {fmt(h.prev.ex)} before</div>
      {lines.map(l => <div key={l} style={{ ...muted, color: M.ink, marginTop: 6 }}>{l}</div>)}
      {cs.length > 0 && <MixBar parts={cs.map((c, i) => ({ key: c.country, label: c.name, value: c.share, color: SERIES[[0, 2, 3, 4][i] ?? 4] }))} height={10} legend fmt={v => `${v.toFixed(0)}%`} label="Revenue by country" style={{ marginTop: 12 }} />}
      <div style={{ height: 12 }} />
      <KV items={[
        { label: 'Orders', value: <>{fmtN(h.orders)} <DeltaBadge delta={h.delta.orders} size={11} /></> },
        { label: 'Avg order', value: <>{fmt(h.aov)} <DeltaBadge delta={h.delta.aov} size={11} /></> },
        { label: 'Cancelled', value: `${h.cancelPct.toFixed(1)}% · ${fmtN(h.cxlOrders)}` },
        { label: 'Refunded', value: `${fmt(h.refundEx)} · ${h.refundPct.toFixed(1)}%` },
      ]} />
    </Card>
  )
}

function Trend({ data }) {
  const s = useMemo(() => monthlySeries(data), [data])
  const [sel, setSel] = useState(null)
  const r = sel != null ? s.rows[sel] : s.rows.filter(x => x.inRange).slice(-1)[0] || s.rows[s.rows.length - 1]
  return (
    <Card title="Monthly sales" sub={`Last ${s.rows.length} months by store · tap a bar`}>
      <div role="img" aria-label={`Monthly international revenue; peak ${s.peak ? `${s.peak.label} ${fmt(s.peak.total)}` : 'none'}`} style={{ display: 'grid', gridTemplateColumns: `repeat(${s.rows.length}, minmax(0,1fr))`, gap: 3, height: 110, alignItems: 'end', margin: '10px 0 4px', borderBottom: `1px solid ${M.line}` }}>
        {s.rows.map((m, i) => (
          <button key={m.mon} type="button" aria-label={`${m.label} ${fmt(m.total)}`} onClick={() => setSel(i)}
            style={{ height: '100%', display: 'flex', flexDirection: 'column-reverse', padding: 0, border: 0, background: 'transparent', cursor: 'pointer', opacity: m.inRange || sel === i ? 1 : 0.45 }}>
            {s.stores.map(st => (m.by[st] > 0 ? <i key={st} style={{ display: 'block', width: '100%', height: `${(m.by[st] / s.max) * 100}%`, background: storeColour(st) }} /> : null))}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', ...muted, fontSize: 11 }}><span>{s.rows[0]?.label}</span><span>{s.rows[s.rows.length - 1]?.label}</span></div>
      {r && <div style={{ ...muted, color: M.ink, marginTop: 8 }}><b>{r.label}{r.partial ? ' (so far)' : ''}:</b> {fmt(r.total)} · {fmtN(r.orders)} orders{s.stores.filter(st => r.by[st] > 0).map(st => ` · ${st} ${fmt(r.by[st])}`).join('')}</div>}
    </Card>
  )
}

function Stores({ data }) {
  const rows = storeRows(data)
  if (!rows.length) return null
  return (
    <Card title="Stores" sub="Own currency, ₹ without VAT, share">
      {rows.map((s, i) => (
        <CompactRankRow key={s.store} name={<><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.colour, marginRight: 6 }} />{s.store}</>}
          value={fmt(s.cur.ex)} pct={`${s.share.toFixed(0)}%`} delta={s.isNew || s.gone ? null : s.delta} noBar last={i === rows.length - 1}
          sub={s.gone ? `no sales now · was ${fmt(s.prev.ex)}` : `${localMoney(s.localCur, s.ccy)} · ${count(s.cur.orders, 'order')} · AOV ${fmt(s.cur.aov)}${s.isNew ? ' · new' : ''}${s.cur.cxlOrders ? ` · ${fmtN(s.cur.cxlOrders)} cancelled` : ''}`} />
      ))}
    </Card>
  )
}

function Products({ data }) {
  const rows = productRows(data)
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 8)
  return (
    <Card title="Top products" sub="₹ without VAT · change vs before">
      {rows.length === 0 && <div style={{ ...muted, padding: '8px 0' }}>No products sold in this period.</div>}
      {shown.map((p, i) => (
        <CompactRankRow key={p.key} name={p.name} lines={2} value={fmt(p.ex)} pct={`${p.share.toFixed(1)}%`} delta={p.isNew ? null : p.delta} noBar last={i === shown.length - 1}
          sub={`${count(p.units, 'unit')} · ${p.stores}${p.isNew ? ' · new' : ''}`} />
      ))}
      {rows.length > 8 && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? 'Show top 8' : `Show all ${rows.length} products`}</ShowAllButton>}
    </Card>
  )
}

function More({ data }) {
  const src = data.sources.filter(s => s.orders > 0)
  const total = src.reduce((a, s) => a + s.ex, 0)
  const unf = data.unfulfilled.filter(u => u.orders > 0)
  return (
    <Card title="Shopify details" sub="Traffic sources and orders not yet fulfilled">
      {src.slice(0, 5).map((s, i) => <CompactRankRow key={s.src} name={s.src} value={fmt(s.ex)} pct={`${shareOf(s.ex, total).toFixed(0)}%`} noBar sub={count(s.orders, 'order')} last={i === Math.min(src.length, 5) - 1} />)}
      {src.length === 0 && <div style={muted}>No Shopify orders in this period.</div>}
      <div style={{ ...muted, marginTop: 10, color: unf.length ? M.ink : M.muted }}>
        {unf.length ? unf.map(u => `${u.store}: ${fmtN(u.orders)} not yet fulfilled (oldest ${rangeLabel(u.oldest, u.oldest)})`).join(' · ') : 'Every Shopify order in this period is fulfilled.'}
      </div>
      {data.rates.length > 0 && <div style={{ ...muted, marginTop: 10 }}>Rates used: {data.rates.map(r => `${monLabel(r.mon)} USD ₹${r.usd.toFixed(2)} · AED ₹${r.aed.toFixed(2)}`).join(' | ')}</div>}
    </Card>
  )
}

export default function IntlMobile({ start, end }) {
  const { data, loading, error, reload } = useIntlSales(start, end)
  const sk = { background: 'linear-gradient(90deg,#f2f6f4 25%,#e6ece9 50%,#f2f6f4 75%)', backgroundSize: '200% 100%', borderRadius: M.radius.card }
  return (
    <div className="sales-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }}>
      {error && <Card title="International sales could not load"><div style={muted}>{error}</div><ShowAllButton onClick={reload}>Retry</ShowAllButton></Card>}
      {!data && loading && [300, 200, 240].map(h => <div key={h} aria-hidden="true" style={{ ...sk, height: h }} />)}
      {data && (
        <>
          <Hero data={data} />
          <Trend data={data} />
          <Stores data={data} />
          <Products data={data} />
          <More data={data} />
          <InfoStrip text="How these numbers are worked out" detail={RULES_TEXT} />
        </>
      )}
    </div>
  )
}
