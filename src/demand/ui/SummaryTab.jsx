// View 1: Summary (management). KPIs, health matrix, top critical products, why sales are below normal.
import { useMemo, useState } from 'react'
import { summaryKpis, healthMatrix, topCritical, coverText, backlogText, skuLabel } from '../index.js'
import { stockNote } from './diveHelpers.js'
import { Card, Kpi, TableSearch, ProductLink, SourceChip, cleanName, inrShort, n0, dateShort, Info, OrderByText } from './kit.jsx'
import { KPI_INFO } from './infoText.js'
import { investigateRows, INVESTIGATE_TEXT } from '../investigate.js'
import { searchFilter, productFields } from './plannerModel.js'
import { marketingTileText, MARKETING_TILE_INFO, monthLabel } from './marketingLink.js'

// marketingSummary() lives in ../marketing.js (maths agent). Loaded if present so this tab still builds before it lands.
const MK = Object.values(import.meta.glob('../marketing.js', { eager: true }))[0] || {}

const BOX = { critical: ['#fbeceb', '#b5483b'], watch: ['#fbf1e1', '#b4590f'], healthy: ['#e4f1e9', '#1f5a3d'], fallenStar: ['#fbeee4', '#a8602f'], stable: ['#eef2ef', '#33423a'], overstock: ['#e9edf0', '#52606a'] }
const TO_ORDER_INFO = 'Order quantity for every SKU whose status is Critical, Overdue or Order now. Order qty = rate x (lead time + review + safety days) - available, rounded up to the carton.'
const OVERSTOCK_INFO = 'Units above the cover limit (180 days for imports, 120 for others), for SKUs over that limit.'
const HINT = { critical: 'falling cover · rising demand', watch: 'low cover · steady demand', healthy: 'cover in range', fallenStar: 'in stock · demand dropped >40%', stable: 'steady demand · good cover', overstock: '>180 d import · >120 d other' }

// "To order now" valued at current selling price (asp), never cost. Same SKU set as summaryKpis().toOrderNow.
// eslint-disable-next-line react-refresh/only-export-components
export function orderNowSalesValue(rows) {
  return (rows || []).filter(r => !r.notForSale && (r.status === 'Critical' || r.status === 'Overdue' || r.status === 'Order now') && r.orderQty > 0)
    .reduce((a, r) => a + (r.orderQty || 0) * (r.asp ?? r.priceNow ?? 0), 0)
}

function WhyBar({ label, sub, v, max, color }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><b>{label}</b><b>{inrShort(v)}</b></div>
      <div className="dp-bar" style={{ margin: '4px 0' }}><i style={{ width: `${max > 0 ? Math.max(2, (v / max) * 100) : 0}%`, background: color }} /></div>
      <div className="dp-mut" style={{ fontSize: 11.5 }}>{sub}</div>
    </div>
  )
}

export default function SummaryTab({ d, phone, marketing }) {
  const { plan, products, summary, today } = d
  const k = useMemo(() => summaryKpis(plan, products, summary, today), [plan, products, summary, today])
  const matrix = useMemo(() => healthMatrix(products), [products])
  const [q, setQ] = useState('')
  const allCrit = useMemo(() => topCritical(products, 100000, today), [products, today])
  const prodByKey = useMemo(() => new Map(products.map(p => [p.key, p])), [products])
  // Not searching: the top 5 (3 on phone). Searching: every critical product that matches.
  const top = useMemo(() => (q.trim() ? searchFilter(allCrit, q, t => productFields(prodByKey.get(t.key) || { name: t.name, rows: [] })) : allCrit.slice(0, phone ? 3 : 5)), [allCrit, prodByKey, q, phone])
  const fallen = useMemo(() => {
    const list = products.filter(p => p.bucket === 'fallenStar')
    const ex = list.map(p => p.rows.find(r => r.lifecycle === 'Fallen star')).filter(Boolean)[0]
    const s = ex && summary.skus.find(x => x.sku === ex.sku)
    return { n: list.length, ex, s }
  }, [products, summary])
  const why = k.whyBelowNormal
  const wmax = Math.max(why.supply, why.demand, why.both, 1)
  const open = bucket => { d.setPlannerFilter({ bucket }); d.goTab('planner') }
  const margin = !!d.access?.margin
  const orderNowValue = useMemo(() => (margin ? orderNowSalesValue(plan.rows) : null), [plan, margin])
  const investigateN = useMemo(() => investigateRows(summary.skus).length, [summary])   // r17: always the live rule (payload n was built with the old 1/day floor)
  const poSuspectN = useMemo(() => plan.rows.filter(r => r.poSuspect && !r.notForSale).length, [plan])
  const mk = marketing ?? d.marketing ?? d.controls?.marketing
  const ms = useMemo(() => {
    if (!mk || typeof MK.marketingSummary !== 'function') return { pushed: 0, needMoreStock: 0 }
    try { return MK.marketingSummary(summary, plan.rows, { month: mk.month, entries: mk.entries || {}, today }) || { pushed: 0, needMoreStock: 0 } } catch { return { pushed: 0, needMoreStock: 0 } }
  }, [mk, summary, plan, today])
  const tile = marketingTileText(ms)
  const goMarketing = () => d.goTab('marketing')
  return (
    <>
      <div className="dp-kpis">
        <Kpi tone="bad" label="Critical now" value={phone ? n0(k.criticalCount) : `${n0(k.criticalCount)} products`} sub="run out before new stock can arrive" hint="products that run out before new stock can arrive" info={KPI_INFO.criticalNow} onClick={() => open('critical')} />
        {!d.access?.marketingOnly && <Kpi tone="warn" label="Investigate" value={phone ? n0(investigateN) : `${n0(investigateN)} SKUs`} sub="in stock, selling far below usual" hint="in stock on 20+ of the last 30 days but Now is under 10% of the 12-month Best" info={INVESTIGATE_TEXT + '. SKU in stock on at least 20 of the last 30 days, Now under 10% of its 12-month Best (Best at least 1 unit/day).'} />}
        <Kpi tone="bad" label={phone ? '₹ lost in gap' : '₹ lost in stock-out gap'} value={inrShort(k.gapLossTotal)} sub={`${n0(k.overdueCount)} Overdue SKUs · ${inrShort(k.salesAtRisk30)} at risk`} subTitle={`${n0(k.overdueCount)} Overdue SKUs · ${inrShort(k.salesAtRisk30)} at risk in the next 30 days`} hint="sales missed while out of stock, if ordered today" info={KPI_INFO.overdue} />
        <Kpi label={phone ? 'Lost to stock-outs · last 90 days' : 'Lost to stock-outs 90 d'} value={inrShort(k.lostToStockouts90)} sub="supply-limited sales" hint="sales missed in the last 90 days while out of stock" info={KPI_INFO.lost90 + stockNote(summary, 'lost')} />
        <Kpi tone="warn" label="To order now" value={margin ? `${inrShort(orderNowValue)}` : `${n0(k.toOrderNow.units)} units`} sub={margin ? `${n0(k.toOrderNow.units)} units · ${n0(k.toOrderNow.skus)} SKUs · at selling price` : `${n0(k.toOrderNow.skus)} SKUs to order now`} hint={margin ? `${n0(k.toOrderNow.units)} units across ${n0(k.toOrderNow.skus)} SKUs · est. at selling price` : `${n0(k.toOrderNow.skus)} SKUs to order now`} info={phone ? TO_ORDER_INFO : KPI_INFO.toOrderNow} />
        <Kpi label="Overstock" value={`${n0(k.overstock.units)} units`} sub={`${n0(k.overstock.count)} SKUs over cover limit`} subTitle={`${n0(k.overstock.count)} SKUs over the cover limit: 180 days for imports, 120 days for other sources`} hint={`${n0(k.overstock.count)} SKUs over the cover limit (180 d import, 120 d other)`} info={phone ? OVERSTOCK_INFO : KPI_INFO.overstock} />
      </div>
      <div className="dp-card dp-strip" role="button" tabIndex={0} data-testid="mk-summary-tile" onClick={goMarketing} onKeyDown={e => { if (e.key === 'Enter') goMarketing() }}
        style={tile.empty && !phone
          ? { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer', padding: '0 16px', height: 44, borderRadius: 12 }
          : { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer', padding: '12px 16px', flexWrap: 'wrap' }}>
        {tile.empty && !phone
          ? <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <b>Marketing plan</b><Info text={MARKETING_TILE_INFO} label="About Marketing plan" />
            <span className="dp-mut" style={{ marginLeft: 10 }}>{mk?.month ? `${monthLabel(mk.month)} · ` : ''}Marketing plan: no marketing plan entered yet</span>
          </span>
          : <span>
            <b>Marketing plan</b><Info text={MARKETING_TILE_INFO} label="About Marketing plan" />
            <span className="dp-mut" style={{ marginLeft: 10, fontSize: 12.5 }}>{mk?.month ? monthLabel(mk.month) : ''}</span>
            <br />
            {tile.empty
              ? <span className="dp-mut">Marketing plan: no marketing plan entered yet</span>
              : <span>{tile.text}{ms.needMoreStock > 0 && <b className="dp-bad"> ⚠</b>}</span>}
          </span>}
        <span className="dp-link dp-good" style={{ whiteSpace: 'nowrap' }}>Open Marketing plan →</span>
      </div>
      <div className="dp-grid dp-g3">
        <Card title="Health matrix" sub={phone ? undefined : 'products by stock cover and demand trend'} info={KPI_INFO.healthMatrix}>
          {phone ? <div className="dp-hm" data-testid="dp-health">{matrix.map(m => { const [bg, fg] = BOX[m.bucket] || BOX.stable; return <button key={m.bucket} type="button" style={{ background: bg }} onClick={() => open(m.bucket)}><span className="l" style={{ color: fg }}>{m.label}</span><span className="c" style={{ color: fg }}>{n0(m.count)}</span></button> })}</div> : <div className="dp-hmb">
            {matrix.map(m => {
              const [bg, fg] = BOX[m.bucket] || BOX.stable
              return (
                <button key={m.bucket} type="button" data-bucket={m.bucket} onClick={() => open(m.bucket)} style={{ background: bg }}>
                  <span className="t" style={{ color: fg }}>{m.label}</span>
                  <span className="c" style={{ color: fg }}>{n0(m.count)}</span>
                  <span className="h">{HINT[m.bucket] || m.hint}</span>
                </button>
              )
            })}
          </div>}
          <div className="dp-mut dp-pin" style={{ fontSize: 11.5, marginTop: 8 }}>{phone ? 'Tap a box to see those products' : 'Click a box to open those products in the Order planner.'}</div>
        </Card>
        <Card title="Top critical products" sub={phone ? undefined : 'ranked by ₹ lost in the stock-out gap'} ctl={<button type="button" className="dp-link dp-good" style={{ whiteSpace: 'nowrap' }} onClick={() => d.goTab('critical')}>All {k.criticalCount} →</button>} info={KPI_INFO.topCritical}>
          {!phone && <div className="dp-tsearch-row dp-tsfull"><TableSearch value={q} onChange={setQ} shown={top.length} total={allCrit.length} label="Search top critical products" placeholder="Search SKU, product, category" /></div>}
          {phone && <div className="dp-tsearch-row"><TableSearch value={q} onChange={setQ} shown={top.length} total={allCrit.length} label="Search top critical products" /></div>}
          {top.length === 0 && <div className="dp-mut">{q.trim() ? 'No critical product matches.' : 'No critical products.'}</div>}
          {phone && <div className="dp-pcl">{top.map(t => (
            <div key={t.key} className="dp-tc" role="button" tabIndex={0} onClick={() => d.openProduct(t.key)} onKeyDown={e => { if (e.key === 'Enter') d.openProduct(t.key) }}>
              <div style={{ minWidth: 0 }}>
                <div className="n">{cleanName(t.name)} <SourceChip source={t.source} /></div>
                <div className="m">{t.effectivelyOos ? 'effectively out of stock' : t.gapDays > 0 ? `out of stock ${n0(t.gapDays)} days before new stock arrives` : `runs out ${dateShort(t.runsOutDate)}`}</div>
              </div>
              <div className="r"><b>{inrShort(t.gapLoss)}</b><span>lost in gap ›</span></div>
            </div>))}</div>}
          {!phone && <div className="dp-list dp-tight dp-toplist">
            {top.map(t => (
              <div key={t.key} className="dp-li">
                <div style={{ minWidth: 0 }}>
                  <div className="n" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><ProductLink d={d} k={t.key}>{t.name}</ProductLink></div>
                  <div className="m"><SourceChip source={t.source} /> · {t.effectivelyOos ? 'effectively out of stock' : `runs out ${dateShort(t.runsOutDate)}`} · cover {coverText(t)}{backlogText(t) && ` · ${backlogText(t)}`} · <OrderByText date={t.orderBy} today={d.today} overdue={t.overdue} /></div>
                </div>
                <div className="dp-tv" title="Lost in the gap: sales missed in the days without stock if ordered today"><b className="dp-neutral">{inrShort(t.gapLoss)}</b><span>gap {n0(t.gapDays)} d</span></div>
              </div>
            ))}
          </div>}
        </Card>
        <Card title="Why sales are below normal" sub="last 30 days" info={KPI_INFO.whyBelow}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-around', gap: 8 }}>
          <WhyBar label="Supply-limited" sub="no stock, or stock in the wrong warehouse → Supply team" v={why.supply} max={wmax} color="#b5483b" />
          <WhyBar label="Demand-limited" sub="in stock but selling below normal → Marketing / Category" v={why.demand} max={wmax} color={phone ? '#d4a017' : '#5e9a78'} />
          <WhyBar label="Both" sub="short on stock and demand" v={why.both} max={wmax} color="#76807b" />
          </div>
          <div className="dp-note dp-pin" style={{ marginTop: 12 }}>
            {fallen.n} “fallen star{fallen.n === 1 ? '' : 's'}” {fallen.n === 1 ? 'is' : 'are'} in stock but selling 40%+ below normal{fallen.ex && fallen.s ? `, e.g. ${skuLabel(fallen.ex)} (now ${(fallen.s.rates.now ?? 0).toFixed(1)}/day, normal ${(fallen.s.rates.normal ?? 0).toFixed(1)}).` : '.'} Not a stock problem: they need a push.
          </div>
        </Card>
      </div>
      {(summary.warnings?.length > 0 || poSuspectN > 0) && (phone ? (
        <div className="dp-mut" style={{ fontSize: 11.5, display: 'grid', gap: 4 }}>
          {poSuspectN > 0 && <div><Info text={KPI_INFO.poSuspect} label="About suspect PO quantity" /> {n0(poSuspectN)} SKU{poSuspectN > 1 ? 's have' : ' has'} a suspect PO quantity (left out of Available).</div>}
          {summary.warnings?.length > 0 && <div><Info text={summary.warnings.join(' · ')} label="Data notes" /> {summary.warnings.length} data note{summary.warnings.length > 1 ? 's' : ''}: {summary.warnings[0]}</div>}
        </div>
      ) : (
        <div className="dp-mut dp-dnotes" data-testid="dp-datanotes">
          <Info text={[...(poSuspectN > 0 ? [KPI_INFO.poSuspect] : []), ...(summary.warnings || [])].join(' · ')} label="Data notes" />
          {summary.warnings?.length > 0 && <> {summary.warnings.length} data note{summary.warnings.length > 1 ? 's' : ''}</>}
          {poSuspectN > 0 && <>{summary.warnings?.length > 0 ? ' · ' : ' '}{n0(poSuspectN)} SKU{poSuspectN > 1 ? 's have' : ' has'} a suspect PO quantity (left out of Available)</>}
        </div>
      ))}
    </>
  )
}
