// Variant balance by price (DEMAND_PLAN §10): fast variants out of stock, slow substitutable variants with extra stock.
import { useMemo, useState } from 'react'
import { rebalanceList, priceListRows, medianDaysToClear, daysText } from '../index.js'
import { exportCSV } from '../../utils.js'
import { Card, Kpi, Info, SkelCard, ProductLink, StatusPill, useLazyCompute, n0, inrShort, pctText } from './kit.jsx'
import { VariantBody, VariantCss, CostTag, useVariantInputs, skusOf, evaluateProduct, variantLabel, pctSigned } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'

export default function VariantBalanceTab({ d, phone }) {
  const vi = useVariantInputs()
  const [sel, setSel] = useState(null)
  const summary = d.summary
  const list = useLazyCompute(() => (summary ? rebalanceList(summary, {}) : null), [summary])
  const prodByKey = useMemo(() => new Map((d.products || []).map(p => [p.key, p])), [d.products])
  const keys = useMemo(() => (list || []).map(e => e.key), [list])
  const activeKey = sel && keys.includes(sel) ? sel : keys[0] || null
  const evals = useMemo(() => {
    if (!list) return []
    // live recalculation: the selected product uses its slider/price inputs, the others the defaults
    return list.map(e => (e.key === activeKey ? evaluateProduct(skusOf(summary, e.key), vi.get(e.key)) : e))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, activeKey, summary, vi.inputs])
  if (!list) return <><div className="dp-kpis"><SkelCard rows={1} title={false} /></div><SkelCard rows={6} /></>

  const margin = d.access?.margin, cost = d.access?.cost
  const effOos = (d.products || []).filter(p => p.effectivelyOos).length
  const slowCost = evals.reduce((a, e) => a + e.rows.filter(r => r.role === 'slow').reduce((b, r) => { const u = skusOf(summary, e.key).find(s => s.sku === r.sku)?.unitCost; return b + (u != null ? r.stock * u : 0) }, 0), 0)
  const slowUnits = evals.reduce((a, e) => a + e.rows.filter(r => r.role === 'slow').reduce((b, r) => b + r.stock, 0), 0)
  const revenue = evals.reduce((a, e) => a + Math.max(0, e.revenueGain30), 0)
  const clear = medianDaysToClear(evals)
  const slowSkus = evals.flatMap(e => e.rows.filter(r => r.role === 'slow').map(r => skusOf(summary, e.key).find(s => s.sku === r.sku)).filter(Boolean))
  const slowEst = slowSkus.some(s => s.unitCost != null && s.costEstimate === true), slowNoCost = slowSkus.filter(s => s.unitCost == null).length
  const active = evals.find(e => e.key === activeKey)
  const activeSkus = active ? skusOf(summary, active.key) : []
  const ap = active ? prodByKey.get(active.key) : null

  return (
    <>
      <VariantCss />
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: 'repeat(4,1fr)' }}>
        <Kpi label="Effectively out of stock" value={`${n0(effOos)} products`} tone="bad" sub="stock exists, but the variants buyers pick are at 0" info={INFO2.vbOos} />
        <Kpi label="Stock in slow variants" value={cost ? inrShort(slowCost) : `${n0(slowUnits)} units`} tone="warn" sub={cost ? <>{`at cost · ${n0(slowUnits)} units`}{slowEst && <CostTag row={{ unitCost: 1, costEstimate: true }} />}{slowNoCost > 0 && ` · ${n0(slowNoCost)} variants with no cost left out`}</> : 'units (₹ at cost needs cost access)'} info={`${INFO2.vbSlowCost} ${INFO2.vbCostEst}`} />
        <Kpi label="Revenue kept" value={margin ? `${inrShort(revenue)} / month` : '–'} tone="good" sub={margin ? 'estimated, see assumptions' : 'needs P&L access'} info={INFO2.vbRevenue} />
        <Kpi label="Days to clear slow variants (median)" value={clear != null ? daysText(clear) : '–'} sub="typical product, with suggested prices" info={INFO2.vbDays} />
      </div>
      {!list.length && <Card title="Variant balance"><div className="dp-mut">No product has fast variants out while a same-size variant holds extra stock.</div></Card>}
      {active && (
        <Card title={active.name} sub="colour variants are interchangeable, sizes are not" info={INFO2.vbAll}
          ctl={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {ap && <StatusPill status={ap.status} />}
            {ap?.effectivelyOos && <span className="dp-pill" style={{ color: '#b5483b', background: '#fbeceb' }}>Effectively OOS · availability {pctText(ap.availability)}</span>}
            <ProductLink d={d} k={active.key}>Open deep-dive</ProductLink></span>}>
          <VariantBody d={d} ev={active} skus={activeSkus} inp={vi.get(active.key)} vi={vi} compact={phone} />
        </Card>
      )}
      {list.length > 0 && (
        <Card title="All products to rebalance" sub="sorted by revenue kept" info={INFO2.vbAll}
          ctl={margin && <button type="button" className="dp-btn" onClick={() => exportCSV(priceListRows(evals), 'price_list_all.csv')}>Export all price lists</button>}>
          <div className="dp-vwrap">
            <table className="dp-vt">
              <thead><tr><th>Product</th><th>Availability</th><th className="l">Fast variants out</th><th>Stock in slow variants</th><th>Days to clear<Info text={INFO2.vbDays} /></th>{margin && <><th>Suggested</th><th>CM1 after</th></>}<th>Revenue kept / month</th></tr></thead>
              <tbody>
                {evals.map(e => {
                  const p = prodByKey.get(e.key)
                  const fast = e.rows.filter(r => r.role === 'fast'), slow = e.rows.filter(r => r.role === 'slow')
                  const ch = slow.filter(r => r.changed)
                  const slowUn = slow.reduce((a, r) => a + r.stock, 0)
                  const slowC = slow.reduce((a, r) => { const u = skusOf(summary, e.key).find(s => s.sku === r.sku)?.unitCost; return a + (u != null ? r.stock * u : 0) }, 0)
                  const slowEstP = slow.some(r => { const q = skusOf(summary, e.key).find(s => s.sku === r.sku); return q?.unitCost != null && q.costEstimate === true })
                  const cm1s = e.rows.filter(r => r.changed && r.cm1PctAfter != null).map(r => r.cm1PctAfter)
                  return (
                    <tr key={e.key} style={e.key === activeKey ? { background: '#f4f9f6' } : undefined}>
                      <td><button type="button" className="dp-link" onClick={() => setSel(e.key)}>{e.name}</button></td>
                      <td className={p?.effectivelyOos ? 'dp-bad' : ''}>{p?.availability != null ? pctText(p.availability) : '–'}</td>
                      <td className="l">{fast.map(variantLabel).join(', ') || '–'}</td>
                      <td>{n0(slowUn)} units{cost && slowC ? ` · ${inrShort(slowC)}` : ''}{cost && slowEstP && <CostTag row={{ unitCost: 1, costEstimate: true }} info={false} />}</td>
                      <td>{daysText(e.daysToClear)}</td>
                      {margin && <><td>{ch.length ? `${pctSigned(Math.min(...ch.map(r => r.changePct)))} on ${ch.length}` : '–'}</td><td>{cm1s.length ? (Math.min(...cm1s) === Math.max(...cm1s) ? pctText(cm1s[0]) : `${pctText(Math.min(...cm1s))}–${pctText(Math.max(...cm1s))}`) : '–'}</td></>}
                      <td className="dp-good"><b>{margin ? inrShort(Math.max(0, e.revenueGain30)) : '–'}</b></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}
