// Slow & dead stock: same rules as Inventory Health (computed in the nightly build), clearance prices checked against CM1 floor / CM2 >= 0.
import { useMemo, useState } from 'react'
import { RULES, slowDeadRollup, slowDeadRows, marginAt, BELOW_FLOOR_TEXT, sortVariantRows, coverText } from '../index.js'
import { exportCSV } from '../../utils.js'
import { cleanName, Card, Kpi, Info, Seg, Pill, SkelCard, ProductLink, VirtualRows, useLazyCompute, n0, dateShort, inrShort } from './kit.jsx'
import { skuLabel, pctSigned, VariantCss, CostTag } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'

const KIND = { Slow: ['#8a6d0b', '#fbf5da'], Dead: ['#b5483b', '#fbeceb'] }
const actionOf = (kind, c) => (c?.belowFloor ? BELOW_FLOOR_TEXT : c?.price == null ? (c?.note || '–') : kind === 'Dead' ? 'Marketplace deal or bundle' : 'Discount + ads push')

export default function SlowDeadTab({ d, phone }) {
  const [kind, setKind] = useState('all')
  const [open, setOpen] = useState(() => new Set())
  const roll = useLazyCompute(() => (d.summary ? slowDeadRollup(d.summary.skus) : null), [d.summary])
  const skuBy = useMemo(() => new Map((d.summary?.skus || []).map(s => [s.sku, s])), [d.summary])
  const cost = d.access?.cost, margin = d.access?.margin
  const view = useMemo(() => {
    if (!roll) return { rows: [], clearRev: 0, clearUnits: 0 }
    let clearRev = 0, clearUnits = 0
    for (const r of roll.rows) if (r.clearance?.price != null && !r.clearance.belowFloor && skuBy.get(r.sku)?.unitCost != null) { clearRev += r.units * r.clearance.price; clearUnits += r.units }
    const rows = []
    for (const p of roll.products) {
      if (kind !== 'all' && p.kind !== kind) continue
      const pr0 = kind === 'all' ? p.rows : p.rows.filter(r => r.kind === kind)
      if (!pr0.length) continue
      // colour then size, labelled colour · size · code
      const pr = sortVariantRows(pr0.map(r => { const q = skuBy.get(r.sku) || {}; return { ...r, colour: r.colour ?? q.colour, size: r.size ?? q.size, sizeKnown: q.sizeKnown } }))
      rows.push({ t: 'p', p, pr })
      if (open.has(p.key)) for (const r of pr) rows.push({ t: 'v', r, p })
    }
    return { rows, clearRev, clearUnits }
  }, [roll, kind, open, skuBy])
  if (!roll) return <><SkelCard rows={1} title={false} /><SkelCard rows={8} /></>
  const toggle = k => setOpen(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const T = roll.totals

  const clearCell = (c, price, noCost) => {
    if (noCost) return <span className="dp-mut">no cost</span>
    if (c?.price == null) return <span className={c?.belowFloor ? 'dp-warn' : 'dp-mut'}>{c?.belowFloor ? 'Below floor' : '–'}</span>
    return <b>{price ? pctSigned(c.price / price - 1) : '–'} <span className="dp-mut" style={{ fontWeight: 400 }}>₹{n0(c.price)}</span></b>
  }
  const header = phone
    ? ['Product / variant', 'Status', 'Stock']
    : ['Product / variant', 'Status', 'Stock', cost && '₹ at cost', <>Cover<Info text={INFO2.sdCover} /></>, 'Last sale', 'Last GRN', margin && <>Clearance<Info text={INFO2.sdClearPrice} /></>, margin && <>CM1 / CM2<Info text={INFO2.sdAfter} /></>, 'Action'].filter(x => x !== false && x !== undefined)
  const cols = phone ? 'minmax(0,1fr) 78px 64px' : `minmax(230px,2.2fr) 78px 80px ${cost ? '124px ' : ''}78px 84px 84px ${margin ? '150px ' : ''}${margin ? '110px ' : ''}minmax(200px,1.6fr)`
  const pill = k => <Pill color={KIND[k][0]} bg={KIND[k][1]}>{k}</Pill>
  const renderRow = row => {
    if (row.t === 'p') {
      const { p, pr } = row
      const units = pr.reduce((a, r) => a + r.units, 0)
      const priced = pr.filter(r => r.clearance?.price != null && !r.clearance.belowFloor)
      const pu = priced.reduce((a, r) => a + r.units, 0)
      const avgDisc = pu ? priced.reduce((a, r) => a + r.units * (r.clearance.price / (r.priceNow || r.clearance.price) - 1), 0) / pu : null
      const doi = pr.map(r => r.doi).filter(x => x != null)
      const lastSale = pr.map(r => r.lastSale).filter(Boolean).sort().pop()
      const nBelow = pr.filter(r => r.clearance?.belowFloor).length
      const cells = [
        <span key="a" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="dp-btn" style={{ padding: '0 6px', lineHeight: '18px' }} aria-expanded={open.has(p.key)} aria-label={`Toggle variants of ${p.name}`} onClick={() => toggle(p.key)}>{open.has(p.key) ? '–' : '+'}</button>
          <span style={{ minWidth: 0, display: 'block' }}><div className="dp-clamp" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'normal', lineHeight: 1.25 }}><ProductLink d={d} k={p.key}>{p.name}</ProductLink></div><div className="dp-mut" style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis' }}>{!phone && <>{p.category} · </>}{pr.length} variant{pr.length > 1 ? 's' : ''}{phone && margin && (avgDisc != null ? <> · clear <b>{pctSigned(avgDisc)}</b></> : nBelow ? ' · below floor' : '')}</div></span></span>,
        pill(p.kind), n0(units),
      ]
      if (phone) return cells
      const out = [...cells]
      const pEst = pr.some(r => r.cost != null && skuBy.get(r.sku)?.costEstimate === true)
      if (cost) out.push(p.costMissing >= pr.length || (!p.cost && p.costMissing) ? <span className="dp-mut">no cost</span> : <>{inrShort(p.cost)}{p.costMissing ? '*' : ''}{pEst && <CostTag row={{ unitCost: 1, costEstimate: true }} info={false} />}</>)
      out.push(doi.length ? coverText({ coverDays: Math.min(...doi), stock: units }) : '–', lastSale ? dateShort(lastSale) : '–', p.lastGrn ? dateShort(p.lastGrn) : '–')
      if (margin) out.push(avgDisc != null ? <b>{pctSigned(avgDisc)} <span className="dp-mut" style={{ fontWeight: 400 }}>avg</span></b> : nBelow ? <span className="dp-warn">Below floor</span> : '–')
      if (margin) out.push('–')
      out.push(<span className="dp-mut">{nBelow ? `${nBelow} below floor` : 'all variants'}</span>)
      return out
    }
    const { r } = row
    const s = skuBy.get(r.sku)
    const noCost = s?.unitCost == null, est = !noCost && s?.costEstimate === true
    const m = r.clearance?.price != null && s && !noCost ? marginAt(s, r.clearance.price) : null
    const cells = [<span key="v" style={{ paddingLeft: phone ? 8 : 30, whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.25, display: 'block', minWidth: 0 }}><div className={phone ? 'dp-clamp' : undefined} style={phone ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'normal', lineHeight: 1.25 } : undefined}><b>{cleanName(skuLabel({ ...(s || {}), ...r }))}</b></div>{phone && margin && <div style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis' }}><span className="dp-mut">clear at </span>{clearCell(r.clearance, r.priceNow, noCost)}</div>}</span>, pill(r.kind), n0(r.units)]
    if (phone) return cells
    const out = [...cells]
    if (cost) out.push(r.cost != null ? <>{inrShort(r.cost)}{est && <CostTag row={s} info={false} />}</> : <CostTag row={s || {}} info={false} />)
    out.push(r.doi != null ? coverText({ coverDays: r.doi, stock: r.units }) : '–', r.lastSale ? dateShort(r.lastSale) : '–', r.lastGrn ? dateShort(r.lastGrn) : '–')
    if (margin) out.push(clearCell(r.clearance, r.priceNow, noCost))
    if (margin) out.push(noCost ? <CostTag row={s || {}} info={false} /> : m ? <>{`${m.cm1Pct != null ? Math.round(m.cm1Pct * 100) + '%' : '–'} / ${m.cm2 != null ? '₹' + n0(m.cm2) : '–'}`}{est && <CostTag row={s} info={false} />}</> : '–')
    out.push(<span className={r.clearance?.belowFloor && !noCost && margin ? 'dp-warn' : 'dp-mut'} title={margin ? r.clearance?.note : undefined}>{!margin ? (r.kind === 'Dead' ? 'Marketplace deal or bundle' : 'Discount + ads push') : noCost ? "no cost: can't check CM1/CM2" : actionOf(r.kind, r.clearance)}{r.handledInVariantBalance ? ' (see Variant balance)' : ''}</span>)
    return out
  }
  return (
    <>
      <VariantCss />
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: `repeat(${margin ? 4 : 3},1fr)` }}>
        <Kpi label="Slow-moving" value={`${n0(T.slow.skus)} SKUs`} sub={cost ? `${inrShort(T.slow.cost)} at cost · same rule as Inventory Health` : 'same rule as Inventory Health'} info={INFO2.sdSlow} />
        <Kpi label="Dead stock" value={`${n0(T.dead.skus)} SKUs`} tone="bad" sub={cost ? `${inrShort(T.dead.cost)} at cost · no sale in 90 days` : 'no sale in 90 days'} info={INFO2.sdDead} />
        {margin && <Kpi label="Clear with suggested prices" value={`${inrShort(view.clearRev)} revenue`} tone="good" sub={`${n0(view.clearUnits)} units · CM2 stays at or above 0`} info={INFO2.sdClear} />}
        <Kpi label="Not for sale (separate)" value={`${n0(T.notForSale.units)} units`} sub="spare parts, raw materials" info={INFO2.sdNfs} />
      </div>
      <Card title="Slow & dead stock" sub="rolled up product → variant · expand with +" info={INFO2.sdSlow}
        ctl={<span style={{ display: 'inline-flex', gap: 8 }}><Seg value={kind} onChange={setKind} label="Filter" options={[['all', 'All'], ['Slow', 'Slow'], ['Dead', 'Dead']]} />
          <button type="button" className="dp-btn" onClick={() => exportCSV(slowDeadRows(roll, { withCost: cost }), 'slow_dead_stock.csv')}>Export</button></span>}>
        {view.rows.length ? (
          <VirtualRows rows={view.rows} rowH={phone ? 72 : 58} height={phone ? 480 : 580} cols={cols} header={header} minWidth={phone ? 0 : 1210}
            rowKey={r => (r.t === 'p' ? `p${r.p.key}` : `v${r.r.sku}`)} rowClass={r => (r.t === 'v' ? 'dp-subrow' : '')} renderRow={renderRow} />
        ) : <div className="dp-mut">No slow or dead stock in this view.</div>}
        <div className="dp-mut" style={{ fontSize: 11.5, marginTop: 8 }}>{cost && '* some variants have no unit cost. '}{cost && <><span className="dp-cst">est.</span> = cost from the July rate card or last PO price (plus the cost band)<Info text={INFO2.vbCostEst} />; no-cost variants get no suggested price. </>}{margin && <>Clearance prices respect the CM1 floor ({Math.round(RULES.cm1Floor * 100)}%) and CM2 ≥ 0. </>}Not-for-sale items are excluded.</div>
      </Card>
    </>
  )
}
