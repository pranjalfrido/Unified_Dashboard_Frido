import { useMemo, useState } from 'react'
import { fmt, fmtUnit, fmtN } from '../../utils.js'
import { SEG_META } from '../customerDefs.js'
import { Card, Delta, Seg, Tile, Group, SplitBox, Stands, Legend, XChart, HBars, Tiles, Info, G } from './intelKit.jsx'
import { Hero } from './IntelTabsA.jsx'
import { axisInr, axisNum, rangeLabel, dayLabel, crossModel, discountModel, rfmModel, buildSeries, autoGran, AT_RISK } from './intelModel.js'
import IntelActions from './IntelActions.jsx'
import { insightsFor } from './intelInsights.js'
import { GranSeg } from './intelKit.jsx'

const Lk = v => (v >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : fmtN(Math.round(v)))
const lifetime = <span className="xu-delta nu">lifetime</span>

export function Behaviour({ ctx, onExport }) {
  const { data, end, start } = ctx
  const pb = data.purchaseBehaviorKpis || {}, basket = data.basketComposition || {}
  const [view, setView] = useState('lift')
  const [grain, setGrain] = useState('Category')
  const isSub = grain === 'Sub-category'
  const cm = useMemo(() => crossModel(data, isSub), [data, isSub])
  const stands = useMemo(() => insightsFor('purchase', ctx), [ctx])
  const cl = rangeLabel(start, end)
  const asOf = dayLabel(end)
  const due = data.repurchaseDue || [], cyc = data.repurchaseCycleByCategory || []
  const cycOf = Object.fromEntries(cyc.map(r => [r.category, r.medianDays]))
  const dueRows = [...due].sort((a, b) => b.dueCustomers - a.dueCustomers)
  const dueTot = due.reduce((s, r) => s + (r.dueCustomers || 0), 0)
  const maxDue = Math.max(1, ...due.map(r => r.dueCustomers || 0)), maxCyc = Math.max(1, ...dueRows.map(r => r.medianDays))
  const fastest = [...due].sort((a, b) => a.medianDays - b.medianDays).slice(0, 2)
  const d2 = data.daysToSecondPurchase || []
  const d2Tot = d2.reduce((s, r) => s + (r.customers || 0), 0)
  const w30 = d2.filter(r => ['0-7d', '8-30d'].includes(r.bucket)).reduce((s, r) => s + (r.customers || 0), 0)
  const of = data.orderFreqDist || []
  const ofTot = of.reduce((s, r) => s + (r.customers || 0), 0)
  const ordLbl = v => (v === '1' ? '1st time' : v === '2' ? '2nd time' : v === '3' ? '3rd time' : v === '6+' ? '6th+ time' : `${v}th time`)
  const aov = data.aovByOrderNumber || []
  const aovGrowth = aov.length > 1 && aov[0].aov > 0 ? (aov.at(-1).aov - aov[0].aov) / aov[0].aov * 100 : null
  const oneTime = ofTot > 0 ? (of.find(r => r.orderCount === '1')?.customers || 0) / ofTot * 100 : null
  const single = basket.totalOrders > 0 ? basket.singleCatOrders / basket.totalOrders * 100 : 0
  const cell = (f, s) => {
    const cnt = cm.count[f]?.[s] || 0, lv = cm.lift(f, s), rv = cm.rate(f, s)
    if (f === s) return { cls: 'dg', t: view === 'lift' ? (lv != null && cnt >= 5 ? `${lv}x` : '') : view === 'rate' ? (rv > 0 ? `${rv}%` : '') : cnt > 0 ? fmtN(cnt) : '', title: `${f} → ${s}\nSame category: greyed, not in the colour scale` }
    let a, t
    if (view === 'lift') { t = lv != null && cnt >= 5 ? `${lv}x` : ''; a = lv == null ? 0 : lv >= 3 ? 0.9 : lv >= 2 ? 0.65 : lv >= 1.5 ? 0.4 : lv >= 1 ? 0.15 : 0 }
    else if (view === 'rate') { t = rv > 0 ? `${rv}%` : ''; a = rv > 0 ? Math.min(rv / 30, 0.9) : 0 }
    else { t = cnt > 0 ? fmtN(cnt) : ''; a = cnt > 0 ? Math.min(cnt / cm.maxCnt * 0.85 + 0.05, 0.95) : 0 }
    return { bg: a ? `rgba(31,90,61,${a.toFixed(2)})` : undefined, dark: a > 0.5, t, title: `${f} → ${s}\nCustomers: ${fmtN(cnt)}\nRate: ${rv}%\nLift: ${lv != null ? lv + 'x' : 'n/a'}` }
  }
  return (
    <>
      <Hero label="Repeat purchase rate" info="Lifetime repeaters ÷ all D2C customers up to the end date. Not the same as the period's returning share (Overview) or repeat revenue %." value={pb.repeatRate != null ? `${pb.repeatRate}%` : '—'} delta={lifetime}
        ctx={`${fmtN(pb.repeatCustomers || 0)} of ${fmtN(pb.totalCustomers || 0)} D2C customers have ordered more than once (to ${asOf})`}
        split={basket.totalOrders > 0 ? <SplitBox title={`Orders · ${cl}`} total={fmtN(basket.totalOrders)} rows={[{ label: 'Single category', value: basket.singleCatOrders, color: G.g }, { label: 'Multi-category', value: basket.multiCatOrders, color: G.g4 }]} /> : null}
        groups={<Group title="Buying habits" n={4}>
          <Tile label="Avg orders / customer" info="Lifetime orders ÷ customers, to the end date." value={pb.avgOrdersPerCustomer ? pb.avgOrdersPerCustomer.toFixed(2) : '—'} delta={lifetime} sub="to the end date" />
          <Tile label="Days between orders" info="Average gap between a customer's consecutive orders." value={pb.avgDaysBetweenOrders ? `${pb.avgDaysBetweenOrders}d` : '—'} delta={lifetime} sub="average gap" />
          <Tile label="Multi-category customers" info="Customers who ever bought from 2 or more categories." value={pb.multiCatRate != null ? `${pb.multiCatRate}%` : '—'} delta={lifetime} sub={`${fmtN(pb.multiCatCustomers || 0)} bought 2+ categories`} />
          <Tile label="Categories / order" info="Average distinct categories in an order, this period." value={basket.avgCategoriesPerOrder ? basket.avgCategoriesPerOrder.toFixed(2) : '—'} delta={<span className="xu-delta nu">this period</span>} sub={`${basket.avgItemsPerOrder ? basket.avgItemsPerOrder.toFixed(1) : '—'} items per order`} />
        </Group>} />
      <Stands lines={stands} sub={`lifetime to ${asOf} unless marked`} />
      <IntelActions ctx={ctx} tab="purchase" />
      <Card title="Cross-sell affinity" sub="first purchase → second purchase · lift over chance" ctl={<><Seg value={view} onChange={setView} options={[['lift', 'Lift'], ['rate', 'Rate %'], ['count', 'Count']]} /><Seg value={grain} onChange={setGrain} options={[['Category', 'Category'], ['Sub-category', 'Sub-category']]} /></>}>
        <div className="xu-xsw0"><div className="xu-xsw">
          <div style={{ overflowX: 'auto' }}>
            <table className="xu-hm">
              <thead><tr><th className="lbl" style={{ verticalAlign: 'bottom' }}>First → then</th>{cm.cols.map(s => <th key={s} className="xu-rot" title={s}><span>{s}</span></th>)}</tr></thead>
              <tbody>
                {cm.rows.map(f => (
                  <tr key={f}>
                    <td className="lbl" style={{ whiteSpace: 'nowrap' }}>{f}</td>
                    {cm.cols.map(s => { const c = cell(f, s); return <td key={s} className={c.cls} title={c.title} style={{ background: c.bg, color: c.dark ? '#fff' : undefined }}>{c.t}</td> })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="xu-t5">
            <div className="xu-t5h">Best bundle candidates</div>
            {cm.top5.map((x, i) => <div key={i}><b>{x.f} → {x.s}</b><span>{x.lift}x lift · {fmtN(x.count)} customers</span></div>)}
            <span className="xu-note">Same-category repeats (the diagonal) are greyed and left out.</span>
          </div>
        </div></div>
      </Card>
      {dueRows.length > 0 && (
        <Card title="Repurchase cycle and due" sub={`median days to buy the same category again · customers whose last order is 1–2x that cycle ago, as of ${asOf}`} ctl={<button type="button" className="xu-btn" onClick={() => onExport('due')}>↓ Export</button>}>
          <div className="xu-note" style={{ marginBottom: 10 }}>{fastest.length > 0 && <>Fastest cycle <b>{fastest.map(r => `${r.category} ${r.medianDays}d`).join(' · ')}</b> · </>}Most due now <b>{dueRows.slice(0, 3).map(r => `${r.category} ${fmtN(r.dueCustomers)}`).join(' · ')}</b></div>
          <table className="xu-tbl">
            <thead><tr><th>Category</th><th>Median cycle</th><th className="r">Due window</th><th>Due now</th><th className="r">Buyers</th><th className="r">Of buyers</th></tr></thead>
            <tbody>
              {dueRows.map(r => {
                const med = r.medianDays, other = cycOf[r.category]
                return (
                  <tr key={r.category}>
                    <td><b>{r.category}</b></td>
                    <td style={{ width: '24%' }}><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="xu-hbar" style={{ flex: 1 }}><i style={{ width: `${med / maxCyc * 100}%`, background: G.g3 }} /></span><b style={{ minWidth: 40 }}>{med}d</b>{other != null && other !== med ? <Info text={`The due window below is exactly 1–2x this median (${med} days). The category-cycle table, which counts every repeat buyer of ${r.category}, gives a median of ${other} days.`} label={`About ${r.category} median cycle`} /> : <Info text={`The due window below is exactly 1–2x this median (${med} days).`} label={`About ${r.category} median cycle`} />}</span></td>
                    <td className="r">{r.medianDays}–{r.medianDays * 2}d</td>
                    <td style={{ width: '34%' }}><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="xu-hbar" style={{ flex: 1 }}><i style={{ width: `${r.dueCustomers / maxDue * 100}%` }} /></span><b style={{ minWidth: 64, textAlign: 'right' }}>{fmtN(r.dueCustomers)}</b></span></td>
                    <td className="r xu-mu">{fmtN(r.customers || 0)}</td>
                    <td className="r xu-mu">{r.customers > 0 ? `${(r.dueCustomers / r.customers * 100).toFixed(1)}%` : '—'}</td>
                  </tr>
                )
              })}
              <tr className="tot"><td>Total</td><td /><td /><td><b style={{ marginLeft: 'auto', display: 'block', textAlign: 'right', paddingRight: 8 }}>{fmtN(dueTot)}</b></td><td /><td /></tr>
            </tbody>
          </table>
          <div className="xu-note" style={{ marginTop: 8 }}>A customer can be due in more than one category. Median cycle is the median the due window is built on (window = 1–2x the cycle); where the category-cycle table gives a different median, it is in the ⓘ.</div>
        </Card>
      )}
      <div className="xu-g3">
        <Card title="Days to 2nd purchase" sub="repeat customers">
          {d2Tot > 0 && <div className="xu-call"><b>Quick</b> {(w30 / d2Tot * 100).toFixed(0)}% within 30 days</div>}
          <XChart data={d2.map(r => ({ ...r, label: r.bucket }))} bars={[{ key: 'customers', name: 'Customers', color: G.g, valFmt: axisNum, max: 38 }]} leftFmt={axisNum} tipFmt={(v, n) => [fmtN(v), n]} height={200} />
        </Card>
        <Card title="Orders per customer" sub="lifetime">
          {oneTime != null && <div className="xu-call bad"><b>One-time</b> {oneTime.toFixed(1)}% of customers</div>}
          <XChart data={of.map(r => ({ ...r, label: ordLbl(r.orderCount) }))} bars={[{ key: 'customers', name: 'Customers', color: G.g, valFmt: axisNum, max: 38 }]} leftFmt={axisNum} tipFmt={(v, n) => [fmtN(v), n]} height={200} />
        </Card>
        <Card title="AOV by order number" sub="ex GST">
          {aovGrowth != null && <div className="xu-call"><b>Growth</b> {aovGrowth >= 0 ? '+' : ''}{aovGrowth.toFixed(1)}% by the {aov.at(-1).orderLabel} order</div>}
          <XChart data={aov.map(r => ({ ...r, label: r.orderLabel }))} bars={[{ key: 'aov', name: 'AOV (ex GST)', color: G.g, valFmt: axisInr, max: 38 }]} leftFmt={axisInr} tipFmt={(v, n) => [fmt(v), n]} height={200} />
        </Card>
      </div>
      <div className="xu-g2">
        {basket.totalOrders > 0 && (
          <Card title="Basket composition" sub={`${fmtN(basket.totalOrders)} orders · ${cl}`}>
            <SplitBox title="Orders" total={`${(100 - single).toFixed(1)}% multi`} rows={[{ label: 'Single category', value: basket.singleCatOrders, color: G.g }, { label: 'Multi-category', value: basket.multiCatOrders, color: G.g4 }]} />
            <Tiles items={[{ label: 'Categories / order', value: basket.avgCategoriesPerOrder?.toFixed(2) || '—' }, { label: 'SKUs / order', value: basket.avgSkusPerOrder?.toFixed(2) || '—' }, { label: 'Items / order', value: basket.avgItemsPerOrder?.toFixed(1) || '—' }]} />
          </Card>
        )}
        {pb.totalCustomers > 0 && (
          <Card title="Cross-category customers" sub="bought 2+ categories, lifetime">
            <SplitBox title="Customers" total={`${pb.multiCatRate}%`} rows={[{ label: 'Single category', value: pb.totalCustomers - pb.multiCatCustomers, color: G.g4, text: `${(100 - pb.multiCatRate).toFixed(1)}%` }, { label: 'Multi-category', value: pb.multiCatCustomers, color: G.g, text: `${pb.multiCatRate}%` }]} />
            <Tiles items={[{ label: 'Days between orders', value: pb.avgDaysBetweenOrders ? `${pb.avgDaysBetweenOrders}d` : '—' }, { label: 'Orders / customer', value: pb.avgOrdersPerCustomer != null ? `${(+pb.avgOrdersPerCustomer).toFixed(1)}` : '—' }, { label: 'Repeat rate', value: pb.repeatRate != null ? `${pb.repeatRate}%` : '—' }]} />
          </Card>
        )}
      </div>
      <div className="xu-card xu-dst"><span><b>Basket</b>the selected period ({cl})</span><span className="m">Cross-sell, repurchase and frequency are lifetime to the end date</span></div>
    </>
  )
}

const ACTION_GROUP = a => (AT_RISK.has(a) ? 'win' : a === 'REVIEW' ? 'review' : 'grow')

export function Segments({ ctx }) {
  const { data, end } = ctx
  const m = useMemo(() => rfmModel(data.rfm, data.inactivity), [data.rfm, data.inactivity])
  const stands = useMemo(() => insightsFor('rfm', ctx), [ctx])
  const asOf = dayLabel(end)
  const grp = { win: 0, review: 0, grow: 0 }
  data.rfm.forEach(r => { grp[ACTION_GROUP((SEG_META[r.segment] || { action: 'REVIEW' }).action)] += r.customers || 0 })
  const colL = ['Recent', 'Mid recency', 'Long ago'], rowL = ['Frequent', 'Mid frequency', 'Rare']
  const emptyWhy = [['', '', 'Frequent buyers rarely go long ago.'], ['', 'Mid-frequency buyers with mid recency usually move to loyal or hibernating.', 'Mid-frequency buyers long gone are reclassified.'], ['Rare buyers who bought recently are grouped as Recent Users.', '', '']]
  const freq = data.freqDist || [], mon = data.monetaryDist || [], ina = data.inactivity || []
  const inaTot = ina.reduce((s, r) => s + (r.customers || 0), 0)
  const hib = data.rfm.find(r => r.segment === 'Hibernating')
  const rules = [['R ≥ 4 and F ≥ 4', 'Champions'], ['R ≥ 3 and F ≥ 3', 'Loyal Customers'], ['R ≥ 4 and F ≤ 2', 'Recent Users'], ['R ≥ 3 and M ≥ 3', 'Potential Loyalists'], ['R ≤ 2 and F ≥ 3', 'Cannot Lose Them'], ['R ≤ 2 and F ≥ 2', 'Hibernating'], ['R = 3 (low frequency, under ₹2,000)', 'About To Sleep'], ['Spend ≥ ₹5,000', 'Others'], ['Everything else', 'Hibernating']]
  const rulesInfo = <span>Segments come from R, F and M scores, in this order (first match wins): {rules.map(([a, b]) => `${a} → ${b}`).join(' · ')}. All eight segments in the data are listed.</span>
  const scoreInfo = <span>R = days since last order: ≤30d 5, 31–60 4, 61–90 3, 91–180 2, 180+ 1. F = orders in the last 12 months: 5+ 5, 4 4, 3 3, 2 2, 1 1. M = spend ex GST in the last 12 months: ≥ ₹10K 5, ₹5–10K 4, ₹2–5K 3, ₹1–2K 2, under ₹1K 1.</span>
  return (
    <>
      <Hero label="Customers analysed" info={`D2C customers with an order in the 12 months to ${asOf}, one-time buyers included. All RFM segments add up to this.`} value={Lk(m.totalCust)} delta={<span className="xu-delta nu">12 months</span>}
        ctx={`${fmtN(m.totalCust)} D2C customers with an order in the last 12 months to ${asOf}`}
        split={<SplitBox title="Customers by action" total={Lk(m.totalCust)} rows={[{ label: 'Win-back', value: grp.win, color: G.bad }, { label: 'Review', value: grp.review, color: G.g4 }, { label: 'Grow', value: grp.grow, color: G.g }]} />}
        groups={<Group n={4}>
          <Tile label="Revenue at risk" info={`Revenue of every win-back segment (${data.rfm.filter(r => AT_RISK.has((SEG_META[r.segment] || {}).action)).map(r => r.segment).join(', ')}), over the last 12 months.`} value={fmt(m.atRiskRev)} sub={`${m.atRiskSegs.length} win-back segments`} />
          <Tile label="Healthy base revenue" info="Revenue of Champions and Loyal Customers, over the last 12 months." value={fmt(m.healthyRev)} sub="Champions + Loyal" />
          <Tile label="Revenue, last 12 months" info="Revenue of all segments combined over the 12-month RFM window (not lifetime)." value={fmt(m.totalRev)} sub="all segments" />
          <Tile label="Win-back customers" info="Customers in the win-back segments." value={Lk(m.atRiskCust)} sub={m.totalCust ? `${(m.atRiskCust / m.totalCust * 100).toFixed(1)}% of the base` : ''} />
        </Group>} />
      <Stands lines={stands} sub={`12 months to ${asOf}`} />
      <IntelActions ctx={ctx} tab="rfm" />
      <div className="xu-g2">
        <Card title="RFM segments" sub={`${m.sorted.length} segments, by revenue`} info={rulesInfo}>
          <div className="xu-sg">
            <div className="xu-sgr xu-sgh"><span>Segment</span><span /><span className="r">Customers</span><span className="r">Revenue</span><span className="r">Share</span><span>Action</span></div>
            {m.sorted.map(seg => {
              const meta = SEG_META[seg.segment] || { action: 'REVIEW' }
              const tone = AT_RISK.has(meta.action) ? 'bad' : ['REWARD VIP', 'UPSELL', 'NURTURE', 'NUDGE 2ND ORDER'].includes(meta.action) ? 'good' : ''
              return (
                <div className="xu-sgr" key={seg.segment}>
                  <span className="xu-sgn" title={meta.desc}>{seg.segment}<Info text={meta.tooltip || meta.desc} label={`About ${seg.segment}`} /></span>
                  <span className="xu-hbar"><i style={{ width: `${(seg.totalRevenue || 0) / m.maxRev * 100}%` }} /></span>
                  <span className="r">{Lk(seg.customers || 0)}</span><span className="r"><b>{fmt(seg.totalRevenue || 0)}</b></span><span className="r xu-mu">{m.totalRev > 0 ? ((seg.totalRevenue || 0) / m.totalRev * 100).toFixed(1) : 0}%</span>
                  <span className={`xu-ac ${tone}`}>{meta.action}</span>
                </div>
              )
            })}
          </div>
        </Card>
        <Card title="RFM grid" sub="recency across, frequency down" info={scoreInfo}>
          <div className="xu-rg" style={{ marginBottom: 8 }}><span />{colL.map(c => <div className="xu-rgh" key={c}>{c}</div>)}</div>
          {rowL.map((rl, ri) => (
            <div className="xu-rg" key={rl} style={{ marginBottom: 8 }}>
              <span className="xu-rgv">{rl}</span>
              {[0, 1, 2].map(ci => {
                const segs = m.cells[ri][ci]
                if (!segs.length) return <div key={ci} className="xu-gc empty" title={emptyWhy[ri][ci] || 'No customers fall into this recency and frequency combination.'}>—</div>
                const bad = segs.some(s => AT_RISK.has((SEG_META[s.segment] || {}).action)), good = ri === 0 && ci === 0
                return (
                  <div key={ci} className={`xu-gc ${bad ? 'bad' : good ? 'good' : ''}`}>
                    {segs.map(s => (
                      <div key={s.segment} style={{ flexDirection: 'column', gap: 3 }}>
                        <b>{s.segment}{(SEG_META[s.segment] || {}).action ? <span className="xu-note"> · {SEG_META[s.segment].action}</span> : null}</b>
                        <div><span className="xu-mu">Customers</span><span>{Lk(s.customers || 0)}</span></div>
                        <div><span className="xu-mu">Revenue</span><span>{fmt(s.totalRevenue || 0)}</span></div>
                        <div><span className="xu-mu">Share</span><span>{m.totalRev > 0 ? ((s.totalRevenue || 0) / m.totalRev * 100).toFixed(1) : 0}%</span></div>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          ))}
        </Card>
      </div>
      <div className="xu-g3">
        <Card title="Purchase frequency" sub="customers by order count">
          {freq.length > 0 ? <HBars rows={freq.map(r => ({ label: r.label, value: r.customers }))} lw={150} fmtVal={v => Lk(v)} /> : <div className="xu-state">No frequency data.</div>}
        </Card>
        <Card title="Monetary distribution" sub="customers and revenue by spend tier">
          {mon.length > 0 ? <><Legend items={[{ name: 'Customers', color: G.g4 }, { name: 'Revenue', color: G.g, type: 'line' }]} /><XChart data={mon.map(r => ({ ...r, label: r.bucket }))} bars={[{ key: 'customers', name: 'Customers', color: G.g4 }]} lines={[{ key: 'revenue', name: 'Revenue', color: G.g, axis: 'r' }]} leftFmt={axisNum} rightFmt={axisInr} tipFmt={(v, n) => [n === 'Revenue' ? fmt(v) : fmtN(v), n]} height={210} /></> : <div className="xu-state">No monetary data.</div>}
        </Card>
        <Card title="Inactivity" sub={`days since last purchase, as of ${asOf}`}>
          {ina.length > 0 ? <>
            <HBars rows={ina.map(r => ({ label: r.bucket, value: r.customers, hot: (r.bucket || '').includes('90'), note: inaTot ? `${(r.customers / inaTot * 100).toFixed(0)}%` : '' }))} lw={130} fmtVal={v => Lk(v)} />
            {m.inact90 > 0 && <div className="xu-call bad" style={{ marginTop: 12 }}><b>{Lk(m.inact90)}</b> customers have been inactive for 90+ days{hib ? <>; Hibernating alone holds <b>{fmt(hib.totalRevenue || 0)}</b> of revenue.</> : '.'}</div>}
          </> : <div className="xu-state">No inactivity data.</div>}
        </Card>
      </div>
    </>
  )
}

export function Spend({ ctx }) {
  const { data, k, p, start, end, prev, partial } = ctx
  const rk = `${start}|${end}`
  const [gs, setGs] = useState({ rk, g: autoGran(start, end) })
  const gran = gs.rk === rk ? gs.g : autoGran(start, end)
  const [line, setLine] = useState('gross')
  const [dd, setDd] = useState('aov')
  const [cw, setCw] = useState('discountedOrderPct')
  const dm = useMemo(() => discountModel(data.discountDist, data.discountRepeatRateByFirst), [data.discountDist, data.discountRepeatRateByFirst])
  const series = useMemo(() => buildSeries(data, gran, partial).map(r => ({ ...r, discount: Math.max(0, r.grossExc - r.net) })), [data, gran, partial])
  const stands = useMemo(() => insightsFor('spend', ctx), [ctx])
  const cl = rangeLabel(start, end), pl = rangeLabel(prev.start, prev.end)
  const cats = data.categoryDiscountAnalysis || []
  const pbm = ctx.payback
  const discRevTot = cats.reduce((t, r) => t + (r.totalOrders || 0) * (r.discountedOrderPct || 0) * (r.aov || 0), 0)
  const catTable = [...cats].sort((a, b) => (b[cw] || 0) - (a[cw] || 0)).map(r => ({ ...r, shareDisc: discRevTot > 0 ? ((r.totalOrders || 0) * (r.discountedOrderPct || 0) * (r.aov || 0)) / discRevTot * 100 : 0 }))
  const ddMap = { aov: ['aovExc', 'AOV (ex GST)', v => fmtUnit(v)], disc: ['avgDiscPct', 'Avg discount %', v => `${v}%`], rev: ['revPct', 'Revenue %', v => `${v}%`], repeat: ['repeatPct', 'Repeat customer %', v => `${v}%`] }
  const [dk, dn, df] = ddMap[dd]
  const lineKey = line === 'gross' ? 'grossExc' : line === 'net' ? 'net' : 'discount'
  const lineName = { gross: 'Gross sales ex GST', net: 'Net revenue', disc: 'Discount given' }[line === 'disc' ? 'disc' : line] || 'Gross sales ex GST'
  return (
    <>
      <Hero label="Discounted order share" info="Share of orders that used a discount (any bucket with a real % off MRP)." value={dm.all > 0 ? `${(dm.dOrders / dm.all * 100).toFixed(1)}%` : '—'} delta={<span className="xu-delta nu">this period</span>}
        ctx={dm.all > 0 ? `${fmtN(dm.dOrders)} of ${fmtN(dm.all)} orders · ${cl}` : 'No discount data'}
        split={dm.all > 0 ? <SplitBox title={`Orders · ${cl}`} total={fmtN(dm.all)} rows={[{ label: 'Discounted', value: dm.dOrders, color: G.g }, { label: 'Full price', value: dm.nOrders, color: G.g4 }]} /> : null}
        groups={<Group title="Spend and discount" n={5}>
          <Tile label="Ad spend" info="Meta + Google + offline, prorated by days." value={fmt(k.totalSpend || 0)} delta={<Delta cur={k.totalSpend} prev={p.totalSpend} low />} sub={`Meta ${fmt(k.metaSpend || 0)} · Google ${fmt(k.googleSpend || 0)}`} />
          <Tile label="ROAS" info="Gross revenue (ex GST) ÷ total ad spend." value={`${(k.roas || 0).toFixed(2)}x`} delta={<Delta cur={k.roas} prev={p.roas} />} sub="gross ex GST ÷ spend" />
          <Tile label="CAC" info="Total spend ÷ new customers. Lower is better." value={fmtUnit(k.cac || 0)} delta={<Delta cur={k.cac} prev={p.cac} low />} sub="spend ÷ new customers" />
          <Tile label="Avg discount / order" info="Average ₹ discount on discounted orders." value={dm.discValuePerOrder != null ? fmtUnit(dm.discValuePerOrder) : '—'} sub={dm.avgDiscPct != null ? `${dm.avgDiscPct.toFixed(1)}% off on discounted orders` : ''} />
          <Tile label="Payback" info="Months of customer margin needed to recover CAC." value={pbm != null ? `${pbm.toFixed(1)} mo` : '—'} sub={ctx.paybackLabel ? `at ${ctx.paybackLabel}` : ''} />
        </Group>}>
        <div className="xu-chartbar"><span>Charting <b>ad spend and {lineName.toLowerCase()}</b> · {cl}</span><span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}><Seg value={line} onChange={setLine} label="Sales measure" options={[['gross', 'Gross sales'], ['net', 'Net revenue'], ['disc', 'Discount given']]} /><GranSeg value={gran} onChange={g => setGs({ rk, g })} /></span></div>
        <Legend items={[{ name: 'Ad spend', color: G.g }, { name: lineName, color: G.l2, type: 'line' }]} />
        <XChart data={series} bars={[{ key: 'spend', name: 'Ad spend', color: G.g, max: 30 }]} lines={[{ key: lineKey, name: lineName, color: G.l2, axis: 'r' }]} leftFmt={axisInr} rightFmt={axisInr} tipFmt={(v, n) => [fmt(v), n]} />
      </Hero>
      <Stands lines={stands} sub={`${cl} vs ${pl}`} />
      <IntelActions ctx={ctx} tab="spend" />
      <div className="xu-g2">
        <Card title="Discount distribution" sub="orders by actual % off MRP" ctl={<Seg value={dd} onChange={setDd} options={[['aov', 'AOV'], ['disc', 'Avg disc %'], ['rev', 'Revenue %'], ['repeat', 'Repeat %']]} />}>
          {dm.rows.length > 0 ? <><Legend items={[{ name: 'Orders', color: G.g }, { name: dn, color: G.l2, type: 'line' }]} /><XChart data={dm.rows.map(r => ({ ...r, label: r.bucket }))} bars={[{ key: 'totalOrders', name: 'Orders', color: G.g, valFmt: axisNum }]} lines={[{ key: dk, name: dn, color: G.l2, axis: 'r' }]} leftFmt={axisNum} rightFmt={dd === 'aov' ? axisInr : v => `${v}%`} tipFmt={(v, n) => [n === 'Orders' ? fmtN(v) : df(v), n]} height={230} /></> : <div className="xu-state">No discount data.</div>}
        </Card>
        <Card title="Discounted vs full price" sub="order volume and basket size">
          {dm.all > 0 ? <>
            <SplitBox title="Orders" total={fmtN(dm.all)} rows={[{ label: 'Discounted', value: dm.dOrders, color: G.g }, { label: 'Full price', value: dm.nOrders, color: G.g4 }]} />
            <table className="xu-tbl" style={{ marginTop: 14 }}>
              <thead><tr><th>Group</th><th className="r">Orders</th><th className="r">Share</th><th className="r">AOV</th><th className="r">Revenue</th><th className="r">Repeat</th></tr></thead>
              <tbody>
                {[['Discounted', dm.dOrders, dm.dAov, dm.dRev, dm.repD], ['Full price', dm.nOrders, dm.nAov, dm.nRev, dm.repN]].map(([n, o, a, rv, rp]) => (
                  <tr key={n}><td><b>{n}</b></td><td className="r">{fmtN(o)}</td><td className="r">{(o / dm.all * 100).toFixed(1)}%</td><td className="r">₹{Math.round(a).toLocaleString('en-IN')}</td><td className="r">{dm.revAll > 0 ? (rv / dm.revAll * 100).toFixed(1) : 0}%</td><td className="r">{rp ? `${rp.repeatRate}%` : '—'}<span className="xu-note"> {rp ? `${fmtN(rp.repeatCustomers)} back` : ''}</span></td></tr>
                ))}
                <tr className="tot"><td>Total orders analysed</td><td className="r">{fmtN(dm.all)}</td><td className="r">100%</td><td /><td className="r">100%</td><td /></tr>
              </tbody>
            </table>
          </> : <div className="xu-state">No data.</div>}
        </Card>
      </div>
      {cats.length > 0 && (
        <Card title="Discount by category" sub="sorted by the measure you pick" info="Orders, % of orders discounted, average discount % (on discounted orders) and repeat order % come from the same category query as before. Est. share of discounted revenue = category orders × % discounted × AOV, as a share of all categories (AOV is for all of the category's orders, so this is an estimate). Repeat order % is for all of the category's orders; the data does not split it by discounted orders."
          ctl={<Seg value={cw} onChange={setCw} label="Sort categories by" options={[['discountedOrderPct', '% orders discounted'], ['avgDiscPct', 'Avg disc %'], ['repeatOrderPct', 'Repeat order %'], ['totalOrders', 'Orders']]} />}>
          <table className="xu-tbl xu-cdt">
            <thead><tr><th>Category</th><th className="r">Orders</th><th>% orders discounted</th><th className="r">Avg discount %</th><th className="r">Est. share of discounted revenue</th><th className="r">Repeat order %</th></tr></thead>
            <tbody>
              {catTable.map(r => (
                <tr key={r.category}>
                  <td><b>{r.category}</b></td>
                  <td className="r">{fmtN(r.totalOrders)}</td>
                  <td><span className="xu-cdb"><i style={{ width: `${Math.min(100, r.discountedOrderPct)}%` }} /></span><span className="xu-cdv">{r.discountedOrderPct}%</span></td>
                  <td className="r">{r.avgDiscPct}%</td>
                  <td className="r">{r.shareDisc.toFixed(1)}%</td>
                  <td className="r">{r.repeatOrderPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  )
}
