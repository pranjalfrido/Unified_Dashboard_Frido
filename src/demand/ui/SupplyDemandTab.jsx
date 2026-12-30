// View 4: Supply vs demand. Supply-limited -> Supply team; demand-limited -> Marketing/Category (Best vs Now, last ad push).
import { supplyDemandLists } from '../index.js'
import { Card, Table, ProductLink, SourceChip, StatusPill, SkelCard, Kpi, useLazyCompute, inrShort, n0, n1, dateShort } from './kit.jsx'
import { KPI_INFO, COL_INFO } from './infoText.js'

const push = p => (p ? `${dateShort(p.start)}–${dateShort(p.end)}${p.adSpend != null ? ` · ${inrShort(p.adSpend)} ads` : ''}` : 'none found')
const whText = m => (m ? Object.entries(m).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${n0(v)}`).join(', ') : '–')

export default function SupplyDemandTab({ d, phone }) {
  const { plan, summary } = d
  const lists = useLazyCompute(() => supplyDemandLists(plan.rows, summary), [plan, summary])
  if (!lists) return <div style={{ display: 'grid', gap: 14 }}><SkelCard rows={6} /><SkelCard rows={6} /></div>
  const sup = lists.supply, dem = lists.demand, both = lists.both
  const sumF = (a, k) => a.reduce((x, r) => x + (r[k] || 0), 0)
  const nameCell = r => <span><ProductLink d={d} k={r.product}>{r.name}</ProductLink></span>
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="dp-kpis" style={{ gridTemplateColumns: phone ? undefined : 'repeat(3,1fr)' }}>
        <Kpi tone="bad" label="Supply-limited SKUs" value={n0(sup.length)} sub={`${inrShort(sumF(sup, 'salesAtRisk30'))} at risk · owner: Supply team`} info={KPI_INFO.supplyList} />
        <Kpi tone="warn" label="Demand-limited SKUs" value={n0(dem.length)} sub={`${inrShort(sumF(dem, 'gapRs'))} below normal / month · owner: Marketing / Category`} info={KPI_INFO.demandList} />
        <Kpi label="Both" value={n0(both.length)} sub={`${inrShort(sumF(both, 'gapRs'))} below normal / month`} info={KPI_INFO.bothList} />
      </div>
      <Card title="Supply-limited → Supply team" sub="out of stock, or stock in the wrong warehouse" info={KPI_INFO.supplyList}>
        <Table rows={sup} phone={phone} rowKey={r => r.sku} minWidth={820} height={Math.min(sup.length * 46 + 40, 380)} empty="No supply-limited products."
          cols={[
            { h: 'Product / SKU', w: 'minmax(220px,2fr)', render: nameCell },
            { h: 'Source', w: '90px', info: COL_INFO.src, render: r => <SourceChip source={r.source} /> },
            { h: 'Stock', w: '70px', align: 'r', info: COL_INFO.stock, render: r => n0(r.stock) },
            { h: 'Where it is', w: 'minmax(140px,1fr)', render: r => <span className="dp-mut">{whText(r.stockByWh)}</span> },
            { h: 'Lost units 90d', w: '110px', align: 'r', render: r => n0(r.lostUnits90) },
            { h: 'At risk 30d', w: '100px', align: 'r', info: COL_INFO.atRisk, render: r => <b className="dp-bad">{inrShort(r.salesAtRisk30)}</b> },
            { h: 'Status', w: '100px', info: COL_INFO.status, render: r => <StatusPill status={r.status} /> },
          ]}
          phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">stock {n0(r.stock)} · lost {n0(r.lostUnits90)} units in 90d</div></div><b className="dp-bad">{inrShort(r.salesAtRisk30)}</b></>)} />
      </Card>
      <Card title="Demand-limited → Marketing / Category" sub="in stock, selling far below normal" info={KPI_INFO.demandList}>
        <Table rows={dem} phone={phone} rowKey={r => r.sku} minWidth={900} height={Math.min(dem.length * 46 + 40, 380)} empty="No demand-limited products."
          cols={[
            { h: 'Product / SKU', w: 'minmax(220px,2fr)', render: nameCell },
            { h: 'Source', w: '90px', render: r => <SourceChip source={r.source} /> },
            { h: 'Now', w: '76px', align: 'r', info: COL_INFO.now, render: r => n1(r.now) },
            { h: 'Normal', w: '90px', align: 'r', info: COL_INFO.normal, render: r => n1(r.normal) },
            { h: 'Best', w: '76px', align: 'r', info: COL_INFO.best, render: r => n1(r.best) },
            { h: 'Last ad push', w: 'minmax(170px,1.2fr)', info: COL_INFO.lastPush, render: r => <span className="dp-mut">{push(r.lastAdPush)}</span> },
            { h: 'Below normal / mo', w: '160px', align: 'r', render: r => <b>{inrShort(r.gapRs)}</b> },
          ]}
          phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n">{nameCell(r)}</div><div className="m">now {n1(r.now)} · normal {n1(r.normal)} · best {n1(r.best)} · push {push(r.lastAdPush)}</div></div><b>{inrShort(r.gapRs)}</b></>)} />
      </Card>
      {both.length > 0 && (
        <Card title="Both limits" sub="short on stock and on demand" info={KPI_INFO.bothList}>
          <Table rows={both} phone={phone} rowKey={r => r.sku} minWidth={700} height={Math.min(both.length * 46 + 40, 300)}
            cols={[
              { h: 'Product / SKU', w: 'minmax(220px,2fr)', render: nameCell },
              { h: 'Stock', w: '70px', align: 'r', render: r => n0(r.stock) },
              { h: 'Now', w: '76px', align: 'r', render: r => n1(r.now) },
              { h: 'Normal', w: '90px', align: 'r', render: r => n1(r.normal) },
              { h: 'At risk 30d', w: '100px', align: 'r', render: r => inrShort(r.salesAtRisk30) },
              { h: 'Status', w: '100px', render: r => <StatusPill status={r.status} /> },
            ]}
            phoneRow={r => (<><div className="n">{nameCell(r)}</div><b>{inrShort(r.salesAtRisk30)}</b></>)} />
        </Card>
      )}
    </div>
  )
}
