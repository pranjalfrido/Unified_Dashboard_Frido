// Variant balance by price: compact PRODUCT list first; a click opens the product's variants in a side panel (laptop) / bottom sheet (phone).
import { useMemo, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { priceListRows, medianDaysToClear, daysText } from '../index.js'
import { variantProductList } from '../variantProducts.js'
import { planningSummary } from '../choiceRates.js'
import { exportCSV } from '../../utils.js'
import { Card, Kpi, Info, SkelCard, TableSearch, TableFoot, PAGE, StatusPill, DpStyle, useLazyCompute, n0, inrShort, pctText, ProductLink } from './kit.jsx'
import { VariantBody, VariantCss, PhoneVariantSheet, useVariantInputs, skusOf, evaluateProduct } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'
import { matchSearch, searchActive } from '../search.js'

const CSS = `
.dp-vpb{position:fixed;inset:0;background:rgba(15,30,22,.35);z-index:800}
.dp-vpp{position:fixed;top:0;right:0;bottom:0;width:min(1120px,72vw);min-width:600px;background:var(--bg,#f3f6f4);z-index:801;display:flex;flex-direction:column;overflow:hidden;box-shadow:-12px 0 40px rgba(0,0,0,.18);padding:18px 20px 16px}
.dp-vpp>*{flex:none}.dp-vpp>.dp-vbody{flex:1 1 auto;min-height:0}
.dp-vph{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px}.dp-vph h2{margin:0;font-size:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-vph .m{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}
.dp-tt .pn{max-width:340px;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-vrow:hover td:first-child{background:#f4f9f6}.dp-vrow.on td:first-child{background:#e9f3ed}
.dp-vrow{cursor:pointer}.dp-vrow:hover,.dp-vrow:focus{background:#f4f9f6;outline:0}.dp-vrow.on{background:#e9f3ed}
.dp-vx{border:1px solid var(--ln);background:#fff;border-radius:10px;width:34px;height:34px;font-size:18px;cursor:pointer}
/* r8 C */
.dp-vpl{display:flex;flex-direction:column;gap:8px}
.dp-vpc{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;text-align:left;font:inherit;color:inherit;background:#fff;border:1px solid var(--ln);border-radius:12px;padding:11px 12px;cursor:pointer;min-height:40px}
.dp-vpc .b{flex:1;min-width:0;display:block}.dp-vpc .b>b{display:block;font-size:13.5px;overflow-wrap:anywhere}.dp-vpc em{display:block;font-style:normal;font-size:11.5px;color:var(--mu);margin-top:1px}
.dp-vpc .g{display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-top:8px}.dp-vpc .g i{display:block;font-style:normal;font-size:10.5px;color:var(--mu)}.dp-vpc .g b{font-size:13px}
.dp-vpc .a{display:block;font-size:12px;margin-top:7px;line-height:1.35}
.dp-vpc .ch{font-size:22px;color:var(--mu);flex:none}
.dp:not(.phone) .dp-vbtw{max-height:560px}
.dp:not(.phone) .dp-vbtw td{height:48px}
.dp:not(.phone) .dp-vbtw td.act{white-space:normal;min-width:300px;max-width:none;text-align:left;color:#46514b;padding-top:6px;padding-bottom:6px;line-height:1.35}
.dp:not(.phone) .dp-vbtw td.pn{white-space:normal;max-width:320px}
`

function PanelHead({ d, ap, ev, onClose, phone }) {
  return (
    <div className="dp-vph" style={phone ? { display: 'block' } : undefined}>
      <div>
        {!phone && <h2>{ev.name}</h2>}
        <div className="m">
          {ap && <StatusPill status={ap.status} />}
          {ap?.effectivelyOos && <span className="dp-pill" style={{ color: '#b5483b', background: '#fbeceb' }}>Effectively out of stock · availability {pctText(ap.availability)}</span>}
          <ProductLink d={d} k={ev.key}>Open deep-dive</ProductLink>
        </div>
      </div>
      {!phone && <button type="button" className="dp-vx" aria-label="Close" onClick={onClose}>×</button>}
    </div>
  )
}

function VariantPanel({ d, phone, keyOpen, vi, onClose, prodByKey, row }) {
  const summary = useMemo(() => planningSummary(d.summary, d.plan), [d.summary, d.plan])   // r15: SKUs carry the user's planning rate
  const skus = useMemo(() => skusOf(summary, keyOpen), [summary, keyOpen])
  const ev = useMemo(() => evaluateProduct(skus, vi.get(keyOpen)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [skus, vi.inputs, keyOpen])
  useEffect(() => {
    if (phone) return undefined
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [phone, onClose])
  if (phone) return <PhoneVariantSheet d={d} ev={ev} skus={skus} vi={vi} onClose={onClose} availability={row?.availability ?? prodByKey.get(keyOpen)?.availability} slowUnits={row?.slowUnits} />
  const body = <><PanelHead d={d} ap={prodByKey.get(keyOpen)} ev={ev} onClose={onClose} phone={phone} /><VariantBody d={d} ev={ev} skus={skus} inp={vi.get(keyOpen)} vi={vi} panel /></>
  return createPortal(
    <div className="dp">
      <DpStyle /><VariantCss /><style>{CSS}</style>
      <div className="dp-vpb" onClick={onClose} />
      <aside className="dp-vpp" role="dialog" aria-label={`${ev.name} variants`}>{body}</aside>
    </div>, document.body)
}

export default function VariantBalanceTab({ d, phone }) {
  const vi = useVariantInputs()
  const [sel, setSel] = useState(null)
  const [q, setQ] = useState('')
  const [more, setMore] = useState(20)
  const [dmore, setDmore] = useState(PAGE)
  // r15: availability, fast / slow roles, days to clear and price moves use the rate the user picked (Forecast / Now / Normal / Best window / Custom)
  const summary = useMemo(() => planningSummary(d.summary, d.plan), [d.summary, d.plan])
  const margin = !!d.access?.margin
  const rows = useLazyCompute(() => (summary ? variantProductList(summary, vi.inputs, { margin }) : null), [summary, vi.inputs, margin])
  const prodByKey = useMemo(() => new Map((d.products || []).map(p => [p.key, p])), [d.products])
  useEffect(() => {
    if (!phone || !rows) return undefined
    const fn = () => (margin
      ? exportCSV(priceListRows(rows.map(r => r.ev), { withMargin: margin }), 'price_list_all.csv')
      : exportCSV(rows.map(r => ({ Product: r.name, Category: r.category, 'Availability %': r.availability != null ? Math.round(r.availability * 100) : '', 'Units in slow variants': r.slowUnits, 'Suggested action': r.action })), 'variant_balance.csv'))
    d.registerExport?.('variants', fn)
    return () => d.registerExport?.('variants', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, rows, margin])
  if (!rows) return <><div className="dp-kpis"><SkelCard rows={1} title={false} /></div><SkelCard rows={6} /></>

  const shownRows = searchActive(q) ? rows.filter(r => matchSearch(q, r.name, r.category, r.key, (r.ev?.rows || []).map(x => x.sku))) : rows
  const effOos = (d.products || []).filter(p => p.effectivelyOos).length
  const slowUnits = rows.reduce((a, r) => a + r.slowUnits, 0)
  const revenue = rows.reduce((a, r) => a + (r.revenueKept || 0), 0)
  const clear = medianDaysToClear(rows.map(r => r.ev))
  const money = r => (r.slowUnits ? `${n0(r.slowUnits)} units` : '–')
  const availBar = r => { if (r.availability == null) return '–'; const v = Math.round(r.availability * 100); return <span className="dp-avail"><span className="dp-mbar"><i style={{ width: `${Math.min(100, Math.max(0, v))}%`, background: v < 50 ? '#b8372b' : v < 80 ? '#d39a2e' : '#5d977a' }} /></span><span className={v < 50 ? 'dp-bad' : ''}>{v}%</span></span> }
  const csv = () => exportCSV(priceListRows(rows.map(r => r.ev), { withMargin: margin }), 'price_list_all.csv')
  // r29: without margin access the laptop card had no Export (the header one only ever gave the PO draft): same table CSV the phone menu gives
  const tableCsv = () => exportCSV(rows.map(r => ({ Product: r.name, Category: r.category, 'Availability %': r.availability != null ? Math.round(r.availability * 100) : '', 'Units in slow variants': r.slowUnits, 'Suggested action': r.action })), 'variant_balance.csv')
  return (
    <>
      <VariantCss />{phone && <style>{CSS}</style>}
      <div className="dp-kpis">
        <Kpi label="Effectively out of stock" value={`${n0(effOos)} products`} tone="bad" sub="stock exists, but the variants buyers pick are at 0" info={INFO2.vbOos} />
        <Kpi label="Stock in slow variants" value={`${n0(slowUnits)} units`} tone="warn" sub="units in the variants that sell slowly" info={INFO2.vbSlowCost} />
        {margin && <Kpi label="Revenue kept" value={`${inrShort(revenue)} / month`} tone="good" sub="estimated, see assumptions" info={INFO2.vbRevenue} />}
        {margin && <Kpi label="Days to clear slow variants (median)" value={clear != null ? daysText(clear) : '–'} sub="typical product, with suggested prices" info={INFO2.vbDays} />}
      </div>
      <Card title="Products to rebalance" sub={phone ? `${n0(rows.length)} products · click one to see its variants` : `${n0(rows.length)} products · open one to see its variants`} info={INFO2.vbAll}
        ctl={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {!phone && <TableSearch value={q} onChange={setQ} shown={shownRows.length} total={rows.length} label="Search products" />}
          {margin && rows.length > 0 && <button type="button" className="dp-btn" title="Download the suggested price lists as CSV" onClick={csv}>{phone ? 'Export all price lists' : 'Export'}</button>}
          {!margin && !phone && rows.length > 0 && <button type="button" className="dp-btn" title="Download this list as CSV" onClick={tableCsv}>Export</button>}</span>}>
        {phone && <div className="dp-tsearch-row"><TableSearch value={q} onChange={setQ} shown={shownRows.length} total={rows.length} label="Search products" /></div>}
        {phone ? (
          shownRows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>{rows.length ? 'No product matches your search.' : 'No product has fast variants out while a same-size variant holds extra stock.'}</div> : (
            <div className="dp-vpl">
              {shownRows.slice(0, more).map(r => (
                <button key={r.key} type="button" className="dp-vpc" aria-label={`Open variants of ${r.name}`} onClick={() => setSel(r.key)}>
                  <span className="b"><b>{r.name}</b><em>{r.category} · {r.fast} fast, {r.slow} slow variant{r.slow === 1 ? '' : 's'}</em>
                    <span className="g"><span><i>Availability</i><b className={r.effectivelyOos ? 'dp-bad' : ''}>{r.availability != null ? pctText(r.availability) : '–'}</b></span><span><i>Stock in slow variants</i><b>{money(r)}</b></span></span>
                    <span className="a">{r.action}</span></span>
                  <span className="ch" aria-hidden="true">›</span>
                </button>))}
              {shownRows.length > more && <button type="button" className="dp-btn" style={{ marginTop: 10, minHeight: 40 }} onClick={() => setMore(m => m + 20)}>Show more ({shownRows.length - more})</button>}
            </div>)
        ) : shownRows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>{rows.length ? 'No product matches your search.' : 'No product has fast variants out while a same-size variant holds extra stock.'}</div> : (
          <div className="dp-tw dp-flush dp-vbtw"><table className="dp-tt">
            <thead><tr>
              <th>Product</th><th>Availability<Info text={INFO2.vbAvail || "Share of the product's normal demand that sits in variants with more than 7 days of stock."} /></th>
              <th>Fast · slow variants</th><th>Stock in slow variants</th><th className="l">Suggested action</th>{margin && <th>Revenue kept / month<Info text={INFO2.vbRevenue} /></th>}
            </tr></thead>
            <tbody>{shownRows.slice(0, dmore).map(r => (
              <tr key={r.key} className={`dp-vrow${sel === r.key ? ' on' : ''}`} tabIndex={0} role="button" aria-label={`Open variants of ${r.name}`}
                onClick={() => setSel(r.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r.key) } }}>
                <td className="pn" title={r.name}><b>{r.name}</b><div className="dp-mut" style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.category}</div></td>
                <td>{availBar(r)}</td>
                <td>{r.fast} · {r.slow}</td>
                <td><b>{money(r)}</b></td>
                <td className="l act" title={r.action}>{r.action}</td>
                {margin && <td><b className="dp-good">{inrShort(r.revenueKept)}</b></td>}
              </tr>))}</tbody>
          </table></div>
        )}
        {!phone && shownRows.length > 0 && <TableFoot shown={Math.min(dmore, shownRows.length)} total={shownRows.length} onMore={() => setDmore(m => m + PAGE)} />}
      </Card>
      {sel && rows.some(r => r.key === sel) && <VariantPanel row={rows.find(r => r.key === sel)} d={d} phone={phone} keyOpen={sel} vi={vi} prodByKey={prodByKey} onClose={() => setSel(null)} />}
    </>
  )
}
