// View 4: Supply vs demand. Supply-limited -> Supply team; demand-limited -> Marketing/Category (Best vs Now, last ad push).
import { useState } from 'react'
import { supplyDemandLists } from '../index.js'
import { supplyDemandView } from '../choiceRates.js'
import { ProductCard, CardList } from './phoneUi.jsx'
import { Card, Table, TableSearch, ProductLink, SkelCard, Kpi, useLazyCompute, inrShort, n0, n1 } from './kit.jsx'
import { KPI_INFO, COL_INFO } from './infoText.js'
import { SD_INFO } from './infoText2.js'
import { supplyDemandRows, searchFilter, skuFields } from './plannerModel.js'

export default function SupplyDemandTab({ d, phone }) {
  const { plan, summary } = d
  const choice = d.rateChoice
  const cmp = `Best ${choice?.window || 30}d`   // comparison column: Best at the selected window (a typed custom rate replaces it on that SKU)
  const [qS, setQS] = useState('')
  const [qD, setQD] = useState('')
  const lists = useLazyCompute(() => (choice ? supplyDemandView(supplyDemandLists(plan.rows, summary), summary, plan, choice) : supplyDemandLists(plan.rows, summary)), [plan, summary, choice])
  if (!lists) return <><SkelCard rows={6} /><SkelCard rows={6} /></>
  const sup = lists.supply, dem = lists.demand, both = lists.both
  const sumF = (a, k) => a.reduce((x, r) => x + (r[k] || 0), 0)
  const skuIdx = new Map(summary.skus.map(x => [x.sku, x]))
  const supRows = [...supplyDemandRows(sup, 'supply', plan, skuIdx), ...supplyDemandRows(both, 'both', plan, skuIdx)].sort((a, b) => (b.lost || 0) - (a.lost || 0))
  const demRows = supplyDemandRows(dem, 'demand', plan, skuIdx)
  const supShown = searchFilter(supRows, qS, r => skuFields(r, plan)), demShown = searchFilter(demRows, qD, r => skuFields(r, plan))
  const search = (q, setQ, shown, total, label) => <TableSearch value={q} onChange={setQ} shown={shown} total={total} label={label} />
  const wrap = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'normal', lineHeight: 1.2, fontSize: 12 }
  const nameCell = r => <span title={r.label} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><ProductLink d={d} k={r.product}>{r.label}</ProductLink></span>
  const tgt = r => (r.targetCustom ? `${n1(r.target ?? r.normal)} (yours)` : n1(r.target ?? r.normal))
  const card = (r, bad) => <ProductCard name={r.label} meta={r.reason} chip={<b className={bad ? 'dp-bad' : ''}>{inrShort(r.lost)}</b>} onOpen={() => d.openProduct(r.product)}
    boxes={[[`${cmp} / day`, tgt(r)], ['Now / day', n1(r.now)], [bad ? '₹ at risk' : `₹ below ${cmp}`, inrShort(r.lost), bad ? 'bad' : '']]} />
  return (
    <>
      <div className="dp-kpis">
        <Kpi tone="bad" label="Supply-limited SKUs" value={n0(sup.length)} sub={`${inrShort(sumF(sup, 'salesAtRisk30'))} at risk · owner: Supply team`} hint={`${inrShort(sumF(sup, 'salesAtRisk30'))} at risk · Supply team`} info={KPI_INFO.supplyList} />
        <Kpi tone="warn" label="Demand-limited SKUs" value={n0(dem.length)} sub={`${inrShort(sumF(dem, 'gapRs'))} below ${cmp} / month · owner: Marketing / Category`} hint={`${inrShort(sumF(dem, 'gapRs'))} below ${cmp} a month · Marketing`} info={KPI_INFO.demandList} />
        <Kpi label="Both (shown with supply)" value={n0(both.length)} sub="short on stock and slow when in stock" hint="short on stock and slow when in stock" info={KPI_INFO.bothList} />
      </div>
      <div className="dp-grid dp-g2">
        <Card title="Supply-limited → Supply team" sub="not enough stock" info={KPI_INFO.supplyList}
          ctl={!phone && search(qS, setQS, supShown.length, supRows.length, 'Search supply-limited table')}>
          {phone && <div className="dp-tsearch-row">{search(qS, setQS, supShown.length, supRows.length, 'Search supply-limited table')}</div>}
          {phone ? <CardList rows={supShown} keyOf={r => r.sku} render={r => card(r, true)} empty={qS.trim() ? 'No match.' : 'No supply-limited products.'} /> : <Table rows={supShown} phone={phone} rowKey={r => r.sku} minWidth={560} empty={qS.trim() ? 'No match.' : 'No supply-limited products.'}
            cols={[
              { h: 'SKU', w: 'minmax(210px,2.6fr)', render: nameCell },
              { h: cmp, w: 'minmax(84px,.8fr)', align: 'r', info: SD_INFO.compare, render: r => tgt(r) },
              { h: 'Now', w: 'minmax(60px,.5fr)', align: 'r', info: COL_INFO.now, render: r => n1(r.now) },
              { h: '₹ lost', w: 'minmax(80px,.7fr)', align: 'r', info: 'Sales at risk in the next 30 days because of the stock shortage.', render: r => <b className="dp-bad">{inrShort(r.lost)}</b> },
              { h: 'Reason', w: 'minmax(130px,1.2fr)', render: r => <span className="dp-mut" title={r.reason} style={wrap}>{r.reason}</span> },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">{cmp} {tgt(r)} → now {n1(r.now)} per day · {r.reason}</div></div><b className="dp-bad" style={{ whiteSpace: "nowrap" }}>{inrShort(r.lost)}</b></>)} />}
        </Card>
        <Card title="Demand-limited → Marketing" sub={`in stock, but selling well below ${cmp}`} info={KPI_INFO.demandList}
          ctl={!phone && search(qD, setQD, demShown.length, demRows.length, 'Search demand-limited table')}>
          {phone && <div className="dp-tsearch-row">{search(qD, setQD, demShown.length, demRows.length, 'Search demand-limited table')}</div>}
          {phone ? <CardList rows={demShown} keyOf={r => r.sku} render={r => card(r, false)} empty={qD.trim() ? 'No match.' : 'No demand-limited products.'} /> : <Table rows={demShown} phone={phone} rowKey={r => r.sku} minWidth={560} empty={qD.trim() ? 'No match.' : 'No demand-limited products.'}
            cols={[
              { h: 'SKU', w: 'minmax(200px,2fr)', render: nameCell },
              { h: cmp, w: 'minmax(84px,.8fr)', align: 'r', info: SD_INFO.compare, render: r => tgt(r) },
              { h: 'Now', w: 'minmax(64px,.6fr)', align: 'r', info: COL_INFO.now, render: r => n1(r.now) },
              { h: '₹ lost', w: 'minmax(80px,.8fr)', align: 'r', info: SD_INFO.demandLost, render: r => <b>{inrShort(r.lost)}</b> },
              { h: 'Reason', w: 'minmax(150px,1.6fr)', render: r => <span className="dp-mut" title={r.reason} style={wrap}>{r.reason}</span> },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">{cmp} {tgt(r)} → now {n1(r.now)} per day · {r.reason}</div></div><b style={{ whiteSpace: "nowrap" }}>{inrShort(r.lost)}</b></>)} />}
        </Card>
      </div>
    </>
  )
}
