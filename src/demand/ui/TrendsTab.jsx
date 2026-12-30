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
  months: 'Seasonality: 1.00 = an average month, higher = busier. Built from days the item was in stock. A product with at least 18 months of stock history shows its own pattern; otherwise its category pattern is shown, lighter and tagged "category pattern".',
  yoyL: 'Year on year, like-for-like: average units sold per in-stock day this year compared with the same window last year, only SKUs that sold in both windows. For a single SKU: its own rate this year against last year.',
  yoyT: 'Year on year, total: the same measure with all SKUs, including ones that did not sell last year. Not available for single SKUs.',
  mix: 'More than half of this year\'s units come from SKUs that did not sell in the same window last year, so Total is not comparable. Use like-for-like.',
  lfl: 'Like-for-like: only SKUs that sold in both years, demand per in-stock day, compared with the same days last year.',
  total: 'Total: all units sold compared with the same days last year, including SKUs that did not exist last year. Higher than like-for-like when the range grew. Not available for single SKUs.',
  trend12m: '12-month trend: average monthly sales rate of the last 12 complete months compared with the 12 months before. A product shows its own when it has at least 18 months of stock history, otherwise the category figure (tagged "category").',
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
    </span>
  )
}
const Yt = ({ y }) => (y.mixChanged ? <span className="dp-mixchg" data-testid="mix-changed">mix changed<Info text={T_INFO.mix} label="About mix changed" /></span> : <G v={y.total} />)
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
  const L = gb.likeForLike, Tt = gb.total
  const name = r => (level === 'product' ? <ProductLink d={d} k={r.key}>{r.label}</ProductLink> : level === 'sku' ? <ProductLink d={d} k={r.product}>{r.label}</ProductLink> : <b>{r.label}</b>)
  return (
    <>
      <style>{CSS}</style><VariantCss />
      <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: 'repeat(4,1fr)' }}>
        <Kpi label="Last 30 days vs last year" value={growthText(L.last30)} tone={L.last30 >= 0 ? 'good' : 'bad'} sub={<>like-for-like · Total (incl. new SKUs): <b>{growthText(Tt.last30)}</b></>} info={`${INFO2.gLast30} ${INFO2.gLikeForLike}`} />
        <Kpi label="Last quarter vs last year" value={growthText(L.lastQuarter)} tone={L.lastQuarter >= 0 ? 'good' : 'bad'} sub={<>like-for-like · Total: <b>{growthText(Tt.lastQuarter)}</b></>} info={`${INFO2.gQuarter} ${INFO2.gLikeForLike}`} />
        <Kpi label="Average monthly growth (12m)" value={growthText(g.avgMonthlyGrowth12m, 1)} tone={g.avgMonthlyGrowth12m >= 0 ? 'good' : 'bad'} sub="month on month" info={INFO2.gAvgMonthly} />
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
                  <span className="dp-mut">Year on year · like-for-like <G v={r.yoy.lfl} /></span><span className="dp-mut">Year on year · total <Yt y={r.yoy} /></span>
                  <span className="dp-mut">30 days · like-for-like <G v={r.lfl.last30} /></span><span className="dp-mut">30 days · total <G v={r.total.last30} /></span>
                  <span className="dp-mut">Quarter · like-for-like <G v={r.lfl.lastQuarter} /></span><span className="dp-mut">Quarter · total <G v={r.total.lastQuarter} /></span>
                  {r.trend12m != null && <span className="dp-mut">12-mo trend <G v={r.trend12m} />{!r.trend12Own && <span className="dp-cp">category</span>}</span>}
                </div>
              </div>
            )} />
        ) : rows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>Nothing to show for this view.</div> : (
          <div className="dp-tw"><table className="dp-tt">
            <thead><tr>
              <th>{TREND_LEVELS.find(x => x[0] === level)[1]}</th>
              <th className="hm">Seasonality<Info text={T_INFO.months} label="About seasonality" /><span className="dp-hh">{MONTHS.map((m, i) => <i key={i}>{m}</i>)}</span></th>
              <th>Year on year ·<br />like-for-like<Info text={T_INFO.yoyL} label="About year on year like-for-like" /></th>
              <th>Year on year ·<br />total<Info text={T_INFO.yoyT} label="About year on year total" /></th>
              <th>30 days ·<br />like-for-like<Info text={T_INFO.lfl} label="About like-for-like" /></th>
              <th>30 days ·<br />total<Info text={T_INFO.total} label="About total" /></th>
              <th>Quarter ·<br />like-for-like<Info text={T_INFO.lfl} label="About like-for-like" /></th>
              <th>Quarter ·<br />total<Info text={T_INFO.total} label="About total" /></th>
              <th>12-mo<br />trend<Info text={T_INFO.trend12m} label="About the 12-month trend" /></th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.key}>
                <td>{name(r)}{r.sub && <div className="dp-mut" style={{ fontSize: 11 }}>{r.sub} · {inrShort(r.rev12m)} / 12m</div>}</td>
                <td className="hm"><Heat r={r} showNums /></td>
                <td><G v={r.yoy.lfl} /></td><td><Yt y={r.yoy} /></td><td><G v={r.lfl.last30} /></td><td><G v={r.total.last30} /></td><td><G v={r.lfl.lastQuarter} /></td><td><G v={r.total.lastQuarter} /></td><td><G v={r.trend12m} />{!r.trend12Own && <div className="dp-cp" style={{ marginLeft: 0 }}>category</div>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
        <div className="dp-mo" data-testid="months-used">{monthsUsedText(summary)} {yoyWindowsText(summary)}{level !== 'category' && <div data-testid="pattern-legend" style={{ marginTop: 4 }}>Lighter = category pattern (this product has under 18 months of stock history).</div>}<Info text={INFO2.yoyCol} label="About year-on-year" /></div>
      </Card>
    </>
  )
}
