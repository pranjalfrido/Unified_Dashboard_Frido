// Variant balance by price: compact PRODUCT list first; a click opens the product's variants in a side panel (laptop) / bottom sheet (phone).
import { useMemo, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { priceListRows, medianDaysToClear, daysText } from '../index.js'
import { variantProductList } from '../variantProducts.js'
import { exportCSV } from '../../utils.js'
import { Card, Kpi, Info, SkelCard, ProductLink, StatusPill, Sheet, DpStyle, Table, useLazyCompute, n0, inrShort, pctText } from './kit.jsx'
import { VariantBody, VariantCss, CostTag, useVariantInputs, skusOf, evaluateProduct } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'

const CSS = `
.dp-vpb{position:fixed;inset:0;background:rgba(15,30,22,.35);z-index:800}
.dp-vpp{position:fixed;top:0;right:0;bottom:0;width:min(1120px,72vw);min-width:600px;background:var(--bg,#f3f6f4);z-index:801;overflow:auto;box-shadow:-12px 0 40px rgba(0,0,0,.18);padding:18px 20px 40px}
.dp-vph{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px}.dp-vph h2{margin:0;font-size:19px}
.dp-vph .m{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}
.dp-tw{overflow:auto;max-height:min(70vh,860px);border:1px solid var(--ln);border-radius:10px}
.dp-tt{width:100%;border-collapse:collapse;font-size:12.5px}
.dp-tt th{position:sticky;top:0;z-index:2;background:#f8faf9;font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);font-weight:600;text-align:right;padding:6px 8px;border-bottom:1px solid var(--ln);line-height:1.25}
.dp-tt th:first-child,.dp-tt td:first-child,.dp-tt th.l,.dp-tt td.l{text-align:left}
.dp-tt td{padding:8px;border-bottom:1px solid #eef2ef;text-align:right;vertical-align:middle}
.dp-vrow{cursor:pointer}.dp-vrow:hover,.dp-vrow:focus{background:#f4f9f6;outline:0}.dp-vrow.on{background:#e9f3ed}
.dp-vx{border:1px solid var(--ln);background:#fff;border-radius:10px;width:34px;height:34px;font-size:18px;cursor:pointer}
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

function VariantPanel({ d, phone, keyOpen, vi, onClose, prodByKey }) {
  const summary = d.summary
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
  const body = <><PanelHead d={d} ap={prodByKey.get(keyOpen)} ev={ev} onClose={onClose} phone={phone} /><VariantBody d={d} ev={ev} skus={skus} inp={vi.get(keyOpen)} vi={vi} compact={phone} cards={phone} /></>
  if (phone) return <Sheet open onClose={onClose} title={ev.name || 'Variants'}><VariantCss /><style>{CSS}</style>{body}</Sheet>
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
  const summary = d.summary
  const margin = !!d.access?.margin, cost = !!d.access?.cost
  const rows = useLazyCompute(() => (summary ? variantProductList(summary, vi.inputs, { margin, cost }) : null), [summary, vi.inputs, margin, cost])
  const prodByKey = useMemo(() => new Map((d.products || []).map(p => [p.key, p])), [d.products])
  if (!rows) return <><div className="dp-kpis"><SkelCard rows={1} title={false} /></div><SkelCard rows={6} /></>

  const effOos = (d.products || []).filter(p => p.effectivelyOos).length
  const slowUnits = rows.reduce((a, r) => a + r.slowUnits, 0)
  const slowCost = rows.reduce((a, r) => a + (r.slowCost || 0), 0)
  const slowNoCost = rows.reduce((a, r) => a + r.slowCostMissing, 0)
  const slowEst = rows.some(r => r.slowCostEstimate)
  const revenue = rows.reduce((a, r) => a + (r.revenueKept || 0), 0)
  const clear = medianDaysToClear(rows.map(r => r.ev))
  const money = r => (r.slowUnits ? `${n0(r.slowUnits)} units${cost && r.slowCost ? ` · ${inrShort(r.slowCost)}` : ''}` : '–')
  const avail = r => <span className={r.effectivelyOos ? 'dp-bad' : ''}>{r.availability != null ? pctText(r.availability) : '–'}</span>
    const csv = () => exportCSV(priceListRows(rows.map(r => r.ev)), 'price_list_all.csv')
  return (
    <>
      <VariantCss />
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: `repeat(${margin ? 4 : 2},1fr)` }}>
        <Kpi label="Effectively out of stock" value={`${n0(effOos)} products`} tone="bad" sub="stock exists, but the variants buyers pick are at 0" info={INFO2.vbOos} />
        <Kpi label="Stock in slow variants" value={cost ? inrShort(slowCost) : `${n0(slowUnits)} units`} tone="warn" sub={cost ? <>{`at cost · ${n0(slowUnits)} units`}{slowEst && <CostTag row={{ unitCost: 1, costEstimate: true }} />}{slowNoCost > 0 && ` · ${n0(slowNoCost)} variants with no cost left out`}</> : 'units in the variants that sell slowly'} info={cost ? `${INFO2.vbSlowCost} ${INFO2.vbCostEst}` : INFO2.vbSlowCost} />
        {margin && <Kpi label="Revenue kept" value={`${inrShort(revenue)} / month`} tone="good" sub="estimated, see assumptions" info={INFO2.vbRevenue} />}
        {margin && <Kpi label="Days to clear slow variants (median)" value={clear != null ? daysText(clear) : '–'} sub="typical product, with suggested prices" info={INFO2.vbDays} />}
      </div>
      <Card title="Products to rebalance" sub={`${n0(rows.length)} products · click one to see its variants`} info={INFO2.vbAll}
        ctl={margin && rows.length > 0 && <button type="button" className="dp-btn" onClick={csv}>Export all price lists</button>}>
        {phone ? (
          <Table rows={rows} cols={[]} phone fill limit={20} rowKey={r => r.key} empty="No product has fast variants out while a same-size variant holds extra stock."
            phoneRow={r => (
              <button type="button" onClick={() => setSel(r.key)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>{r.name}</b>{margin && <b className="dp-good">{inrShort(r.revenueKept)}</b>}</div>
                <div className="dp-mut" style={{ fontSize: 12 }}>Availability {r.availability != null ? pctText(r.availability) : '–'} · slow stock {money(r)}</div>
                <div style={{ fontSize: 12.5, marginTop: 2 }}>{r.action}</div>
              </button>
            )} />
        ) : rows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>No product has fast variants out while a same-size variant holds extra stock.</div> : (
          <div className="dp-tw"><table className="dp-tt">
            <thead><tr>
              <th>Product</th><th>Availability<Info text={INFO2.vbAvail || "Share of the product's normal demand that sits in variants with more than 7 days of stock."} /></th>
              <th>Stock in slow variants</th><th className="l">Suggested action</th>{margin && <th>Revenue kept / month<Info text={INFO2.vbRevenue} /></th>}
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.key} className={`dp-vrow${sel === r.key ? ' on' : ''}`} tabIndex={0} role="button" aria-label={`Open variants of ${r.name}`}
                onClick={() => setSel(r.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(r.key) } }}>
                <td><b>{r.name}</b><div className="dp-mut" style={{ fontSize: 11 }}>{r.category} · {r.fast} fast, {r.slow} slow variant{r.slow === 1 ? '' : 's'}</div></td>
                <td>{avail(r)}</td>
                <td>{money(r)}{cost && r.slowCostEstimate && <CostTag row={{ unitCost: 1, costEstimate: true }} info={false} />}</td>
                <td className="l" style={{ whiteSpace: 'normal' }}>{r.action}</td>
                {margin && <td><b className="dp-good">{inrShort(r.revenueKept)}</b></td>}
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>
      {sel && rows.some(r => r.key === sel) && <VariantPanel d={d} phone={phone} keyOpen={sel} vi={vi} prodByKey={prodByKey} onClose={() => setSel(null)} />}
    </>
  )
}
