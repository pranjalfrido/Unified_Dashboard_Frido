// Slow & dead stock: same rules as Inventory Health (computed in the nightly build). Product = sub-category; click a product to open its variants
// (SKU code) in a fixed-height area with a note per variant. No cost / CM1 / CM2 is shown on this tab; clearance prices only for P&L users.
import { useMemo, useState } from 'react'
import { slowDeadRollup, slowDeadRows, productVariantRows, VARIANT_NOTE, sortVariantRows, coverText } from '../index.js'
import { exportCSV } from '../../utils.js'
import { planningSummary } from '../choiceRates.js'
import { Card, Kpi, Info, Seg, Pill, SkelCard, TableSearch, TableFoot, PAGE, ProductLink, cleanName, useLazyCompute, n0, dateShort, inrShort } from './kit.jsx'
import { pctSigned, VariantCss } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'
import { matchSearch, searchActive } from '../search.js'
import { ProductCard, CardList, useRegisterExport } from './phoneUi.jsx'

// laptop v3 "Suggested action": a plain rule on cover and kind (no cost or margin involved)
const ACTION_INFO = 'Dead (no sale in 90 days): liquidate or sell B2B. Slow with more than a year of cover: stop reordering, discount or bundle. 6 to 12 months: discount or bundle. Under 6 months: keep watching, the turn is healthy.'
const suggestedAction = (p, units) => (p.kind === 'Dead' ? 'Liquidate / B2B' : p.coverDays == null && units > 0 ? 'Stop reorder · discount / bundle' : p.coverDays > 365 ? 'Stop reorder · discount / bundle' : p.coverDays > 180 ? 'Discount / bundle' : 'Watch: healthy turn')
const KIND = { Slow: ['#8a6d0b', '#fbf5da'], Dead: ['#b5483b', '#fbeceb'] }
const NOTE_COL = { clear: '#b5483b', restock: '#1f7a4d', balanced: 'var(--mu)', none: 'var(--mu)' }
const NOTE_INFO = `Each variant is compared with its own product. Cover = stock / your planning rate (the rate picked at the top of the page). "high stock \u00b7 low sale \u2192 clear": cover is ${VARIANT_NOTE.highRel}x the product's cover or more (or it has stock but no sale). "low stock \u00b7 high sale \u2192 restock": cover is ${VARIANT_NOTE.lowRel}x the product's cover or less and under ${VARIANT_NOTE.lowDays} days. Otherwise "balanced".`
const CSS = `
.dp-sd{border:1px solid var(--ln);border-radius:12px;overflow:auto;max-height:65vh;background:#fff}
.dp-sd .r{display:grid;align-items:center;gap:0 10px;padding:0 10px;min-height:40px;border-bottom:1px solid #eef2ef;font-size:13px;font-variant-numeric:tabular-nums}
.dp:not(.phone) .dp-sd>.r,.dp:not(.phone) .dp-sd>div>.r{min-width:780px}
.dp:not(.phone) .dp-sd .r>:first-child{position:sticky;left:0;background:inherit;z-index:1}
.dp-sd .r>*{min-width:0}.dp-sd .n{text-align:right}.dp-sd .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp-sd .h{position:sticky;top:0;z-index:3;background:#f8faf9;font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);font-weight:600;padding:0 10px;height:36px;min-height:36px;line-height:1.25}
.dp-sd .h{font-size:11px}.dp-sd .h>:first-child{background:#f8faf9}
.dp-sd .p{background:#fff;cursor:pointer}.dp-sd .p:hover{background:#f4f9f6}.dp-sd .p.on{background:#e9f3ed}
.dp-sdx{background:#fafcfb;border-bottom:1px solid var(--ln);padding:8px 12px 10px 36px}
.dp.phone .dp-sdx{padding:8px 6px 10px}
.dp-sdv{height:320px;overflow:auto;border:1px solid var(--ln);border-radius:8px;background:#fff}
.dp-sdv .r{padding:6px 10px}.dp-sdv .h{padding:5px 10px}
.dp-sdv .r:last-child{border-bottom:0}
.dp:not(.phone) .dp-sd .r.p{min-height:48px}.dp:not(.phone) .dp-sd .h{text-transform:none;letter-spacing:0;font-size:11.5px}
.dp:not(.phone) .dp-sd .r>*:not(:first-child){padding:0}
.dp-sdvh{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.dp.phone .dp-sdvh{display:block}.dp.phone .dp-sdvh .dp-tsearch{margin-top:6px}
`

export default function SlowDeadTab({ d, phone }) {
  const [kind, setKind] = useState('all')
  const [open, setOpen] = useState(() => new Set())
  const [q, setQ] = useState('')
  const [pmore, setPmore] = useState(PAGE)
  const [vq, setVq] = useState({})   // variant search per open product (independent of the product search)
  // r15: days to clear follow the rate the user picked (plan rows -> planning rate); slow / dead thresholds stay sales-based (computed in the build)
  const psum = useMemo(() => planningSummary(d.summary, d.plan), [d.summary, d.plan])
  const roll = useLazyCompute(() => (psum ? slowDeadRollup(psum.skus) : null), [psum])
  const margin = false   // clearance prices are derived from the margin floor, so they are not shown to anyone (privacy rule)
  const skuBy = useMemo(() => new Map((psum?.skus || []).map(s => [s.sku, s])), [psum])
  const rollBy = useMemo(() => new Map((roll?.rows || []).map(r => [r.sku, r])), [roll])
  const view = useMemo(() => {
    if (!roll) return { prods: [], clearRev: 0, clearUnits: 0 }
    let clearRev = 0, clearUnits = 0
    for (const r of roll.rows) if (r.clearance?.price != null && !r.clearance.belowFloor && skuBy.get(r.sku)?.unitCost != null) { clearRev += r.units * r.clearance.price; clearUnits += r.units }
    const prods = []
    for (const p of roll.products) {
      if (kind !== 'all' && p.kind !== kind) continue
      const pr = kind === 'all' ? p.rows : p.rows.filter(r => r.kind === kind)
      if (pr.length) prods.push({ p, pr })
    }
    return { prods, clearRev, clearUnits }
  }, [roll, kind, skuBy])
  const variantsOf = useMemo(() => {
    const by = new Map()
    for (const s of psum?.skus || []) { if (!by.has(s.product)) by.set(s.product, []); by.get(s.product).push(s) }
    return key => sortVariantRows(productVariantRows(by.get(key) || []))
  }, [psum])
  useRegisterExport(d, phone, 'slowdead', () => exportCSV(slowDeadRows(roll, { withClearance: margin }), 'slow_dead_stock.csv'))
  if (!roll) return <><SkelCard rows={1} title={false} /><SkelCard rows={8} /></>
  const shownProds = searchActive(q) ? view.prods.filter(({ p, pr }) => matchSearch(q, p.name, p.category, p.key, pr.map(r => r.sku), variantsOf(p.key).map(s => s.sku))) : view.prods
  const toggle = k => setOpen(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const T = roll.totals
  const pill = k => <Pill color={KIND[k][0]} bg={KIND[k][1]}>{k}</Pill>
  const cols = phone ? 'minmax(0,1fr) 62px 58px' : `minmax(280px,1.5fr) 84px 108px 84px 92px 84px 84px ${margin ? '130px ' : ''}minmax(220px,1.3fr)`
  const vcols = phone ? 'minmax(0,1fr) 62px 58px' : `minmax(150px,1.4fr) 70px 70px 90px 84px 84px ${margin ? '110px ' : ''}minmax(190px,1.6fr)`
  const csv = () => exportCSV(slowDeadRows(roll, { withClearance: margin }), 'slow_dead_stock.csv')
  const head = (c, phoneCols, extra) => (
    <div className="r h" style={{ gridTemplateColumns: c }}>
      {phone ? <>{phoneCols[0]}<span className="n">{phoneCols[1]}</span><span className="n">{phoneCols[2]}</span></> : extra}
    </div>)
  const HP = ['Product', 'Status', 'Stock']
  const clearCell = (c, price) => (c?.price == null ? <span className={c?.belowFloor ? 'dp-warn' : 'dp-mut'}>{c?.belowFloor ? 'Below floor' : '–'}</span> : <b>{price ? pctSigned(c.price / price - 1) : '–'} <span className="dp-mut" style={{ fontWeight: 400 }}>₹{n0(c.price)}</span></b>)

  const variantArea = (p) => {
    const all = variantsOf(p.key), vtxt = vq[p.key] || ''
    const vs = searchActive(vtxt) ? all.filter(s => matchSearch(vtxt, s.sku, s.colour, s.size, p.name, p.category)) : all
    return (
      <div className="dp-sdx">
        <div className="dp-sdvh"><span className="dp-mut" style={{ fontSize: 11.5 }}>{all.length} variant{all.length === 1 ? '' : 's'} · note compares each with its siblings<Info text={NOTE_INFO} /></span>
          <TableSearch value={vtxt} onChange={v => setVq(m => ({ ...m, [p.key]: v }))} shown={vs.length} total={all.length} label={`Search variants of ${p.name}`} placeholder="Search SKU, colour, size" /></div>
        <div className="dp-sdv" role="table" aria-label={`Variants of ${p.name}`}>
          <div className="r h" style={{ gridTemplateColumns: vcols }}>
            {phone ? <><span>SKU / note</span><span>Status</span><span className="n">Stock</span></>
              : <><span>SKU</span><span>Status</span><span className="n">Stock</span><span className="n">Cover</span><span className="n">Last sale</span><span className="n">Last GRN</span>{margin && <span className="n">Clearance</span>}<span>Note</span></>}
          </div>
          {vs.length === 0 && <div className="dp-mut" style={{ padding: 10, fontSize: 12 }}>No variant matches your search.</div>}
          {vs.map(s => {
            const rr = rollBy.get(s.sku), rate = s.rates?.normal || 0
            const note = <span className="t" style={{ color: NOTE_COL[s.note.code] }} title={s.note.text}>{s.note.text}</span>
            if (phone) return (
              <div key={s.sku} className="r" style={{ gridTemplateColumns: vcols }}>
                <span style={{ minWidth: 0 }}><b className="t" style={{ display: 'block' }} title={s.sku}>{s.sku}</b><span style={{ fontSize: 11, display: 'block' }}>{note}</span></span>
                <span>{s.slowDead ? pill(s.slowDead) : <span className="dp-mut">–</span>}</span><span className="n">{n0(s.stock || 0)}</span>
              </div>)
            return (
              <div key={s.sku} className="r" style={{ gridTemplateColumns: vcols }}>
                <b className="t" title={s.sku}>{s.sku}</b>
                <span>{s.slowDead ? pill(s.slowDead) : <span className="dp-mut">–</span>}</span>
                <span className="n">{n0(s.stock || 0)}</span>
                <span className="n">{rate > 0 && s.stock > 0 ? coverText({ coverDays: s.stock / rate, stock: s.stock }) : '–'}</span>
                <span className="n">{s.lastSale ? dateShort(s.lastSale) : '–'}</span>
                <span className="n">{s.lastGrn ? dateShort(s.lastGrn) : '–'}</span>
                {margin && <span className="n">{rr ? clearCell(rr.clearance, rr.priceNow) : '–'}</span>}
                {note}
              </div>)
          })}
        </div>
      </div>)
  }

  return (
    <>
      <VariantCss /><style>{CSS}</style>
      <div className="dp-kpis">
        <Kpi label="Slow-moving" value={`${n0(T.slow.skus)} SKUs`} sub={`${n0(T.slow.units)} units · same rule as Inventory Health`} hint={`${n0(T.slow.units)} units selling slowly`} info={INFO2.sdSlow} />
        <Kpi label="Dead stock" value={`${n0(T.dead.skus)} SKUs`} tone="bad" sub={`${n0(T.dead.units)} units · no sale in 90 days`} hint={`${n0(T.dead.units)} units, no sale in 90 days`} info={INFO2.sdDead} />
        {margin && <Kpi label="Clear with suggested prices" value={`${inrShort(view.clearRev)} revenue`} tone="good" sub={`${n0(view.clearUnits)} units`} info={INFO2.sdClear} />}
        <Kpi label="Not for sale (separate)" value={`${n0(T.notForSale.units)} units`} sub="spare parts, raw materials" hint="spare parts, raw materials" info={INFO2.sdNfs} />
      </div>
      <Card inlineSub title="Slow & dead stock" sub={phone ? 'by product (sub-category) · click a product for its variants' : `· by product · ${n0(shownProds.length)} products · open a product for its slow/dead variants`} info={INFO2.sdSlow}
        ctl={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{!phone && <TableSearch value={q} onChange={setQ} shown={shownProds.length} total={view.prods.length} label="Search products" />}<Seg value={kind} onChange={setKind} label="Filter" options={[['all', 'All'], ['Slow', 'Slow'], ['Dead', 'Dead']]} />
          <button type="button" className="dp-btn" onClick={csv}>{phone ? 'Export' : '⤓ Export'}</button></span>}>
        {phone && <div className="dp-tsearch-row"><TableSearch value={q} onChange={setQ} shown={shownProds.length} total={view.prods.length} label="Search products" /></div>}
        {phone ? (
          <CardList rows={shownProds} keyOf={x => x.p.key} empty={view.prods.length ? 'No product matches your search.' : 'No slow or dead stock in this view.'}
            render={({ p, pr }) => {
              const units = pr.reduce((a, r) => a + r.units, 0)
              return <ProductCard name={cleanName(p.name)} meta={`${p.category} · ${pr.length} slow/dead variant${pr.length > 1 ? 's' : ''}`} chip={pill(p.kind)} onOpen={() => d.openProduct(p.key)}
                boxes={[['Stock', `${n0(units)} units`], ['Cover', p.coverDays != null ? coverText({ coverDays: p.coverDays, stock: units }) : '–'], ['Last sale', p.lastSale ? dateShort(p.lastSale) : '–']]} />
            }} />
        ) : shownProds.length ? (
          <div className="dp-sd dp-flush" role="table">
            {head(cols, HP, <><span>Product</span><span>Status</span><span className="n">Slow / dead variants</span><span className="n">Stock</span><span className="n">Cover<Info text={INFO2.sdCover} /></span><span className="n">Last sale</span><span className="n">Last GRN</span>{margin && <span className="n">Clearance<Info text={INFO2.sdClearPrice} /></span>}<span>Action</span></>)}
            {shownProds.slice(0, phone ? shownProds.length : pmore).map(({ p, pr }) => {
              const isOpen = open.has(p.key)
              const units = pr.reduce((a, r) => a + r.units, 0)
              const priced = pr.filter(r => r.clearance?.price != null && !r.clearance.belowFloor)
              const pu = priced.reduce((a, r) => a + r.units, 0)
              const avgDisc = pu ? priced.reduce((a, r) => a + r.units * (r.clearance.price / (r.priceNow || r.clearance.price) - 1), 0) / pu : null
              const nBelow = pr.filter(r => r.clearance?.belowFloor).length
              const title = (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <button type="button" className="dp-btn" style={{ padding: '0 6px', lineHeight: '18px' }} aria-expanded={isOpen} aria-label={`Toggle variants of ${p.name}`} onClick={e => { e.stopPropagation(); toggle(p.key) }}>{isOpen ? '–' : '+'}</button>
                  <span style={{ minWidth: 0 }}><span className="t" style={{ display: 'block' }} title={p.name}><ProductLink d={d} k={p.key}>{p.name}</ProductLink></span>
                    <span className="dp-mut t" style={{ display: 'block', fontSize: 11 }}>{!phone && <>{p.category} · </>}{phone ? <>{pr.length} slow/dead variant{pr.length > 1 ? 's' : ''}</> : null}{phone && margin && avgDisc != null && <> · clear <b>{pctSigned(avgDisc)}</b></>}</span></span>
                </span>)
              return (
                <div key={p.key}>
                  <div className={`r p${isOpen ? ' on' : ''}`} style={{ gridTemplateColumns: cols }} onClick={() => toggle(p.key)}>
                    {title}<span>{pill(p.kind)}</span>{!phone && <span className="n">{n0(pr.length)}</span>}<span className="n"><b>{n0(units)}</b></span>
                    {!phone && <>
                      <span className="n">{p.coverDays != null ? coverText({ coverDays: p.coverDays, stock: units }) : '–'}</span>
                      <span className="n">{p.lastSale ? dateShort(p.lastSale) : '–'}</span>
                      <span className="n">{p.lastGrn ? dateShort(p.lastGrn) : '–'}</span>
                      {margin && <span className="n">{avgDisc != null ? <b>{pctSigned(avgDisc)} <span className="dp-mut" style={{ fontWeight: 400 }}>avg</span></b> : nBelow ? <span className="dp-warn">Below floor</span> : '–'}</span>}
                      <span className="t" style={{ color: '#46514b' }} title={ACTION_INFO}>{suggestedAction(p, units)}</span></>}
                  </div>
                  {isOpen && variantArea(p)}
                </div>)
            })}
          </div>
        ) : <div className="dp-mut">{view.prods.length ? 'No product matches your search.' : 'No slow or dead stock in this view.'}</div>}
        {!phone && shownProds.length > 0 && <TableFoot shown={Math.min(pmore, shownProds.length)} total={shownProds.length} onMore={() => setPmore(m => m + PAGE)} />}
        <div className="dp-mut" style={{ fontSize: 11.5, marginTop: 8 }}>{margin && 'Clearance prices respect the CM1 floor. '}Not-for-sale items are excluded.</div>
      </Card>
    </>
  )
}
