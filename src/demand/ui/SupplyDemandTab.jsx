// View 4: Supply vs demand. Supply-limited -> Supply team; demand-limited -> Marketing/Category (Normal vs Now, last ad push).
import { useState } from 'react'
import { supplyDemandLists } from '../index.js'
import { fixText } from '../format.js'
import { supplyDemandView } from '../choiceRates.js'
import { ProductCard, CardList, useRegisterExport } from './phoneUi.jsx'
import { Card, Table, TableSearch, ProductLink, SkelCard, Kpi, NameCell, useLazyCompute, inrShort, n0, n1 } from './kit.jsx'
import { exportCSV } from '../../utils.js'
import { KPI_INFO, COL_INFO } from './infoText.js'
import { SD_INFO } from './infoText2.js'
import { supplyDemandRows, searchFilter, skuFields } from './plannerModel.js'

export default function SupplyDemandTab({ d, phone }) {
  const { plan, summary } = d
  const choice = d.rateChoice
  const cmp = 'Normal'   // one basis for "below normal" everywhere (Summary uses the same Normal)
  const [qS, setQS] = useState('')
  const [qD, setQD] = useState('')
  const lists = useLazyCompute(() => (choice ? supplyDemandView(supplyDemandLists(plan.rows, summary), summary, plan, choice) : supplyDemandLists(plan.rows, summary)), [plan, summary, choice])
  // r29: phone "Export this tab" = both lists of this tab (it used to fall back to the PO draft); same columns as the laptop table exports + List
  useRegisterExport(d, phone, 'supply', () => {
    if (!lists) return
    const idx = new Map(summary.skus.map(x => [x.sku, x])), names = new Map(d.products.map(p => [p.key, p.name]))
    const rowsOf = (list, kind) => supplyDemandRows(list, kind, plan, idx).map(r => ({ List: kind === 'demand' ? 'Demand-limited' : kind === 'both' ? 'Both (supply)' : 'Supply-limited', SKU: r.sku, Product: names.get(r.product) || '', 'SKU name': fixText(plan.bySku?.[r.sku]?.name || ''), [`${cmp} / day`]: n1(r.target ?? r.normal), 'Now / day': n1(r.now), '₹ at risk / below Normal (30 d)': Math.round(r.lost || 0), Why: r.reason }))
    exportCSV([...rowsOf(lists.supply, 'supply'), ...rowsOf(lists.both, 'both'), ...rowsOf(lists.demand, 'demand')], `supply_demand_${d.today}.csv`)
  })
  if (!lists) return <><SkelCard rows={6} /><SkelCard rows={6} /></>
  const sup = lists.supply, dem = lists.demand, both = lists.both
  const sumF = (a, k) => a.reduce((x, r) => x + (r[k] || 0), 0)
  const skuIdx = new Map(summary.skus.map(x => [x.sku, x]))
  const supRows = [...supplyDemandRows(sup, 'supply', plan, skuIdx), ...supplyDemandRows(both, 'both', plan, skuIdx)].sort((a, b) => (b.lost || 0) - (a.lost || 0))
  const demRows = supplyDemandRows(dem, 'demand', plan, skuIdx)
  const supShown = searchFilter(supRows, qS, r => skuFields(r, plan)), demShown = searchFilter(demRows, qD, r => skuFields(r, plan))
  const search = (q, setQ, shown, total, label) => <TableSearch value={q} onChange={setQ} shown={shown} total={total} label={label} />
  // laptop v3: product name (never the item-master name) + SKU code under it; short "why"
  const prodName = new Map(d.products.map(p => [p.key, p.name]))
  const skuCell = r => <NameCell name={<ProductLink d={d} k={r.product}>{prodName.get(r.product) || r.label}</ProductLink>} meta={<span>{r.sku}{(() => { const sc = plan.bySku?.[r.sku]?.subCategory, nm = prodName.get(r.product) || r.label; return sc && String(sc).toLowerCase() !== String(nm || '').toLowerCase() ? ` · ${sc}` : '' })()}</span>} />
  const whyShort = (r, kind) => {
    if (kind === 'demand') { const nm = Number(r.target ?? r.normal), nw = Number(r.now); return nm > 0 && Number.isFinite(nw) ? `−${Math.round((1 - nw / nm) * 100)}% vs ${cmp}` : 'In stock but slow' }
    return r.oosDays90 > 0 ? `Out ${Math.round(r.oosDays90)} of ${r.knownDays90 > 0 ? Math.round(r.knownDays90) : 90} d` : (r.stock <= 0 ? 'Out of stock now' : 'Stock is low')
  }
  const whyChip = (r, kind) => <span className="dp-pill dp-why" title={r.reason} style={{ background: '#eef0ef', color: '#46514b', fontWeight: 500 }}>{whyShort(r, kind)}</span>
  const exp = (rows, kind) => exportCSV(rows.map(r => ({ SKU: r.sku, Product: prodName.get(r.product) || '', 'SKU name': fixText(plan.bySku?.[r.sku]?.name || ''), [`${cmp} / day`]: tgt(r), 'Now / day': n1(r.now), [kind === 'supply' ? '₹ at risk (30 d)' : `₹ below ${cmp} (30 d)`]: Math.round(r.lost || 0), Why: r.reason })), `supply_demand_${kind}_${d.today}.csv`)
  const nameCell = r => <span title={r.label} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><ProductLink d={d} k={r.product}>{r.label}</ProductLink></span>
  const tgt = r => n1(r.target ?? r.normal)
  const card = (r, bad) => <ProductCard name={r.label} meta={r.reason} chip={<b className={bad ? 'dp-bad' : ''}>{inrShort(r.lost)}</b>} onOpen={() => d.openProduct(r.product)}
    boxes={[[`${cmp} / day`, tgt(r)], ['Now / day', n1(r.now)], [bad ? '₹ at risk' : `₹ below ${cmp}`, inrShort(r.lost), bad ? 'bad' : '']]} />
  return (
    <>
      <div className="dp-kpis">
        <Kpi tone="bad" label="Supply-limited SKUs" value={n0(sup.length)} sub={`${inrShort(sumF(sup, 'salesAtRisk30'))} at risk · owner: Supply team`} hint={`${inrShort(sumF(sup, 'salesAtRisk30'))} at risk · Supply team`} info={KPI_INFO.supplyList} />
        <Kpi tone="warn" label="Demand-limited SKUs" value={n0(dem.length)} sub={`${inrShort(sumF(dem, 'gapRs'))} below ${cmp} / month · owner: Marketing / Category`} hint={`${inrShort(sumF(dem, 'gapRs'))} below ${cmp} a month · Marketing`} info={KPI_INFO.demandList} />
        <Kpi label="Both (shown with supply)" value={n0(both.length)} sub="short on stock and slow when in stock" hint="short on stock and slow when in stock" info={KPI_INFO.bothList} />
        {!phone && <Kpi label="Compared with" value={`${cmp} rate`} sub="last 30 days · in-stock days only" info={SD_INFO.compare} />}
      </div>
      <div className="dp-grid dp-g2">
        <Card title="Supply-limited → Supply team" sub="not enough stock" info={KPI_INFO.supplyList}
          ctl={!phone && <>{search(qS, setQS, supShown.length, supRows.length, 'Search supply-limited table')}<button type="button" className="dp-btn" aria-label="Export supply-limited list" title="Download the supply-limited list as CSV" onClick={() => exp(supShown, 'supply')}>Export</button></>}>
          {phone && <div className="dp-tsearch-row">{search(qS, setQS, supShown.length, supRows.length, 'Search supply-limited table')}</div>}
          {phone ? <CardList rows={supShown} keyOf={r => r.sku} render={r => card(r, true)} empty={qS.trim() ? 'No match.' : 'No supply-limited products.'} /> : <Table rows={supShown} phone={phone} rowKey={r => r.sku} minWidth={560} empty={qS.trim() ? 'No match.' : 'No supply-limited products.'}
            cols={[
              { h: 'SKU', w: 'minmax(190px,2.4fr)', render: skuCell },
              { h: `${cmp} / day`, w: 'minmax(84px,.8fr)', align: 'r', info: SD_INFO.compare, render: r => tgt(r) },
              { h: 'Now / day', w: 'minmax(76px,.7fr)', align: 'r', info: COL_INFO.now, render: r => <b>{n1(r.now)}</b> },
              { h: '₹ lost / month', w: 'minmax(98px,.9fr)', align: 'r', info: 'Sales at risk in the next 30 days because of the stock shortage.', render: r => <b className="dp-bad">{inrShort(r.lost)}</b> },
              { h: 'Why', w: 'minmax(120px,1.1fr)', render: r => whyChip(r, 'supply') },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">{cmp} {tgt(r)} → now {n1(r.now)} per day · {r.reason}</div></div><b className="dp-bad" style={{ whiteSpace: "nowrap" }}>{inrShort(r.lost)}</b></>)} />}
        </Card>
        <Card title="Demand-limited → Marketing" sub={`in stock, but selling well below ${cmp}`} info={KPI_INFO.demandList}
          ctl={!phone && <>{search(qD, setQD, demShown.length, demRows.length, 'Search demand-limited table')}<button type="button" className="dp-btn" aria-label="Export demand-limited list" title="Download the demand-limited list as CSV" onClick={() => exp(demShown, 'demand')}>Export</button></>}>
          {phone && <div className="dp-tsearch-row">{search(qD, setQD, demShown.length, demRows.length, 'Search demand-limited table')}</div>}
          {phone ? <CardList rows={demShown} keyOf={r => r.sku} render={r => card(r, false)} empty={qD.trim() ? 'No match.' : 'No demand-limited products.'} /> : <Table rows={demShown} phone={phone} rowKey={r => r.sku} minWidth={560} empty={qD.trim() ? 'No match.' : 'No demand-limited products.'}
            cols={[
              { h: 'SKU', w: 'minmax(190px,2.4fr)', render: skuCell },
              { h: `${cmp} / day`, w: 'minmax(84px,.8fr)', align: 'r', info: SD_INFO.compare, render: r => tgt(r) },
              { h: 'Now / day', w: 'minmax(76px,.7fr)', align: 'r', info: COL_INFO.now, render: r => <b>{n1(r.now)}</b> },
              { h: '₹ lost / month', w: 'minmax(98px,.9fr)', align: 'r', info: SD_INFO.demandLost, render: r => <b style={{ color: '#a5660f' }}>{inrShort(r.lost)}</b> },
              { h: 'Why', w: 'minmax(120px,1.1fr)', render: r => whyChip(r, 'demand') },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">{cmp} {tgt(r)} → now {n1(r.now)} per day · {r.reason}</div></div><b style={{ whiteSpace: "nowrap" }}>{inrShort(r.lost)}</b></>)} />}
        </Card>
      </div>
    </>
  )
}
