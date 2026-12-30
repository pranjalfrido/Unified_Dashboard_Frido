// Trends & seasonality: seasonality heatmap, growth KPIs, fastest growing / falling products, category and product YoY.
import { useMemo } from 'react'
import { Card, Kpi, Info, SkelCard, ProductLink, useLazyCompute, inrShort } from './kit.jsx'
import { trendsView } from '../index.js'
import { heatColor, MONTHS, growthText, categoryYoy } from './diveHelpers.js'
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
  if (!view) return <div className="dp-grid dp-tr"><SkelCard rows={8} /><SkelCard rows={8} /></div>
  const g = view.growth || {}
  const heat = [...view.heatmap].sort((a, b) => (b.amp ?? 0) - (a.amp ?? 0))
  const cats = Object.entries(catY).sort((a, b) => b[1] - a[1])
  const list = items => (items.length ? items.map(p => (
    <div className="dp-gr" key={p.key}><ProductLink d={d} k={p.key}>{p.name}</ProductLink><b className={pctCls(p.yoy30)}>{growthText(p.yoy30)}</b></div>
  )) : <div className="dp-mut" style={{ padding: '8px 0' }}>Not enough history yet.</div>)
  return (
    <>
      <style>{CSS}</style>
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: 'repeat(4,1fr)' }}>
        <Kpi label="Last 30 days vs same period LY" value={growthText(g.last30VsLY)} tone={g.last30VsLY >= 0 ? 'good' : 'bad'} sub="in-stock demand, units/day" info={INFO2.gLast30} />
        <Kpi label="Last quarter vs LY" value={growthText(g.lastQuarterVsLY)} tone={g.lastQuarterVsLY >= 0 ? 'good' : 'bad'} sub="in-stock demand, units/day" info={INFO2.gQuarter} />
        <Kpi label="Average monthly growth (12m)" value={growthText(g.avgMonthlyGrowth12m, 1)} tone={g.avgMonthlyGrowth12m >= 0 ? 'good' : 'bad'} sub="month on month" info={INFO2.gAvgMonthly} />
        <Kpi label="Sales days in stock (last 90)" value={g.inStockDaysShare90 == null ? '–' : `${Math.round(g.inStockDaysShare90 * 100)}%`} tone={g.inStockDaysShare90 < 0.8 ? 'warn' : ''} sub="rest of the days had no stock" info={INFO2.gInStock} />
      </div>
      <div className="dp-grid dp-tr">
        <Card title="Seasonality by category" sub="month index · 1.00 = average month · from in-stock days" info={INFO2.heatmap}>
          <div className="dp-heat" role="table" aria-label="Seasonality by category">
            <div />{MONTHS.map((m, i) => <div className="h" key={i}>{m}</div>)}<div className="h" style={{ textAlign: 'right' }}>YoY<Info text={INFO2.yoyCol} /></div>
            {heat.map(r => <HeatRow key={r.category} r={r} yoy={catY[r.category] ?? r.yoy} />)}
          </div>
          {!heat.length && <div className="dp-mut">Seasonality needs 2+ years of in-stock history.</div>}
        </Card>
        <Card title="Growth" sub="in-stock demand, units/day" info={INFO2.gLast30}>
          <div className="dp-sh" style={{ marginTop: 0 }}>Fastest growing<Info text={INFO2.fastGrowing} /></div>
          {list(view.fastestGrowing.filter(p => p.yoy30 > 0).slice(0, 4))}
          <div className="dp-sh">Fastest falling<Info text={INFO2.fastFalling} /></div>
          {list(view.fastestFalling.filter(p => p.yoy30 < 0).slice(0, 4))}
        </Card>
      </div>
      <div className="dp-grid dp-g2">
        <Card title="Category YoY" sub="last 30 days vs same period LY" info={INFO2.catYoy}>
          {cats.map(([c, v]) => <div className="dp-gr" key={c}><span>{c}</span><b className={pctCls(v)}>{growthText(v)}</b></div>)}
        </Card>
        <Card title="Product YoY" sub="biggest sellers by 12m revenue" info={INFO2.prodYoy}>
          {topProducts.map(p => <div className="dp-gr" key={p.key}><span><ProductLink d={d} k={p.key}>{p.name}</ProductLink> <span className="dp-mut">{inrShort(p.rev12m)}</span></span><b className={pctCls(p.yoy30)}>{growthText(p.yoy30)}</b></div>)}
        </Card>
      </div>
    </>
  )
}
