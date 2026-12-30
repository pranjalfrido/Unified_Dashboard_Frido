// Trends & seasonality: seasonality heatmap, growth KPIs, fastest growing / falling products, category and product YoY.
import { useMemo } from 'react'
import { Card, Kpi, Info, SkelCard, ProductLink, useLazyCompute, inrShort } from './kit.jsx'
import { trendsView } from '../index.js'
import { heatColor, MONTHS, growthText, categoryYoy } from './diveHelpers.js'
import { GrowthPair, VariantCss } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'

const pctCls = v => (v == null ? 'dp-mut' : v >= 0 ? 'dp-good' : 'dp-bad')
const CSS = `
.dp-heat{display:grid;grid-template-columns:minmax(90px,1.3fr) repeat(12,minmax(28px,1fr)) minmax(48px,.9fr);gap:3px;align-items:center;font-size:12px}
.dp-heat .h{font-size:11px;color:var(--mu);text-align:center;padding-bottom:2px}
.dp-heat .c{border-radius:5px;text-align:center;padding:6px 0;font-weight:600;font-size:11.5px}
.dp-heat .cat{font-weight:600;padding-right:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-heat .y{text-align:right;font-weight:700}
.dp.phone .dp-heat{grid-template-columns:70px repeat(12,1fr) 40px;gap:2px;font-size:10px}.dp.phone .dp-heat .c{padding:5px 0;font-size:9.5px;border-radius:3px}
.dp-gr{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #eef2ef;font-size:13px}.dp-gr:last-child{border-bottom:0}
.dp-gr b{font-variant-numeric:tabular-nums}
.dp-tr{display:grid;grid-template-columns:1.6fr 1fr;gap:16px;align-items:stretch}.dp.phone .dp-tr{grid-template-columns:1fr}
.dp-sh{font-size:12px;font-weight:700;margin:14px 0 4px;display:flex;align-items:center}
`

function HeatRow({ r, yoy }) {
  // YoY column = like-for-like (same SKUs both years); the Category YoY card shows both.
  return (
    <>
      <div className="cat" title={r.category}>{r.category}</div>
      {r.months.map((v, i) => { const c = heatColor(v); return <div key={i} className="c" style={{ background: c.bg, color: c.fg }} title={`${r.category} ${MONTHS[i]}: ${v?.toFixed(2)}`}>{v == null ? '–' : v.toFixed(2)}</div> })}
      <div className={`y ${pctCls(yoy)}`}>{yoy == null ? '–' : growthText(yoy)}</div>
    </>
  )
}

export default function TrendsTab({ d, phone }) {
  const view = useLazyCompute(() => (d.summary && d.plan ? trendsView(d.summary, d.plan, 6) : null), [d.summary, d.plan])
  const catY = useMemo(() => (d.summary ? categoryYoy(d.summary) : {}), [d.summary])
  const topProducts = useMemo(() => {
    if (!view) return []
    const seen = new Map([...view.fastestGrowing, ...view.fastestFalling].map(p => [p.key, p]))
    return [...seen.values()].sort((a, b) => b.rev12m - a.rev12m).slice(0, 8)
  }, [view])
  const cats = useMemo(() => {
    const byCat = new Map((view?.heatmap || []).map(r => [r.category, r.growthBoth]))
    const names = new Set([...Object.keys(catY), ...byCat.keys()])
    return [...names].map(category => {
      const gbc = byCat.get(category)
      const has = gbc && (gbc.likeForLike.last30 != null || gbc.total.last30 != null)
      const v = has ? (gbc.likeForLike.last30 ?? gbc.total.last30) : catY[category]
      return { category, gb: has ? gbc : null, v }
    }).sort((a, b) => (b.v ?? -9) - (a.v ?? -9))
  }, [view, catY])
  if (!view) return <div className="dp-grid dp-tr"><SkelCard rows={8} /><SkelCard rows={8} /></div>
  const g = view.growth || {}
  const gb = view.growthBoth || { likeForLike: {}, total: {} }
  const heat = [...view.heatmap].sort((a, b) => (b.amp ?? 0) - (a.amp ?? 0))
  const list = items => (items.length ? items.map(p => (
    <div className="dp-gr" key={p.key}><ProductLink d={d} k={p.key}>{p.name}</ProductLink><b className={pctCls(p.yoy30)}>{growthText(p.yoy30)}</b></div>
  )) : <div className="dp-mut" style={{ padding: '8px 0' }}>Not enough history yet.</div>)
  return (
    <>
      <style>{CSS}</style><VariantCss />
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: 'repeat(4,1fr)' }}>
        <Kpi label="Last 30 days vs LY: like-for-like" value={growthText(gb.likeForLike.last30)} tone={gb.likeForLike.last30 >= 0 ? 'good' : 'bad'} sub={<>Total (incl. new SKUs): <b>{growthText(gb.total.last30)}</b></>} info={`${INFO2.gLast30} ${INFO2.gLikeForLike}`} />
        <Kpi label="Last quarter vs LY: like-for-like" value={growthText(gb.likeForLike.lastQuarter)} tone={gb.likeForLike.lastQuarter >= 0 ? 'good' : 'bad'} sub={<>Total (incl. new SKUs): <b>{growthText(gb.total.lastQuarter)}</b></>} info={`${INFO2.gQuarter} ${INFO2.gLikeForLike}`} />
        <Kpi label="Average monthly growth (12m)" value={growthText(g.avgMonthlyGrowth12m, 1)} tone={g.avgMonthlyGrowth12m >= 0 ? 'good' : 'bad'} sub="month on month" info={INFO2.gAvgMonthly} />
        <Kpi label="Sales days in stock (last 90)" value={g.inStockDaysShare90 == null ? '–' : `${Math.round(g.inStockDaysShare90 * 100)}%`} tone={g.inStockDaysShare90 < 0.8 ? 'warn' : ''} sub="rest of the days had no stock" info={INFO2.gInStock} />
      </div>
      <div className="dp-grid dp-tr">
        <Card title="Seasonality by category" sub="month index · 1.00 = average month · from in-stock days" info={INFO2.heatmap}>
          <div className="dp-heat" role="table" aria-label="Seasonality by category">
            <div />{MONTHS.map((m, i) => <div className="h" key={i}>{m}</div>)}<div className="h" style={{ textAlign: 'right' }}>YoY<Info text={`${INFO2.yoyCol} Shown like-for-like. ${INFO2.gLikeForLike}`} /></div>
            {heat.map(r => <HeatRow key={r.category} r={r} yoy={r.growthBoth?.likeForLike?.last30 ?? catY[r.category] ?? r.yoy} />)}
          </div>
          {!heat.length && <div className="dp-mut">Seasonality needs 2+ years of in-stock history.</div>}
        </Card>
        <Card title="Growth" sub="in-stock demand, units/day" info={INFO2.gLast30}>
          <div className="dp-gr" style={{ flexWrap: 'wrap' }}><span>All products, last 30 days vs LY</span><GrowthPair gb={gb} field="last30" /></div>
          <div className="dp-gr" style={{ flexWrap: 'wrap' }}><span>All products, last quarter vs LY</span><GrowthPair gb={gb} field="lastQuarter" info={false} /></div>
          {gb.likeForLike.skus != null && <div className="dp-mut" style={{ fontSize: 11.5, paddingTop: 4 }}>Like-for-like uses {Math.round(gb.likeForLike.skus).toLocaleString('en-IN')} SKUs sold in both years.</div>}
          <div className="dp-sh" style={{ marginTop: 0 }}>Fastest growing<Info text={INFO2.fastGrowing} /></div>
          {list(view.fastestGrowing.filter(p => p.yoy30 > 0).slice(0, 4))}
          <div className="dp-sh">Fastest falling<Info text={INFO2.fastFalling} /></div>
          {list(view.fastestFalling.filter(p => p.yoy30 < 0).slice(0, 4))}
        </Card>
      </div>
      <div className="dp-grid dp-g2">
        <Card title="Category YoY" sub="last 30 days vs same period LY · like-for-like and total" info={`${INFO2.catYoy} ${INFO2.gLikeForLike}`}>
          {cats.map(c => <div className="dp-gr" key={c.category} style={{ flexWrap: 'wrap' }}><span>{c.category}</span>{c.gb ? <GrowthPair gb={c.gb} info={false} /> : <b className={pctCls(c.v)}>{growthText(c.v)}</b>}</div>)}
        </Card>
        <Card title="Product YoY" sub="biggest sellers by 12m revenue · each product vs itself" info={`${INFO2.prodYoy} ${INFO2.gProduct}`}>
          {topProducts.map(p => <div className="dp-gr" key={p.key}><span><ProductLink d={d} k={p.key}>{p.name}</ProductLink> <span className="dp-mut">{inrShort(p.rev12m)}</span></span><b className={pctCls(p.yoy30)}>{growthText(p.yoy30)}</b></div>)}
        </Card>
      </div>
    </>
  )
}
