// "Where orders ship from": customer region vs the warehouse that shipped. Computed in the browser from the sales rows the page already
// loaded and the Health feed's stock per SKU x location (no new call). Local = today's fill-rate rule (Mumbai and Pune are one cluster).
import ViewAllModal from '../../../shell/ViewAllModal.jsx'
import { useMemo, useState } from 'react'
import { Card, Seg, Chips, ExportMenu, G } from '../shared/ivKit.jsx'
import { fmtInt, fmtRupee } from '../shared/ivFormat.js'
import { exportCsv } from '../../theme.jsx'
import { SALES_INSIGHT_RULES as R, REGION_NAME } from '../../salesInsightRules.js'
import { flowSummary, flowMatrix, regionTable, flowLists, clusterOf } from './salesModel.js'

const pct0 = x => (x == null ? '–' : `${Math.round(x * 100)}%`)
const pct1 = x => (x == null ? '–' : `${(x * 100).toFixed(1)}%`)

function Strip({ s, fv }) {
  const parts = [
    { k: 'local', c: G.g, l: 'Local · nearest warehouse', v: s.local },
    ...(s.hasStock ? [
      { k: 'ready', c: G.bad, l: 'Far · ready stock was at the nearest', v: s.ready },
      { k: 'raw', c: G.watch, l: 'Far · only raw at the nearest', v: s.raw },
      { k: 'none', c: G.g4, l: 'Far · no stock at the nearest', v: s.none },
    ] : [{ k: 'far', c: G.bad, l: 'Shipped from another warehouse', v: s.far }]),
    ...(s.unk > 0 ? [{ k: 'unk', c: '#c4cbc7', l: 'Nearest unknown', v: s.unk }] : []),
  ]
  return (
    <>
      <div className="iv-fhd">
        <div><span className="iv-hl">Shipped from the nearest warehouse</span><div className="iv-fbig">{pct1(s.localPct)}<em>{fv(s.local)} of {fv(s.total)}</em></div></div>
        {s.hasStock ? <>
          <div><span className="iv-hl">Avoidable long hauls</span><div className="iv-fbig bad">{fv(s.ready)}<em>far shipments while the nearest warehouse had ready stock</em></div></div>
          <div><span className="iv-hl">Stock-placement gap</span><div className="iv-fbig">{fv(s.none)}<em>far shipments because the nearest warehouse had none</em></div></div>
        </> : <div style={{ gridColumn: 'span 2' }} className="iv-nf">The stock check (avoidable long hauls, stock-placement gap) needs the Health snapshot, which has not loaded.</div>}
      </div>
      <div className="iv-fbar" role="img" aria-label="Shipments by outcome">{parts.map(p => <i key={p.k} style={{ width: `${s.total > 0 ? p.v / s.total * 100 : 0}%`, background: p.c }} />)}</div>
      <div className={`iv-fks${parts.length > 4 ? ' n5' : ''}`}>{parts.map(p => <div className="iv-fk" key={p.k}><span title={p.l}><i style={{ background: p.c }} />{p.l}</span><b>{fv(p.v)}</b><em>{pct1(s.total > 0 ? p.v / s.total : null)}</em></div>)}</div>
    </>
  )
}

export default function SalesFlowCard({ flow, hasRows, fd, rangeText, snapText, chips, dedupe }) {
  const [metric, setMetric] = useState('qty')
  const [showAll, setShowAll] = useState({ avoid: false, place: false })
  const fv = v => (metric === 'rev' ? fmtRupee(v) : fmtInt(v))
  const rev = fd?.summary?.totalRevenue > 0
  const m = metric === 'rev' && rev ? 'rev' : 'qty'
  const model = useMemo(() => {
    if (!flow) return null
    return { s: flowSummary(flow, m), mx: flowMatrix(flow, m), rg: regionTable(flow, m), ls: flowLists(flow, m) }
  }, [flow, m])

  const exportItems = useMemo(() => {
    if (!flow || !model) return []
    const { mx, ls } = model
    return [
      { label: 'Flow matrix (CSV)', onClick: () => exportCsv(`orders_flow_matrix_${m}.csv`,
        [{ label: 'Customer region (nearest warehouse)', key: 'code' }, ...mx.cols.map(c => ({ label: `Shipped from ${c}`, get: r => r.cells[c] })), { label: 'Demand', key: 'demand' }, { label: 'Local %', get: r => (r.localPct == null ? '' : Math.round(r.localPct * 1000) / 10) }],
        [...mx.rows, { code: 'Shipped', cells: mx.shipped, demand: mx.total, localPct: mx.localPct }]) },
      { label: 'Avoidable long hauls by SKU (CSV)', disabled: !flow.hasStock, onClick: () => exportCsv('avoidable_long_hauls_by_sku.csv',
        [{ label: 'SKU', key: 'sku' }, { label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Customer region', key: 'nearest' }, { label: 'Shipped from', key: 'loc' }, { label: 'Units', key: 'qty' }, { label: 'Revenue', key: 'rev' }], ls.avoidSku) },
      { label: 'Stock to place by SKU (CSV)', disabled: !flow.hasStock, onClick: () => exportCsv('stock_to_place_by_sku.csv',
        [{ label: 'SKU', key: 'sku' }, { label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Customer region', key: 'nearest' }, { label: 'Shipped from', key: 'loc' }, { label: 'Units', key: 'qty' }, { label: 'Revenue', key: 'rev' }], ls.placeSku) },
    ]
  }, [flow, model, m])

  const seg = <Seg value={metric} onChange={setMetric} label="Units or revenue" options={[['qty', 'Units'], ['rev', 'Revenue', { title: rev ? undefined : 'Revenue is pending for recent dates' }]]} />
  const ctl = <>{seg}{flow && <ExportMenu title="Export" items={exportItems} />}</>
  const sub = `customer region vs the warehouse that shipped · ${rangeText}${snapText ? ` · stock check against the ${snapText} snapshot` : ''}`

  if (!hasRows) {
    // Live-API range (outside the saved file): no order rows, so only today's per-warehouse numbers can be shown.
    const dem = new Map((fd?.fillRateByWarehouse || []).map(w => [w.warehouse, w]))
    const rows = (fd?.facilityAllocation || []).map(f => ({ code: f.location, demand: dem.get(f.location)?.demandQty || 0, local: dem.get(f.location)?.correctQty || 0, shipped: f.qty })).sort((a, b) => b.demand - a.demand)
    return (
      <Card title="Where orders ship from" sub={`customer region vs the warehouse that shipped · ${rangeText}`}>
        <div className="iv-nf" style={{ marginBottom: 12 }}>The order-level view (flow matrix, avoidable long hauls, stock to place) needs the saved file's date window. Pick a range inside it to see those; this range shows the per-warehouse totals only.</div>
        <div className="iv-tscr"><table className="iv-tbl"><thead><tr><th>Region</th><th className="r">Demand</th><th className="r">Local</th><th className="r">Local %</th><th className="r">Shipped</th><th className="r" title={`Shipped ÷ demand for ${rangeText}`}>Allocation</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.code}><td><b>{r.code}</b></td><td className="r">{fmtInt(r.demand)}</td><td className="r">{fmtInt(r.local)}</td><td className="r">{pct0(r.demand > 0 ? r.local / r.demand : null)}</td><td className="r">{fmtInt(r.shipped)}</td><td className="r">{pct0(r.demand > 0 ? r.shipped / r.demand : null)}</td></tr>)}</tbody></table></div>
      </Card>
    )
  }
  if (!model) return null
  const { s, mx, rg, ls } = model
  const farMax = Math.max(1, ...mx.rows.flatMap(r => mx.cols.filter(c => !(c === r.code || (clusterOf(r.code).includes(c)))).map(c => r.cells[c] || 0)))
  const cs = dedupe ? dedupe(chips || [], 'flow') : (chips || [])
  const lim = R.lists.rows
  const sect = (key, title, list, cls, who, note) => {
    const open = showAll[key], rows = list.slice(0, lim)   // "Show all" opens a modal; the card keeps its height
    const mxv = Math.max(1, list[0]?.[m] || 1)
    return (
      <div>
        <div className="iv-sub">{title}</div>
        <div className="iv-sl">
          {rows.length === 0 && <span className="iv-note">None in this range.</span>}
          {rows.map(r => (
            <div key={`${r.subCategory}|${r.nearest}|${r.loc}`} className={`iv-slr ${cls}`}>
              <span><b title={r.subCategory}>{r.subCategory}</b><em>{who(r)}</em></span>
              <span className="hb"><i style={{ width: `${r[m] / mxv * 100}%` }} /></span>
              <b>{fv(r[m])}</b>
            </div>
          ))}
        </div>
        <div className="iv-more"><span>{note}</span>{list.length > lim && <button type="button" className="iv-lk" onClick={() => setShowAll(a => ({ ...a, [key]: true }))}>{`Show all ${list.length}`}</button>}</div>
        {open && <ViewAllModal title={title} sub={`${m === 'rev' ? 'Revenue' : 'Units'} · ${rangeText}`} noun="rows" rows={list} rowKey={r => `${r.subCategory}|${r.nearest}|${r.loc}`}
          columns={[{ key: 'subCategory', label: 'Sub-category' }, { key: 'who', label: 'Where', value: r => String(who(r) ?? '') }, { key: m, label: m === 'rev' ? 'Revenue' : 'Units', num: true, render: r => fv(r[m]), text: r => String(r[m]) }]}
          defaultSort={{ key: m, dir: -1 }} fileName={`inventory_${key}`} onClose={() => setShowAll(a => ({ ...a, [key]: false }))} />}
      </div>
    )
  }

  // A3: one card per block (summary, flow matrix, by region, long-haul lists), none taller than one screen
  return (
    <>
    <Card title="Where orders ship from" sub={sub} ctl={ctl}>
      <Strip s={s} fv={fv} />
      <Chips items={cs} />
    </Card>
    <Card title="Who shipped to whom" sub={`customer region (rows) vs the warehouse that shipped (columns) · ${m === 'rev' ? '₹' : 'units'} · ${rangeText}`} ctl={seg}>
      <div className="iv-tscr">
        <table className="iv-tbl iv-fm">
          <thead><tr><th title="Customer's nearest warehouse (region) ↓ · warehouse that shipped →">Region ↓ · from →</th>{mx.cols.map(c => <th key={c} className="r" title={REGION_NAME[c] || c}>{c}</th>)}<th className="r">Demand</th><th className="r">Local</th></tr></thead>
          <tbody>
            {mx.rows.map(r => (
              <tr key={r.code}>
                <td title={REGION_NAME[r.code] || r.code}>{r.code}</td>
                {mx.cols.map(c => {
                  const v = r.cells[c] || 0, loc = c === r.code || clusterOf(r.code).includes(c)
                  const a = loc ? 0 : Math.min(0.5, 0.06 + 0.5 * (v / farMax))
                  return <td key={c} className={`r ${loc ? 'dg' : 'fr'}`} style={loc ? undefined : { background: v > 0 ? `rgba(181,72,59,${a.toFixed(2)})` : undefined }}>{v > 0 ? fv(v) : '—'}</td>
                })}
                <td className="r"><b>{fv(r.demand)}</b></td><td className="r">{pct0(r.localPct)}</td>
              </tr>
            ))}
            <tr className="tot"><td>Shipped</td>{mx.cols.map(c => <td key={c} className="r">{fv(mx.shipped[c])}</td>)}<td className="r">{fv(mx.total)}</td><td className="r">{pct0(mx.localPct)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="iv-foot iv-note" style={{ marginTop: 12 }}>Green diagonal = served locally (Mumbai and Pune count as one cluster) · red = shipped from another warehouse, darker = more units.</div>
    </Card>
    <Card title="By region" sub={`how each region's orders were served · ${m === 'rev' ? '₹' : 'units'} · ${rangeText}`} ctl={seg}>
      <div className="iv-tscr">
        <table className="iv-tbl">
          <thead><tr><th>Region</th><th className="r">Demand</th><th title="How the region's orders were served">How it was served</th><th className="r">Local</th><th className="r" title="Far, although the nearest warehouse had ready stock">Avoidable</th><th className="r" title="Far, because the nearest warehouse had none">No stock</th><th title="Warehouse that shipped most of the far units">Main far source</th><th className="r" title={`Shipped from this warehouse ÷ this region's demand, for ${rangeText}, all sales types. Inventory Health shows a different Allocation: units shipped per day ÷ the warehouse's average sale over the last 7, 15 or 30 days.`}>Allocation</th></tr></thead>
          <tbody>
            {rg.map(r => {
              const dem = r.demand || 1
              const parts = s.hasStock ? [[G.g, r.local], [G.bad, r.ready], [G.watch, r.raw], [G.g4, r.none]] : [[G.g, r.local], [G.bad, r.far]]
              const ac = r.allocPct == null ? '' : r.allocPct * 100 < 90 ? 'iv-redt' : r.allocPct * 100 > 110 ? 'iv-ar hi' : 'iv-pos'
              return (
                <tr key={r.code}>
                  <td title={REGION_NAME[r.code] || r.code}><b>{r.code}</b></td><td className="r">{fv(r.demand)}</td>
                  <td><span className="iv-sbar2" aria-hidden="true">{parts.map(([c, v], i) => <i key={i} style={{ width: `${v / dem * 100}%`, background: c }} />)}</span></td>
                  <td className="r">{pct0(r.localPct)}</td>
                  <td className="r">{s.hasStock ? <span className={r.ready > 0 ? 'iv-redt' : ''}>{fv(r.ready)}</span> : '–'}</td>
                  <td className="r">{s.hasStock ? fv(r.none) : '–'}</td>
                  <td>{r.main && r.main.value > 0 ? <>{r.main.loc} <span className="iv-mu">{fv(r.main.value)}</span></> : '—'}</td>
                  <td className={`r ${ac}`}>{pct0(r.allocPct)}</td>
                </tr>
              )
            })}
            <tr className="tot"><td>Total</td><td className="r">{fv(s.total)}</td><td /><td className="r">{pct0(s.localPct)}</td><td className="r">{s.hasStock ? fv(s.ready) : '–'}</td><td className="r">{s.hasStock ? fv(s.none) : '–'}</td><td /><td /></tr>
          </tbody>
        </table>
      </div>
      {!s.hasStock && <div className="iv-foot iv-note" style={{ marginTop: 12 }}>Avoidable and No stock need the Health stock snapshot, which has not loaded.</div>}
    </Card>
    {s.hasStock && (
    <Card title="Long hauls to fix" sub={`what shipped far, by sub-category · ${m === 'rev' ? '₹' : 'units'} · ${rangeText}`} ctl={seg}>
        <div className="iv-f2">
          {sect('avoid', 'Avoidable: shipped far though the nearest had ready stock', ls.avoid, 'av', r => `${r.nearest} region ← ${r.loc}`, 'Fix in order routing: the nearest warehouse should ship these')}
          {sect('place', 'Stock to place: the nearest warehouse had none', ls.place, 'pl', r => `stock ${r.nearest} · sent from ${r.loc}`, 'Fix with transfers / replenishment to the nearest warehouse')}
        </div>
      <div className="iv-foot iv-note" style={{ marginTop: 12 }}>
        Local counts Mumbai and Pune as one cluster (today's fill-rate rule) · "had stock" uses the latest Health snapshot{snapText ? ` (${snapText})` : ''}, not stock on the order day · green diagonal = served locally{!rev ? ' · revenue is pending for recent dates' : ''}
      </div>
    </Card>
    )}
    </>
  )
}

