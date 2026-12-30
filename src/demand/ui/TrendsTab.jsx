// Trends & seasonality: ONE table with a level toggle (Category | Product | SKU). Product = sub-category.
// Every row shows the seasonality heatmap (J-D), year-on-year like-for-like AND total, and growth (last 30 days / last quarter / 12-month trend).
import { useMemo, useState } from 'react'
import * as DM from '../index.js'
import { trendsRows, TREND_LEVELS, monthsUsedText, yoyWindowsText } from '../trends.js'
import { Card, Kpi, Info, Seg, SkelCard, Table, ProductLink, useLazyCompute, inrShort, n0 } from './kit.jsx'
import { heatColor, MONTHS, growthText } from './diveHelpers.js'
import { VariantCss } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'

const pctCls = v => (v == null ? 'dp-mut' : v >= 0 ? 'dp-good' : 'dp-bad')
const T_INFO = {
  months: 'Seasonality: 1.00 = an average month, higher = busier. Month demand is the sum of each SKU\'s units per in-stock day. A product with at least 18 months of stock history shows its own pattern; otherwise its category pattern is shown, lighter and tagged "category pattern".',
  unitsYoy: 'Units sold, year on year: ALL units sold on all channels (all order statuses) in the last 12 complete months compared with the 12 months before. Same query as the Sales page, so it equals the Sales page for the same dates and filters. Not stock-out adjusted.',
  revYoy: 'Gross revenue (inc GST), year on year: the same months, channels and statuses as the Sales page, so it equals the Sales page / Overview gross revenue for the same dates. Not stock-out adjusted.',
  yoyL: 'Demand year on year, like-for-like and stock-out adjusted: for each SKU, units sold divided by the days it was in stock, added up over the SKUs that sold in BOTH years, this year compared with last year. Demand channels only (D2C, Amazon, Flipkart, quick commerce, other marketplaces).',
  yoyT: 'Demand year on year, total: the same measure over ALL SKUs. Total minus like-for-like is exactly the demand of new SKUs less dropped SKUs, so the two cannot contradict each other. For a single SKU, like-for-like and total are the same.',
  short: 'This pattern is built from under 3 years of history, so each calendar month has been seen only once or twice and a launch ramp can look like seasonality. Use it as a hint, not as a forecast.',
  mix: 'More than half of this year\'s demand comes from SKUs that were not in the like-for-like set (launched or restarted since last year). Read like-for-like for the existing range.',
  lfl: 'Like-for-like: SKUs that sold in both windows; each SKU\'s units per in-stock day, added up, compared with the same days last year.',
  total: 'Total: all SKUs (units per in-stock day, added up), including SKUs that did not exist last year and minus SKUs that stopped. Total minus like-for-like = new SKUs less dropped SKUs.',
}
const CSS = `
.dp-ts{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.dp-hm{display:flex;gap:2px;align-items:center}.dp-hm i{display:block;flex:1 1 0;min-width:20px;max-width:30px;height:22px;border-radius:4px;font-style:normal;font-size:10px;font-weight:600;text-align:center;line-height:22px}
.dp-hm.lt i{opacity:.55}
.dp-hh{display:flex;gap:2px}.dp-hh i{display:block;flex:1 1 0;min-width:20px;max-width:30px;text-align:center;font-style:normal}
.dp.phone .dp-hm i{width:auto;flex:1;height:18px;line-height:18px;font-size:8.5px;border-radius:2px}.dp.phone .dp-hm{gap:1px;margin-top:6px}
.dp-tw{overflow:auto;max-height:min(70vh,860px);border:1px solid var(--ln);border-radius:10px}
.dp-tt{width:100%;border-collapse:collapse;font-size:12.5px}
.dp-tt th{position:sticky;top:0;z-index:2;background:#f8faf9;font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);font-weight:600;text-align:right;padding:6px 8px;border-bottom:1px solid var(--ln);vertical-align:bottom;line-height:1.25}
.dp-tt th:first-child,.dp-tt td:first-child{text-align:left}
.dp-tt td{padding:6px 8px;border-bottom:1px solid #eef2ef;text-align:right;vertical-align:middle}
.dp-tt .hm{min-width:260px;text-align:left}.dp-tt th.hm{text-align:left}
.dp-gn{font-variant-numeric:tabular-nums;font-weight:600}
.dp-cp{display:inline-block;margin-left:6px;font-size:9.5px;color:var(--mu);font-weight:500;white-space:nowrap}
.dp-mixchg{font-size:11px;color:var(--mu);font-weight:600;white-space:nowrap}
.dp-mo{font-size:11.5px;color:var(--mu);margin-top:10px;line-height:1.5}
`

function Heat({ r, showNums }) {
  if (!r.season) return <span className="dp-mut" style={{ fontSize: 11 }}>no pattern yet</span>
  return (
    <span style={{ display: 'block' }}>
      <span className={`dp-hm${r.seasonOwn ? '' : ' lt'}`} aria-label={`Seasonality of ${r.label}`}>
        {r.season.map((v, i) => { const c = heatColor(v); return <i key={i} style={{ background: c.bg, color: c.fg }} title={`${r.seasonOwn ? r.label : r.category} ${MONTHS[i]}: ${v?.toFixed(2)}`}>{showNums ? v.toFixed(1) : ''}</i> })}
      </span>
      {!r.seasonOwn && <span className="dp-cp" style={{ display: 'block', marginLeft: 0, marginTop: 2 }} data-testid="cat-pattern">category pattern</span>}
      {r.seasonOwn && r.histMonths != null && r.histMonths < 36 && <span className="dp-cp" style={{ display: 'block', marginLeft: 0, marginTop: 2 }} data-testid="short-history">indicative · {r.histMonths} months of history<Info text={T_INFO.short} label="About short history" /></span>}
    </span>
  )
}
const Yt = ({ y }) => (<><G v={y.total} />{y.mixChanged && <span className="dp-mixchg" data-testid="mix-changed" style={{ display: 'block' }}>mostly new SKUs<Info text={T_INFO.mix} label="About mostly new SKUs" /></span>}</>)
const G = ({ v, d = 0 }) => <span className={`dp-gn ${pctCls(v)}`}>{growthText(v, d)}</span>

export default function TrendsTab({ d, phone }) {
  const [level, setLevel] = useState('category')
  const [sort, setSort] = useState('size')
  const [q, setQ] = useState('')
  const summary = d.summary
  const all = useLazyCompute(() => (summary ? Object.fromEntries(TREND_LEVELS.map(([k]) => [k, trendsRows(summary, k, { productGrowth: DM.productGrowth })])) : null), [summary])
  const gb = useMemo(() => (summary ? DM.growthBoth(summary) : null), [summary])
  const rows = useMemo(() => {
    let r = all?.[level] || []
    const s = q.trim().toLowerCase()
    if (s) r = r.filter(x => x.label.toLowerCase().includes(s) || (x.category || '').toLowerCase().includes(s))
    const val = x => x.lfl.last30 ?? x.total.last30
    if (sort === 'up') r = [...r].filter(x => val(x) != null).sort((a, b) => val(b) - val(a))
    else if (sort === 'down') r = [...r].filter(x => val(x) != null).sort((a, b) => val(a) - val(b))
    return level === 'sku' ? r.slice(0, 300) : r
  }, [all, level, sort, q])
  if (!all || !gb) return <><div className="dp-kpis"><SkelCard rows={1} title={false} /></div><SkelCard rows={8} /></>
  const g = summary.growth || {}
  const sy = summary.salesYoY?.all || null, yAll = summary.yoy?.all || null
  const yw = summary.salesYoY?.windows || summary.yoy?.windows
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const mt = d => (d ? `${MON[+d.slice(5, 7) - 1]} ${d.slice(2, 4)}` : '')
  const winText = yw ? `${mt(yw.thisStart)} – ${mt(yw.thisEnd)} vs year before` : '12 months vs year before'
  const L = gb.likeForLike, Tt = gb.total
  const name = r => (level === 'product' ? <ProductLink d={d} k={r.key}>{r.label}</ProductLink> : level === 'sku' ? <ProductLink d={d} k={r.product}>{r.label}</ProductLink> : <b>{r.label}</b>)
  return (
    <>
      <style>{CSS}</style><VariantCss />
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: 'repeat(4,1fr)' }}>
        <Kpi label="Units sold YoY" value={growthText(sy?.unitsYoy)} tone={sy?.unitsYoy >= 0 ? 'good' : 'bad'} sub={<>all channels · {winText}<br />same as the Sales page</>} info={`${T_INFO.unitsYoy} All categories.`} />
        <Kpi label="Revenue YoY (gross)" value={growthText(sy?.revYoy)} tone={sy?.revYoy >= 0 ? 'good' : 'bad'} sub={<>inc GST · {winText}<br />same as Sales / Overview</>} info={`${T_INFO.revYoy} All categories.`} />
        <Kpi label="Demand LFL (stock-out adjusted)" value={growthText(yAll?.lfl)} tone={yAll?.lfl >= 0 ? 'good' : 'bad'} sub={<>like-for-like · Total (incl. new SKUs): <b>{growthText(yAll?.total)}</b></>} info={`${T_INFO.yoyL} For-sale products only; Spare Parts and Covers are left out.`} />
        <Kpi label="Last 30 days vs last year" value={growthText(L.last30)} tone={L.last30 >= 0 ? 'good' : 'bad'} sub={<>like-for-like · Total (incl. new SKUs): <b>{growthText(Tt.last30)}</b></>} info={`${INFO2.gLast30} ${INFO2.gLikeForLike}`} />
        <Kpi label="Last quarter vs last year" value={growthText(L.lastQuarter)} tone={L.lastQuarter >= 0 ? 'good' : 'bad'} sub={<>like-for-like · Total: <b>{growthText(Tt.lastQuarter)}</b></>} info={`${INFO2.gQuarter} ${INFO2.gLikeForLike}`} />
        <Kpi label="Average monthly growth (12m)" value={growthText(g.avgMonthlyGrowth12m, 1)} tone={g.avgMonthlyGrowth12m >= 0 ? 'good' : 'bad'} sub="month on month, like-for-like" info={INFO2.gAvgMonthly} />
        <Kpi label="Days in stock (last 90)" value={g.inStockDaysShare90 == null ? '–' : `${Math.round(g.inStockDaysShare90 * 100)}%`} tone={g.inStockDaysShare90 < 0.8 ? 'warn' : ''} sub="rest of the days had no stock" info={INFO2.gInStock} />
      </div>
      <Card title="Trends & seasonality" sub={level === 'category' ? `${rows.length} categories` : level === 'sku' ? `top ${n0(rows.length)} SKUs by 12-month revenue` : `${n0(rows.length)} products`} info={`${INFO2.heatmap} ${INFO2.gLikeForLike}`}
        ctl={<span className="dp-ts">
          <Seg value={level} onChange={setLevel} label="Level" options={TREND_LEVELS} />
          <Seg value={sort} onChange={setSort} label="Sort" options={[['size', 'Biggest'], ['up', 'Growing'], ['down', 'Falling']]} />
          {level !== 'category' && <input className="dp-in" style={{ width: phone ? 120 : 160 }} placeholder="Search" aria-label="Search" value={q} onChange={e => setQ(e.target.value)} />}
        </span>}>
        {phone ? (
          <Table rows={rows} cols={[]} phone fill rowH={44} limit={20} rowKey={r => r.key} empty="Nothing to show for this view."
            phoneRow={r => (
              <div style={{ width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{name(r)}</span><span className="dp-mut" style={{ fontSize: 11 }}>{inrShort(r.rev12m)}</span></div>
                <Heat r={r} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 10px', fontSize: 12, marginTop: 6 }}>
                  <span className="dp-mut">Units sold YoY <G v={r.sales.unitsYoy} /></span><span className="dp-mut">Revenue YoY <G v={r.sales.revYoy} /></span>
                  <span className="dp-mut">Demand YoY · like-for-like <G v={r.yoy.lfl} /></span><span className="dp-mut">Demand YoY · total <Yt y={r.yoy} /></span>
                  <span className="dp-mut">30 days · like-for-like <G v={r.lfl.last30} /></span><span className="dp-mut">30 days · total <G v={r.total.last30} /></span>
                  <span className="dp-mut">Quarter · like-for-like <G v={r.lfl.lastQuarter} /></span><span className="dp-mut">Quarter · total <G v={r.total.lastQuarter} /></span>
                </div>
              </div>
            )} />
        ) : rows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>Nothing to show for this view.</div> : (
          <div className="dp-tw"><table className="dp-tt">
            <thead><tr>
              <th>{TREND_LEVELS.find(x => x[0] === level)[1]}</th>
              <th className="hm">Seasonality<Info text={T_INFO.months} label="About seasonality" /><span className="dp-hh">{MONTHS.map((m, i) => <i key={i}>{m}</i>)}</span></th>
              <th>Units sold<br />YoY<Info text={T_INFO.unitsYoy} label="About units sold year on year" /></th>
              <th>Revenue<br />YoY (gross)<Info text={T_INFO.revYoy} label="About revenue year on year" /></th>
              <th>Demand YoY ·<br />like-for-like<Info text={T_INFO.yoyL} label="About demand year on year like-for-like" /></th>
              <th>Demand YoY ·<br />total<Info text={T_INFO.yoyT} label="About demand year on year total" /></th>
              <th>30 days ·<br />like-for-like<Info text={T_INFO.lfl} label="About like-for-like" /></th>
              <th>30 days ·<br />total<Info text={T_INFO.total} label="About total" /></th>
              <th>Quarter ·<br />like-for-like<Info text={T_INFO.lfl} label="About like-for-like" /></th>
              <th>Quarter ·<br />total<Info text={T_INFO.total} label="About total" /></th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.key}>
                <td>{name(r)}{r.sub && <div className="dp-mut" style={{ fontSize: 11 }}>{r.sub} · {inrShort(r.rev12m)} / 12m</div>}</td>
                <td className="hm"><Heat r={r} showNums /></td>
                <td><G v={r.sales.unitsYoy} /></td><td><G v={r.sales.revYoy} /></td><td><G v={r.yoy.lfl} /></td><td><Yt y={r.yoy} /></td><td><G v={r.lfl.last30} /></td><td><G v={r.total.last30} /></td><td><G v={r.lfl.lastQuarter} /></td><td><G v={r.total.lastQuarter} /></td>
              </tr>))}</tbody>
          </table></div>
        )}
        <div className="dp-mo" data-testid="months-used">{monthsUsedText(summary)} {yoyWindowsText(summary)}{level !== 'category' && <div data-testid="pattern-legend" style={{ marginTop: 4 }}>Lighter = category pattern (this product has under 18 months of stock history).</div>}<Info text={INFO2.yoyCol} label="About year-on-year" /></div>
      </Card>
    </>
  )
}
