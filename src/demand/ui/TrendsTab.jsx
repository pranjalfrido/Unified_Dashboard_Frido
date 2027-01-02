// Trends & seasonality: ONE table with a level toggle (Category | Product | SKU). Product = sub-category.
// Every row shows the seasonality heatmap (J-D), year-on-year like-for-like AND total, and growth (last 30 days / last quarter / 12-month trend).
import { useEffect, useMemo, useState } from 'react'
import { exportCSV } from '../../utils.js'
import * as DM from '../index.js'
import { trendsRows, TREND_LEVELS, monthsUsedText, yoyWindowsText } from '../trends.js'
import { Card, Kpi, Info, Seg, SkelCard, TableSearch, Table, TableFoot, PAGE, ProductLink, useLazyCompute, inrShort, n0 } from './kit.jsx'
import { matchSearch, searchActive } from '../search.js'
import { heatColor, MONTHS as MLET, growthText, stockNote, stockFromText } from './diveHelpers.js'
import { VariantCss } from './variantUi.jsx'
import { INFO2 } from './infoText2.js'

const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Phone: one plain line under each KPI value (the full explanation stays behind the i).
const PHONE_HINT = { units: 'same as Sales page', rev: 'same as Sales page', lfl: 'SKUs sold in both years', tot: 'incl. new launches', l30: 'same SKUs vs same 30 d last year', q: 'same SKUs vs last year', avg: 'last 12 months', stock: 'of last 90 days' }
const f1 = v => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1))
const pctCls = v => (v == null ? 'dp-mut' : v >= 0 ? 'dp-good' : 'dp-bad')
const T_INFO = {
  months: 'Seasonality: 1.00 = an average month, higher = busier. Month demand is the sum of each SKU\'s units per in-stock day. A product with at least 18 months of stock history shows its own pattern; otherwise its category pattern is shown, lighter and tagged "category pattern".',
  unitsYoy: 'Units sold, year on year: ALL units sold on all channels (all order statuses) in the last 12 complete months compared with the 12 months before. Same query as the Sales page, so it equals the Sales page for the same dates and filters. Not stock-out adjusted.',
  revYoy: 'Gross revenue (inc GST), year on year: the same months, channels and statuses as the Sales page, so it equals the Sales page / Overview gross revenue for the same dates. Not stock-out adjusted.',
  yoyL: 'Demand year on year, like-for-like and stock-out adjusted: for each SKU, units sold divided by the days it was in stock, added up over the SKUs that sold in BOTH years, this year compared with last year. Demand channels only (D2C, Amazon, Flipkart, quick commerce, other marketplaces and EBO own retail stores).',
  yoyT: 'Demand year on year, total: the same measure over ALL SKUs. Total minus like-for-like is exactly the demand of new SKUs less dropped SKUs, so the two cannot contradict each other. For a single SKU, like-for-like and total are the same.',
  short: 'This pattern is built from under 3 years of history, so each calendar month has been seen only once or twice and a launch ramp can look like seasonality. Use it as a hint, not as a forecast.',
  mix: 'More than half of this year\'s demand comes from SKUs that were not in the like-for-like set (launched or restarted since last year). Read like-for-like for the existing range.',
  lfl: 'Like-for-like: SKUs that sold in both windows; each SKU\'s units per in-stock day, added up, compared with the same days last year.',
  total: 'Total: all SKUs (units per in-stock day, added up), including SKUs that did not exist last year and minus SKUs that stopped. Total minus like-for-like = new SKUs less dropped SKUs.',
}
const CSS = `
.dp-ts{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.dp-hm{display:flex;gap:3px;align-items:center}.dp-hm i{display:block;flex:1 1 0;min-width:34px;max-width:44px;height:28px;border-radius:5px;font-style:normal;font-size:11px;font-weight:600;text-align:center;line-height:28px;font-variant-numeric:tabular-nums}
.dp-hm.lt i{opacity:.55}
.dp-hh{display:flex;gap:3px;margin-top:4px}.dp-hh i{display:block;flex:1 1 0;min-width:34px;max-width:44px;text-align:center;font-style:normal;font-size:10.5px;color:var(--mu);font-weight:600;text-transform:none;letter-spacing:0}
.dp.phone .dp-hm i{min-width:0;max-width:none;height:20px;line-height:20px;font-size:0;border-radius:3px}.dp.phone .dp-hm{gap:2px;margin-top:6px}
.dp-hl{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--mu);margin:0 0 10px}
.dp-hl .sw{display:inline-flex;gap:2px}.dp-hl .sw i{display:block;width:30px;height:14px;border-radius:3px}
.dp-hl b{color:#18221d;font-weight:600}
.dp.phone .dp-hmm{display:flex;gap:2px;margin-top:2px}.dp.phone .dp-hmm i{flex:1;text-align:center;font-style:normal;font-size:9px;color:var(--mu)}
.dp-kpis.k8 .dp-kpi{padding:0 12px}.dp-kpis.k8 .dp-kpi .v{font-size:22px}
@media (max-width:1280px){.dp:not(.phone) .dp-kpis.k8{grid-auto-flow:row;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:12px}.dp:not(.phone) .dp-kpis.k8 .dp-kpi:nth-child(4n+1){border-left:0}.dp:not(.phone) .dp-kpis.k8 .dp-kpi:nth-child(3n+1){border-left:1px solid var(--ln)}}
.dp-nm{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.25}.dp-nm .dp-link{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:bottom}
.dp-tt th.hm,.dp-tt td.hm{position:relative;padding-right:26px}.dp-tt th.hm .dp-info{position:absolute;right:6px;top:50%;margin-top:-7px}
.dp-tt th.hm .dp-hh{margin:0}
.dp-tt .hm{min-width:470px;text-align:left}.dp-tt th.hm{text-align:left}
.dp-gn{font-variant-numeric:tabular-nums;font-weight:600}
.dp-cp{display:inline-block;margin-left:6px;font-size:9.5px;color:var(--mu);font-weight:500;white-space:nowrap}
.dp-mixchg{font-size:11px;color:var(--mu);font-weight:600;white-space:nowrap}
.dp.phone .dp-hmx{max-height:min(58vh,520px);overflow-y:auto;border:1px solid var(--ln);border-radius:10px;background:#fff}
.dp.phone .dp-hmx .hr{display:grid;grid-template-columns:minmax(62px,1.5fr) repeat(12,minmax(0,1fr));gap:2px;align-items:center;padding:3px 6px;min-height:30px;width:100%;border:0;border-bottom:1px solid #eef2ef;background:none;font:inherit;text-align:left;color:inherit}
.dp.phone .dp-hmx .hr.hd{position:sticky;top:0;z-index:2;background:#f8faf9;font-size:10px;font-weight:700;color:var(--mu);text-align:center;min-height:28px}
.dp.phone .dp-hmx .hr .nm{font-size:11.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dp.phone .dp-hmx .hr i{display:block;font-style:normal;font-size:9.5px;font-weight:600;line-height:22px;height:22px;border-radius:3px;text-align:center;font-variant-numeric:tabular-nums}
.dp.phone .dp-hmx .det{padding:6px 10px 8px;font-size:12px;border-bottom:1px solid #eef2ef;background:#f8faf9;display:grid;grid-template-columns:1fr 1fr;gap:2px 10px}
.dp.phone .dp-tcard{display:flex;align-items:center;gap:8px;width:100%;min-height:56px;padding:10px 12px;border:1px solid var(--ln);border-radius:12px;background:#fff;font:inherit;text-align:left;color:inherit;cursor:pointer}
.dp.phone .dp-tcard .nm{font-size:14px;font-weight:700;line-height:1.25}.dp.phone .dp-tcard .ct{font-size:11.5px;color:var(--mu)}
.dp.phone .dp-tcard .nums{display:grid;grid-template-columns:repeat(3,auto);gap:2px 14px;margin-top:6px;font-size:11.5px;color:var(--mu)}.dp.phone .dp-tcard .nums b{display:block;font-size:13px}
.dp.phone .dp-tcard .chev{margin-left:auto;font-size:20px;color:var(--mu)}
.dp-mo{font-size:11.5px;color:var(--mu);margin-top:10px;line-height:1.5}
.dp:not(.phone) .dp-hmt th.grp{text-align:center;height:28px}
.dp:not(.phone) .dp-hmt thead tr:nth-child(2) th{top:28px;height:34px}
.dp:not(.phone) .dp-hmt th.bl,.dp:not(.phone) .dp-hmt td.bl{border-left:1px solid #eef1ef}
.dp:not(.phone) .dp-hmt td{height:44px;padding:0 12px}
.dp:not(.phone) .dp-hmt .hm{min-width:0;padding-right:12px;text-align:left}
.dp:not(.phone) .dp-hmt th.hm .dp-info{position:static;margin-left:4px}
.dp:not(.phone) .dp-hmt .dp-hm i{max-width:none;min-width:30px;height:26px;line-height:26px;font-size:11px}
.dp:not(.phone) .dp-hmt .dp-hh i{max-width:none;min-width:24px;font-size:9.5px}
.dp:not(.phone) .dp-trendtw{max-height:560px}
`

function HeatLegend() {
  const stops = [0.6, 0.8, 1.0, 1.2, 1.4, 1.6]
  return <div className="dp-hl" data-testid="heat-legend" aria-label="Colour legend"><b>Seasonality index</b><span>Low</span><span className="sw">{stops.map(v => <i key={v} style={{ background: heatColor(v).bg }} title={v.toFixed(2)} />)}</span><span>High</span><span>· 1.00 = average month (middle colour); 1.30 = 30% above average</span></div>
}
function Heat({ r, showNums }) {
  if (!r.season) return <span className="dp-mut" style={{ fontSize: 11 }}>no pattern yet</span>
  return (
    <span style={{ display: 'block' }}>
      <span className={`dp-hm${r.seasonOwn ? '' : ' lt'}`} aria-label={`Seasonality of ${r.label}`}>
        {r.season.map((v, i) => { const c = heatColor(v); return <i key={i} style={{ background: c.bg, color: c.fg }} title={`${r.seasonOwn ? r.label : r.category} ${MONS[i]}: ${v?.toFixed(2)}`}>{showNums ? v.toFixed(2) : ''}</i> })}
      </span>
      {!showNums && <span className="dp-hmm" aria-hidden="true">{MLET.map((m, i) => <i key={i}>{m}</i>)}</span>}
      {!r.seasonOwn && <span className="dp-cp" style={{ display: 'block', marginLeft: 0, marginTop: 2 }} data-testid="cat-pattern">category pattern</span>}
      {r.seasonOwn && r.histMonths != null && r.histMonths < 36 && <span className="dp-cp" style={{ display: 'block', marginLeft: 0, marginTop: 2 }} data-testid="short-history">indicative · {r.histMonths} months of history<Info text={T_INFO.short} label="About short history" /></span>}
    </span>
  )
}
const Yt = ({ y, n = null }) => (<><G v={y.total} n={n} />{y.mixChanged && <span className="dp-mixchg" data-testid="mix-changed" style={{ display: 'block' }}>mostly new SKUs<Info text={T_INFO.mix} label="About mostly new SKUs" /></span>}</>)
// r30 (item 8): a blank growth cell on a product launched after the last-year window is "new" (nothing to compare with), not missing data. Ergo Furniture is mostly new launches.
const G = ({ v, d = 0, n = null }) => (v == null && n ? <span className="dp-gn dp-mut" title={`Launched ${n}: no same period last year to compare with`} data-testid="trend-new">new</span> : <span className={`dp-gn ${pctCls(v)}`}>{growthText(v, d)}</span>)

// Phone seasonality card (mockup screen 8): Category = full-width heatmap (all categories, J-D, 1 decimal, vertical scroll); Product / SKU = cards that open the product page.
function PhoneSeasonality({ level, setLevel, sort, setSort, q, setQ, rows, total, d }) {
  const [openRow, setOpenRow] = useState(null)
  const [more, setMore] = useState(20)
  const noun = level === 'category' ? 'category' : level === 'product' ? 'product' : 'SKU'
  const shown = level === 'category' ? rows : rows.slice(0, more)
  return (
    <Card title="Seasonality" info={`${T_INFO.months} ${INFO2.heatmap}${stockNote(d.summary, 'season')}`}>
      <div style={{ display: 'grid', gap: 8, marginBottom: 8 }}>
        <Seg value={level} onChange={v => { setLevel(v); setMore(20); setOpenRow(null) }} label="Level" options={TREND_LEVELS} />
        {level !== 'category' && <Seg value={sort} onChange={setSort} label="Sort" options={[['size', 'Biggest'], ['up', 'Growing'], ['down', 'Falling']]} />}
        <TableSearch value={q} onChange={setQ} shown={rows.length} total={total} label="Search trends table" placeholder={`Search ${noun}`} />
      </div>
      {rows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>Nothing to show for this view.</div> : level === 'category' ? (
        <div className="dp-hmx" data-testid="phone-heatmap">
          <div className="hr hd" aria-hidden="true"><span style={{ textAlign: 'left' }}>Category</span>{MLET.map((m, i) => <span key={i}>{m}</span>)}</div>
          {rows.map(r => (
            <div key={r.key}>
              <button type="button" className="hr" aria-expanded={openRow === r.key} onClick={() => setOpenRow(o => (o === r.key ? null : r.key))}>
                <span className="nm" title={r.label}>{r.label}</span>
                {r.season ? r.season.map((v, i) => { const c = heatColor(v); return <i key={i} style={{ background: c.bg, color: c.fg }}>{f1(v)}</i> }) : <span className="dp-mut" style={{ gridColumn: '2 / span 12', fontSize: 11 }}>no pattern yet</span>}
              </button>
              {openRow === r.key && (
                <div className="det">
                  <span className="dp-mut">Units sold YoY <G n={r.newSince} v={r.sales.unitsYoy} /></span><span className="dp-mut">Revenue YoY <G n={r.newSince} v={r.sales.revYoy} /></span>
                  <span className="dp-mut">Demand, same SKUs <G n={r.newSince} v={r.yoy.lfl} /></span><span className="dp-mut">Demand, all SKUs <G n={r.newSince} v={r.yoy.total} /></span>
                  <span className="dp-mut">30 days <G n={r.newSince} v={r.lfl.last30} /></span><span className="dp-mut">Quarter <G n={r.newSince} v={r.lfl.lastQuarter} /></span>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {shown.map(r => {
            const key = level === 'sku' ? r.product : r.key
            return (
              <button key={r.key} type="button" className="dp-tcard" onClick={() => d.openProduct(key)}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="nm">{r.label}</div>
                  <div className="ct">{level === 'sku' ? `${r.category || ''}${r.sub ? ` · ${r.sub}` : ''}` : r.category || ''}</div>
                  <div className="nums">
                    <span>12-month revenue<b>{inrShort(r.rev12m)}</b></span>
                    <span>Units YoY<b><G n={r.newSince} v={r.sales.unitsYoy} /></b></span>
                    <span>30 days<b><G n={r.newSince} v={r.lfl.last30} /></b></span>
                  </div>
                </div>
                <span className="chev" aria-hidden="true">›</span>
              </button>
            )
          })}
          {shown.length < rows.length && <button type="button" className="dp-btn" style={{ minHeight: 44 }} onClick={() => setMore(m => m + 20)}>Show more ({rows.length - shown.length} left)</button>}
        </div>
      )}
      <div className="dp-mo">1.0 = average month · above 1 = busier{level === 'category' ? ' · tap a row for its YoY' : ' · tap a card to open the product'}. {level !== 'category' && 'Lighter pattern = category pattern.'}</div>
    </Card>
  )
}

export default function TrendsTab({ d, phone }) {
  const [level, setLevel] = useState('category')
  const [sort, setSort] = useState('size')
  const [q, setQ] = useState('')
  const [tm, setTm] = useState({ k: '', n: PAGE })
  const tkey = `${level}|${sort}|${q}`
  const tmore = tm.k === tkey ? tm.n : PAGE
  const setTmore = fn => setTm({ k: tkey, n: fn(tmore) })
  const summary = d.summary
  const all = useLazyCompute(() => (summary ? Object.fromEntries(TREND_LEVELS.map(([k]) => [k, trendsRows(summary, k, { productGrowth: DM.productGrowth })])) : null), [summary])
  const gb = useMemo(() => (summary ? DM.growthBoth(summary) : null), [summary])
  const { rows, total } = useMemo(() => {
    let r = all?.[level] || []
    const val = x => x.lfl.last30 ?? x.total.last30
    if (sort === 'up') r = [...r].filter(x => val(x) != null).sort((a, b) => val(b) - val(a))
    else if (sort === 'down') r = [...r].filter(x => val(x) != null).sort((a, b) => val(a) - val(b))
    const total = r.length
    if (searchActive(q)) r = r.filter(x => matchSearch(q, x.label, x.category, x.product, x.sub, x.key))
    return { rows: level === 'sku' ? r.slice(0, 300) : r, total: level === 'sku' ? Math.min(total, 300) : total }
  }, [all, level, sort, q])
  const exportTrends = () => exportCSV(rows.map(r => ({
    [TREND_LEVELS.find(x => x[0] === level)[1]]: r.label, Category: r.category || '', 'Revenue 12m': Math.round(r.rev12m || 0),
    'Units YoY %': r.sales.unitsYoy == null ? '' : +(r.sales.unitsYoy * 100).toFixed(1), 'Revenue YoY %': r.sales.revYoy == null ? '' : +(r.sales.revYoy * 100).toFixed(1),
    'Demand YoY like-for-like %': r.yoy.lfl == null ? '' : +(r.yoy.lfl * 100).toFixed(1), 'Demand YoY total %': r.yoy.total == null ? '' : +(r.yoy.total * 100).toFixed(1),
    ...Object.fromEntries(MONS.map((m, i) => [`Seasonality ${m}`, r.season ? +r.season[i].toFixed(2) : ''])),
  })), `trends_${level}.csv`)
  useEffect(() => {
    if (!phone || !d.registerExport) return undefined
    return d.registerExport('trends', exportTrends)
  }, [phone, d.registerExport, rows, level]) // eslint-disable-line react-hooks/exhaustive-deps -- d.registerExport is read, d itself changes every render
  if (!all || !gb) return <><div className="dp-kpis"><SkelCard rows={1} title={false} /></div><SkelCard rows={8} /></>
  const g = summary.growth || {}
  const sy = summary.salesYoY?.all || null, yAll = summary.yoy?.all || null
  const ymName = x => (x ? `${MONS[+x.slice(5, 7) - 1]} ${x.slice(0, 4)}` : '')
  const span = (st, en) => `${ymName(st)}–${ymName(en)}`
  const sw = summary.salesYoY?.windows, yw2 = summary.yoy?.windows
  const salesPer = sw ? `${span(sw.thisStart, sw.thisEnd)} vs prior 12 months` : '12 months vs prior 12 months'
  const demPer = yw2?.thisStart ? `${span(yw2.thisStart, yw2.thisEnd)} vs prior 12 months` : salesPer
  const L = gb.likeForLike, Tt = gb.total
  const name = r => (level === 'product' ? <ProductLink d={d} k={r.key}>{r.label}</ProductLink> : level === 'sku' ? <ProductLink d={d} k={r.product}>{r.label}</ProductLink> : <b>{r.label}</b>)
  const tone = v => (v == null ? '' : v >= 0 ? 'good' : 'bad')
  return (
    <>
      <style>{CSS}</style><VariantCss />
      <div className={phone ? 'dp-kpis k8' : 'dp-kpis r2'} data-testid="trends-kpis">
        {phone ? <>
        <Kpi label="Units sold YoY" value={growthText(sy?.unitsYoy)} tone={tone(sy?.unitsYoy)} sub={PHONE_HINT.units} info={`${T_INFO.unitsYoy} ${salesPer}. All categories.`} />
        <Kpi label="Revenue YoY" value={growthText(sy?.revYoy)} tone={tone(sy?.revYoy)} sub={PHONE_HINT.rev} info={`${T_INFO.revYoy} ${salesPer}. All categories.`} />
        <Kpi label="Demand, same SKUs" value={growthText(yAll?.lfl)} tone={tone(yAll?.lfl)} sub={PHONE_HINT.lfl} info={`${T_INFO.yoyL} ${demPer}. For-sale products only; Spare Parts and spare covers are left out.${stockNote(summary, 'yoy')}`} />
        <Kpi label="Demand, all SKUs" value={growthText(yAll?.total)} tone={tone(yAll?.total)} sub={PHONE_HINT.tot} info={`${T_INFO.yoyT} ${demPer}. For-sale products only; Spare Parts and spare covers are left out.${stockNote(summary, 'yoy')}`} />
        <Kpi label="Last 30 days" value={growthText(L.last30)} tone={tone(L.last30)} sub={PHONE_HINT.l30} info={`${INFO2.gLast30} ${INFO2.gLikeForLike}${stockNote(summary, 'yoy')} All SKUs: ${growthText(Tt.last30)}.`} />
        <Kpi label="Last quarter" value={growthText(L.lastQuarter)} tone={tone(L.lastQuarter)} sub={PHONE_HINT.q} info={`${INFO2.gQuarter} ${INFO2.gLikeForLike} All SKUs: ${growthText(Tt.lastQuarter)}.`} />
        <Kpi label="Avg monthly growth" value={growthText(g.avgMonthlyGrowth12m, 1)} tone={tone(g.avgMonthlyGrowth12m)} sub={PHONE_HINT.avg} info={INFO2.gAvgMonthly} />
        <Kpi label="Days in stock" value={g.inStockDaysShare90 == null ? '–' : `${Math.round(g.inStockDaysShare90 * 100)}%`} tone={g.inStockDaysShare90 < 0.8 ? 'warn' : ''} sub={g.stockKnownDays90 != null && g.stockKnownDays90 < 90 ? `of last ${g.stockKnownDays90} known days` : PHONE_HINT.stock} info={INFO2.gInStock + stockNote(summary, 'days')} />
        </> : <>
        <Kpi label="Units sold YoY" value={growthText(sy?.unitsYoy)} tone={tone(sy?.unitsYoy)} sub="vs prior 12 months" subTitle={`${salesPer} · all channels, as on the Sales page`} info={`${T_INFO.unitsYoy} All categories.`} />
        <Kpi label="Revenue YoY" value={growthText(sy?.revYoy)} tone={tone(sy?.revYoy)} sub="inc GST, as on Sales" subTitle={`${salesPer} · inc GST, as on Sales / Overview`} info={`${T_INFO.revYoy} All categories.`} />
        <Kpi label="Demand YoY (LFL)" value={growthText(yAll?.lfl)} tone={tone(yAll?.lfl)} sub="like-for-like" subTitle={`${demPer} · like-for-like, stock-out adjusted`} info={`${T_INFO.yoyL} For-sale products only; Spare Parts and spare covers are left out.${stockNote(summary, 'yoy')}`} />
        <Kpi label="Demand YoY (all)" value={growthText(yAll?.total)} tone={tone(yAll?.total)} sub="incl. new SKUs" subTitle={`${demPer} · incl. new SKUs`} info={`${T_INFO.yoyT} For-sale products only; Spare Parts and spare covers are left out.${stockNote(summary, 'yoy')}`} />
        <Kpi label="Last 30 d (LFL)" value={growthText(L.last30)} tone={tone(L.last30)} sub={`total ${growthText(Tt.last30)}`} subTitle={`vs same 30 days last year · total ${growthText(Tt.last30)}`} info={`${INFO2.gLast30} ${INFO2.gLikeForLike}`} />
        <Kpi label="Last qtr (LFL)" value={growthText(L.lastQuarter)} tone={tone(L.lastQuarter)} sub={`total ${growthText(Tt.lastQuarter)}`} subTitle={`vs same quarter last year · total ${growthText(Tt.lastQuarter)}`} info={`${INFO2.gQuarter} ${INFO2.gLikeForLike}`} />
        <Kpi label="Monthly growth" value={growthText(g.avgMonthlyGrowth12m, 1)} tone={tone(g.avgMonthlyGrowth12m)} sub="last 12 months, LFL" subTitle="last 12 months, month on month, like-for-like" info={INFO2.gAvgMonthly} />
        <Kpi label={g.stockKnownDays90 != null && g.stockKnownDays90 < 90 ? `In stock (${g.stockKnownDays90} d)` : 'In stock (90 d)'} value={g.inStockDaysShare90 == null ? '–' : `${Math.round(g.inStockDaysShare90 * 100)}%`} tone={g.inStockDaysShare90 < 0.8 ? 'warn' : ''} sub={g.stockKnownDays90 != null && g.stockKnownDays90 < 90 ? `known days since ${stockFromText(summary)}` : 'rest had no stock'} subTitle={g.stockKnownDays90 != null && g.stockKnownDays90 < 90 ? `known days since ${stockFromText(summary)}, rest had no stock` : 'last 90 days, rest had no stock'} info={INFO2.gInStock + stockNote(summary, 'days')} />
        </>}
      </div>
      {phone ? <PhoneSeasonality {...{ level, setLevel, sort, setSort, q, setQ, rows, total, d }} /> : <Card inlineSub title="Trends & seasonality" sub={`· ${level === 'category' ? `${rows.length} categories` : level === 'sku' ? `top ${n0(rows.length)} SKUs by 12-month revenue` : `${n0(rows.length)} products`}`} info={`${INFO2.heatmap} ${INFO2.gLikeForLike}${stockNote(summary, 'season')}`}
        ctl={<span className="dp-ts">
          <Seg value={level} onChange={setLevel} label="Level" options={TREND_LEVELS} />
          <Seg value={sort} onChange={setSort} label="Sort" options={[['size', 'Biggest'], ['up', 'Growing'], ['down', 'Falling']]} />
          {!phone && <TableSearch value={q} onChange={setQ} shown={rows.length} total={total} label="Search trends table" small />}
          {!phone && <button type="button" className="dp-btn" onClick={exportTrends} title="Download trends as CSV">Export</button>}
        </span>}>
        {phone && <div className="dp-tsearch-row"><TableSearch value={q} onChange={setQ} shown={rows.length} total={total} label="Search trends table" /></div>}
        {phone ? <HeatLegend /> : <div className="dp-frow"><HeatLegend /><span className="dp-mut">{monthsUsedText(summary)}</span></div>}
        {phone ? (
          <Table rows={rows} cols={[]} phone fill rowH={44} limit={20} rowKey={r => r.key} empty="Nothing to show for this view."
            phoneRow={r => (
              <div style={{ width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{name(r)}</span><span className="dp-mut" style={{ fontSize: 11 }}>{inrShort(r.rev12m)}</span></div>
                <Heat r={r} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 10px', fontSize: 12, marginTop: 6 }}>
                  <span className="dp-mut">Units sold YoY <G n={r.newSince} v={r.sales.unitsYoy} /></span><span className="dp-mut">Revenue YoY <G n={r.newSince} v={r.sales.revYoy} /></span>
                  <span className="dp-mut">Demand YoY · like-for-like <G n={r.newSince} v={r.yoy.lfl} /></span><span className="dp-mut">Demand YoY · total <Yt y={r.yoy} n={r.newSince} /></span>
                  <span className="dp-mut">30 days · like-for-like <G n={r.newSince} v={r.lfl.last30} /></span><span className="dp-mut">30 days · total <G n={r.newSince} v={r.total.last30} /></span>
                  <span className="dp-mut">Quarter · like-for-like <G n={r.newSince} v={r.lfl.lastQuarter} /></span><span className="dp-mut">Quarter · total <G n={r.newSince} v={r.total.lastQuarter} /></span>
                </div>
              </div>
            )} />
        ) : rows.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>Nothing to show for this view.</div> : (
          <div className="dp-tw dp-flush dp-trendtw"><table className="dp-tt dp-hmt">
            <thead>
              <tr>
                <th rowSpan={2} className="l">{TREND_LEVELS.find(x => x[0] === level)[1]}</th>
                <th className="grp hm">Seasonality (Jan → Dec)<Info text={T_INFO.months} label="About seasonality" /></th>
                <th className="grp bl" colSpan={2}>Sales YoY</th>
                <th className="grp bl" colSpan={2}>Demand YoY</th>
                <th className="grp bl" colSpan={2}>Last 30 days</th>
                <th className="grp bl" colSpan={2}>Last quarter</th>
              </tr>
              <tr>
                <th className="hm"><span className="dp-hh">{MONS.map((m, i) => <i key={i}>{m}</i>)}</span></th>
                <th className="bl">Units<Info text={T_INFO.unitsYoy} label="About units sold year on year" /></th>
                <th>₹<Info text={T_INFO.revYoy} label="About revenue year on year" /></th>
                <th className="bl">LFL<Info text={T_INFO.yoyL} label="About demand year on year like-for-like" /></th>
                <th>Total<Info text={T_INFO.yoyT} label="About demand year on year total" /></th>
                <th className="bl">LFL<Info text={T_INFO.lfl} label="About like-for-like" /></th>
                <th>Total<Info text={T_INFO.total} label="About total" /></th>
                <th className="bl">LFL<Info text={T_INFO.lfl} label="About like-for-like" /></th>
                <th>Total<Info text={T_INFO.total} label="About total" /></th>
              </tr>
            </thead>
            <tbody>{rows.slice(0, tmore).map(r => (
              <tr key={r.key}>
                <td className="l"><div className="dp-nm" title={r.label}>{name(r)}</div>{r.sub && <div className="dp-mut dp-nm" title={`${r.sub} · ${inrShort(r.rev12m)} / 12m`} style={{ fontSize: 11 }}>{r.sub} · {inrShort(r.rev12m)} / 12m</div>}</td>
                <td className="hm"><Heat r={r} showNums /></td>
                <td className="bl"><G n={r.newSince} v={r.sales.unitsYoy} /></td><td><G n={r.newSince} v={r.sales.revYoy} /></td><td className="bl"><G n={r.newSince} v={r.yoy.lfl} /></td><td><Yt y={r.yoy} n={r.newSince} /></td><td className="bl"><G n={r.newSince} v={r.lfl.last30} /></td><td><G n={r.newSince} v={r.total.last30} /></td><td className="bl"><G n={r.newSince} v={r.lfl.lastQuarter} /></td><td><G n={r.newSince} v={r.total.lastQuarter} /></td>
              </tr>))}</tbody>
          </table></div>
        )}
        {!phone && rows.length > 0 && <TableFoot shown={Math.min(tmore, rows.length)} total={rows.length} onMore={() => setTmore(m => m + PAGE)} />}
        <div className="dp-mo" data-testid="months-used">{monthsUsedText(summary)} {yoyWindowsText(summary)}{level !== 'category' && <div data-testid="pattern-legend" style={{ marginTop: 4 }}>Lighter = category pattern (this product has under 18 months of stock history).</div>}<Info text={INFO2.yoyCol + stockNote(summary, 'yoy')} label="About year-on-year" /></div>
      </Card>}
    </>
  )
}
