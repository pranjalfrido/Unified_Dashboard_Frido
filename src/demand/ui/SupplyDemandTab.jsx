// View 4: Supply vs demand. Supply-limited -> Supply team; demand-limited -> Marketing/Category (Best vs Now, last ad push).
import { supplyDemandLists } from '../index.js'
import { Card, Table, ProductLink, SkelCard, Kpi, useLazyCompute, inrShort, n0, n1 } from './kit.jsx'
import { KPI_INFO, COL_INFO } from './infoText.js'
import { supplyDemandRows } from './plannerModel.js'

export default function SupplyDemandTab({ d, phone }) {
  const { plan, summary } = d
  const lists = useLazyCompute(() => supplyDemandLists(plan.rows, summary), [plan, summary])
  if (!lists) return <div style={{ display: 'grid', gap: 14 }}><SkelCard rows={6} /><SkelCard rows={6} /></div>
  const sup = lists.supply, dem = lists.demand, both = lists.both
  const sumF = (a, k) => a.reduce((x, r) => x + (r[k] || 0), 0)
  const skuIdx = new Map(summary.skus.map(x => [x.sku, x]))
  const supRows = [...supplyDemandRows(sup, 'supply', plan, skuIdx), ...supplyDemandRows(both, 'both', plan, skuIdx)].sort((a, b) => (b.lost || 0) - (a.lost || 0))
  const demRows = supplyDemandRows(dem, 'demand', plan, skuIdx)
  const wrap = { display: 'block', whiteSpace: 'normal', lineHeight: 1.2, fontSize: 12 }
  const nameCell = r => <span title={r.label} style={wrap}><ProductLink d={d} k={r.product}>{r.label}</ProductLink></span>
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="dp-kpis" style={{ gridTemplateColumns: phone ? undefined : 'repeat(3,1fr)' }}>
        <Kpi tone="bad" label="Supply-limited SKUs" value={n0(sup.length)} sub={`${inrShort(sumF(sup, 'salesAtRisk30'))} at risk · owner: Supply team`} info={KPI_INFO.supplyList} />
        <Kpi tone="warn" label="Demand-limited SKUs" value={n0(dem.length)} sub={`${inrShort(sumF(dem, 'gapRs'))} below normal / month · owner: Marketing / Category`} info={KPI_INFO.demandList} />
        <Kpi label="Both (shown with supply)" value={n0(both.length)} sub="short on stock and slow when in stock" info={KPI_INFO.bothList} />
      </div>
      <div className="dp-grid dp-g2">
        <Card title="Supply-limited → Supply team" sub="not enough stock (out of stock, or stock is low)" info={KPI_INFO.supplyList}>
          <Table rows={supRows} phone={phone} fill rowKey={r => r.sku} minWidth={480} empty="No supply-limited products."
            cols={[
              { h: 'SKU', w: 'minmax(150px,1.6fr)', render: nameCell },
              { h: 'Normal', w: '86px', align: 'r', info: COL_INFO.normal, render: r => n1(r.normal) },
              { h: 'Now', w: '72px', align: 'r', info: COL_INFO.now, render: r => n1(r.now) },
              { h: '₹ lost', w: '92px', align: 'r', info: 'Sales at risk in the next 30 days because of the stock shortage.', render: r => <b className="dp-bad">{inrShort(r.lost)}</b> },
              { h: 'Reason', w: 'minmax(130px,1.2fr)', render: r => <span className="dp-mut" title={r.reason} style={wrap}>{r.reason}</span> },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">normal {n1(r.normal)} → now {n1(r.now)} per day · {r.reason}</div></div><b className="dp-bad" style={{ whiteSpace: "nowrap" }}>{inrShort(r.lost)}</b></>)} />
        </Card>
        <Card title="Demand-limited → Marketing" sub="in stock, but selling well below normal" info={KPI_INFO.demandList}>
          <Table rows={demRows} phone={phone} fill rowKey={r => r.sku} minWidth={480} empty="No demand-limited products."
            cols={[
              { h: 'SKU', w: 'minmax(150px,1.6fr)', render: nameCell },
              { h: 'Normal', w: '86px', align: 'r', info: COL_INFO.normal, render: r => n1(r.normal) },
              { h: 'Now', w: '72px', align: 'r', info: COL_INFO.now, render: r => n1(r.now) },
              { h: '₹ lost', w: '92px', align: 'r', info: 'Sales missed per month: (normal rate − now rate) × 30 days × selling price.', render: r => <b>{inrShort(r.lost)}</b> },
              { h: 'Reason', w: 'minmax(130px,1.2fr)', render: r => <span className="dp-mut" title={r.reason} style={wrap}>{r.reason}</span> },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">normal {n1(r.normal)} → now {n1(r.now)} per day · {r.reason}</div></div><b style={{ whiteSpace: "nowrap" }}>{inrShort(r.lost)}</b></>)} />
        </Card>
      </div>
    </div>
  )
}
