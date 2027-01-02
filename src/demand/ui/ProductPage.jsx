// Phone full product page (r8, mockup screens 4 and 5). Rendered by ProductPanel when `phone`; opened from any tab via d.openProduct(key).
// Same data helpers as the desktop panel (plan rows, skus, history); no cost / margin anywhere.
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBoxSize } from '../../shell/useBoxSize.js'
import { CheckChip, MutedTag, InvestigateChip } from './phoneUi.jsx'
import { investigateChipFor } from '../investigate.js'
import { checkChip, draftOf, notInStock, NOT_IN_STOCK_TAG, BLOCKED_INFO } from './checkFlags.js'
import { DpStyle, ActionLines, PlanningLine, Info, TableSearch, Skel, Sheet, StatusPill, PoAssumedBadge, n0, n1, dateShort, inrShort, cleanName } from './kit.jsx'
import { buildHistorySeries, demoHistory, STOCK_CHART_CAPTION, stockNote, historySpanText } from './diveHelpers.js'
import { skusOf, GrowthPair } from './variantUi.jsx'
import * as DM from '../index.js'
import { poNotes } from '../poNote.js'
import { bestWarningNote } from '../bestWarning.js'
import { lastRealVendor } from '../vendor.js'
import { productGrowthOf } from '../trends.js'
import { productStatusLine, productOrderMix, skuActions, mixText } from '../product.js'
import { coverText, coverDaysText } from '../plan.js'
import { INFO2 } from './infoText2.js'
import { BestHead, CustomRate, bestHeadline, bestAllText } from './rateUi.jsx'
import SkuNeedCard from './SkuNeedCard.jsx'
import { skuNeedModel, methodLabel } from '../skuNeed.js'
import { planSku, withSkuOverride } from '../plan.js'

import { bestWindowOf, resolveSkuRate, defaultChoice, estW } from '../rateChoice.js'
import { matchSearch, searchActive } from '../search.js'
import { exportCSV } from '../../utils.js'

const FIXTURE = import.meta.env.VITE_DEMAND_FIXTURE === '1'
const TAB_LABEL = { summary: 'Summary', planner: 'Order planner', critical: 'Critical & watch', supply: 'Supply vs demand', trends: 'Trends & seasonality', variants: 'Variant balance', slowdead: 'Slow & dead stock', marketing: 'Marketing plan' }
const EXPORT_TABS = new Set(['slowdead', 'trends'])
const SHOW_FIRST = 3

const CSS = `
.dp-pp .dp-gp{display:inline-flex;gap:12px;flex-wrap:wrap}.dp-pp .dp-ml{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:5px 0}.dp-pp .dp-ml b{text-align:right;min-width:0;overflow-wrap:anywhere}
.dp-pp{position:fixed;inset:0;z-index:1000;background:var(--bg,#f3f6f4);display:flex;flex-direction:column;overflow:hidden}
.dp-pp-h{background:#1f5a3d;color:#fff;padding:calc(10px + env(safe-area-inset-top,0px)) 16px 14px;border-radius:0 0 22px 22px;flex:none}
.dp-pp-back{border:0;background:none;color:#cfe3d6;font:inherit;font-size:13px;padding:6px 0;min-height:40px;cursor:pointer;display:block}
.dp-pp-h h2{margin:0;font-size:20px;font-weight:700;line-height:1.2}.dp-pp-h .sub{font-size:12px;color:#cfe3d6;margin-top:4px}
.dp-pp-body{flex:1;overflow-y:auto;padding:12px 12px 24px;display:flex;flex-direction:column;gap:12px;-webkit-overflow-scrolling:touch}
.dp-pp-foot{flex:none;display:flex;gap:10px;padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px));background:#fff;border-top:1px solid var(--ln)}
.dp-pp-foot .dp-btn{flex:1;min-height:44px;font-weight:600;font-size:13.5px}
.dp-pp-st{border-radius:14px;padding:12px 14px;font-size:13.5px;line-height:1.5}
.dp-pp-st.bad{background:#fbeceb;border:1px solid #f2cfcb}.dp-pp-st.warn{background:#fdf3df;border:1px solid #f0dcae}.dp-pp-st.ok{background:#e9f4ee;border:1px solid #cfe3d6}
.dp-pp-st b.h{color:var(--bad)}.dp-pp-st.warn b.h{color:#a8601a}.dp-pp-st.ok b.h{color:var(--g)}
.dp-pp-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.dp-pp-t{background:#fff;border:1px solid var(--ln);border-radius:12px;padding:8px 10px;min-width:0}.dp-pp-t .k{font-size:11px;color:var(--mu)}.dp-pp-t .v{font-size:17px;font-weight:700;margin-top:2px}
.dp-pp-rates{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.dp-pp-r{background:#f6f9f7;border:1px solid var(--ln);border-radius:12px;padding:8px 9px;text-align:left;font:inherit;min-height:56px;cursor:pointer;min-width:0}
.dp-pp-r .k{font-size:10.5px;color:var(--mu)}.dp-pp-r .v{font-size:16px;font-weight:700;margin-top:2px}
.dp-pp-r.on{background:#fff;border:2px solid var(--g);padding:7px 8px}
.dp-pp-sku{border:1px solid var(--ln);border-radius:14px;padding:10px 12px;background:#fff}
.dp-pp-sku .hd{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.dp-pp-sku .nm{font-weight:700;font-size:13.5px;word-break:break-all}.dp-pp-sku .sb{font-size:11.5px;color:var(--mu)}
.dp-pp-sku .g{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}
.dp-pp-sku .g>div{background:#f6f9f7;border-radius:9px;padding:6px 8px}.dp-pp-sku .g .k{font-size:10.5px;color:var(--mu);display:block}.dp-pp-sku .g b{font-size:14px}
.dp-pp-more{border:1.5px dashed #b9cfc1;background:#fafcfb;border-radius:12px;min-height:44px;font:inherit;font-weight:600;color:var(--g);cursor:pointer}
.dp-pp-chart{height:170px;width:100%;position:relative}
.dp-pp-ed{display:grid;grid-template-columns:1fr 1fr;gap:10px}.dp-pp-ed label{font-size:11px;color:var(--mu);display:block;margin-bottom:3px}
.dp-pp-ed .dp-sel,.dp-pp-ed .dp-in{width:100%;min-height:40px}
`

function MiniChart({ series, loading }) {
  const [ref, { w, h }] = useBoxSize({ w: 340, h: 170 })
  const bars = series.bars.slice(-104), fc = series.fc
  const max = Math.max(1, ...bars.map(b => b.units), ...fc.map(f => f.high))
  const L = 4, R = 4, T = 14, B = 16
  const n = bars.length + fc.length, pw = Math.max(10, w - L - R), ph = Math.max(10, h - T - B), step = n ? pw / n : pw, bw = Math.max(1.2, step * 0.74)
  const y = v => T + ph - (v / max) * ph, x = i => L + i * step
  const mid = fc.map((f, i) => `${x(bars.length + i) + step / 2},${y(f.mid)}`)
  return (
    <div className="dp-pp-chart" ref={ref}>
      {loading ? <Skel h={h} /> : <svg width={w} height={h} role="img" aria-label={`Weekly units, ${historySpanText(series.bars.length)}, with forecast`} style={{ display: 'block' }}>
        <defs><pattern id="dp-hatch-m" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#f7f9f8" /><line x1="0" y1="0" x2="0" y2="5" stroke="#d9dfdb" strokeWidth="1.6" /></pattern></defs>
        {bars.map((b, i) => b.unk && <rect key={`u${i}`} x={x(i)} y={T} width={step + 0.5} height={ph} fill="url(#dp-hatch-m)" />)}
        {bars.map((b, i) => b.oos && <rect key={`o${i}`} x={x(i)} y={T} width={step} height={ph} fill="#eceeed" />)}
        {bars.map((b, i) => <rect key={i} x={x(i) + (step - bw) / 2} y={y(b.units)} width={bw} height={Math.max(0.5, T + ph - y(b.units))} fill={b.oos ? '#c9d6cf' : '#5e9a78'} />)}
        {fc.length > 0 && <>
          <polygon points={[...fc.map((f, i) => `${x(bars.length + i) + step / 2},${y(f.high)}`), ...fc.map((f, i) => `${x(bars.length + i) + step / 2},${y(f.low)}`).reverse()].join(' ')} fill="#e0a43a" opacity=".2" />
          <polyline points={mid.join(' ')} fill="none" stroke="#b7791f" strokeWidth="2" strokeDasharray="5 3" />
          <text x={w - R} y={T - 3} textAnchor="end" fontSize="10.5" fill="#b7791f" fontWeight="700">Forecast</text></>}
        {bars.some(b => b.unk) && <text x={L + 3} y={T + 10} fontSize="9.5" fill="#8a948e">no stock data</text>}
        <text x={L} y={h - 3} fontSize="10" fill="#7c8781">{bars[0]?.w?.slice(0, 7) || ''}</text>
        <text x={w - R} y={h - 3} textAnchor="end" fontSize="10" fill="#7c8781">{bars.length ? bars[bars.length - 1].w.slice(0, 7) : ''}</text>
      </svg>}
    </div>
  )
}

// r12: per-SKU need / inbound / extra-short / order table (phone product page and laptop panel). Lines add up to the headline order.
export function WhyMix({ mix }) {
  return (
<div data-testid="why-mix">
    <div className="dp-mut" data-testid="why-mix-text" style={{ fontSize: 12.5, lineHeight: 1.5, marginBottom: 6 }}>{mixText(mix)}</div>
    <style>{'.dp-wm{width:100%;border-collapse:collapse}.dp-wm th,.dp-wm td{padding:4px 4px;text-align:right;font-size:12px;border-top:1px solid var(--ln)}.dp-wm th{font-size:10.5px;color:var(--mu);font-weight:600;border-top:0}.dp-wm .tot td{border-top:2px solid var(--ln)}'}</style>
    <table className="dp-wm"><thead><tr><th style={{ textAlign: 'left' }}>SKU</th><th>Need</th><th>Inbound</th><th style={{ minWidth: 118 }}>Extra / short</th><th>Order</th></tr></thead><tbody>
      {mix.lines.map(l => <tr key={l.sku} data-testid="why-mix-row"><td style={{ textAlign: 'left', wordBreak: 'break-all' }}>{l.sku.replace(/^FR-/, '')}</td><td>{n0(l.need)}</td><td>{n0(l.inbound)}{l.inbound > 0 && l.inboundEta && <div className="dp-mut" style={{ fontSize: 10.5 }}>{l.etaAssumed ? '~' : ''}{dateShort(l.inboundEta)}</div>}</td><td className={l.extra < -0.5 ? 'dp-bad' : ''} data-testid="why-mix-extra"><div data-testid="why-mix-after" style={{ fontSize: 11.5 }}>After inbound: {l.extra >= 0.5 ? `+${n0(l.extra)} extra` : l.extra <= -0.5 ? `−${n0(Math.abs(l.extra))} short` : '0'}</div>{l.shortUntil >= 1 && <div className="dp-bad" data-testid="why-mix-short" style={{ fontSize: 11.5 }}>Before {dateShort(l.inboundEta)}: short {n0(l.shortUntil)} u</div>}</td><td><b>{n0(l.order)}</b>{Math.abs(l.rounding) >= 1 && l.order > 0 && <div className="dp-mut" style={{ fontSize: 10.5 }}>{l.rounding > 0 ? '+' : '−'}{n0(Math.abs(l.rounding))} rounding</div>}</td></tr>)}
      <tr className="tot"><td style={{ textAlign: 'left' }}><b>Total</b></td><td>{n0(mix.needTotal)}</td><td>{n0(mix.lines.reduce((a, l) => a + l.inbound, 0))}</td><td>{mix.haveTotal - mix.needTotal >= 0 ? '+' : '−'}{n0(Math.abs(mix.haveTotal - mix.needTotal))}</td><td><b>{n0(mix.total)}</b></td></tr>
    </tbody></table>
    <div className="dp-mut" style={{ fontSize: 11, marginTop: 4 }}>Need = rate x (lead + review) + safety. Extra / short = stock + putaway + inbound - backlog - need. "Before the ETA" = units sold before the inbound lands that stock does not cover.</div>
  </div>)
}

function Rate({ id, label, v, on, onPick }) {
  return <button type="button" className={`dp-pp-r${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onPick(id)}><span className="k">{label}{on ? ' ✓' : ''}</span><div className="v">{n1(v)}</div></button>
}
function Line({ label, v, tot, short }) { return <div className={`dp-ml${tot ? ' tot' : ''}`}><span style={short ? { flex: 'none', whiteSpace: 'nowrap' } : undefined}>{label}</span><b>{v}</b></div> }

export default function ProductPage({ d, p }) {
  const key = p.key
  const summary = d.summary
  const skus = useMemo(() => skusOf(summary, key), [summary, key])
  const live = skus.filter(s => !s.notForSale)
  const liveRows = p.rows.filter(r => !r.notForSale)
  const rows = liveRows.length ? liveRows : p.rows
  const bestW = bestWarningNote(p.rows)
  const poN = poNotes(p.rows)   // product level: any variant with a left-out / converted PO line
  const [res, setRes] = useState({ key: null, h: null })
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [edit, setEdit] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    let alive = true
    Promise.resolve(d.loadHistory(key)).then(async h => {
      if (FIXTURE) { await new Promise(r => setTimeout(r, 450)); if (!h?.weeks?.length) h = demoHistory(key, summary, d.today) }
      if (alive) setRes({ key, h })
    }).catch(() => { if (alive) setRes({ key, h: null }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d.loadHistory])
  const loading = res.key !== key
  const hist = res.key === key ? res.h : null
  const rateSum = f => live.reduce((a, s) => a + (s.rates?.[f] || 0), 0)
  const series = useMemo(() => buildHistorySeries(hist?.weeks || [], { forecast: rateSum('forecast'), low: rateSum('forecastLow'), high: rateSum('forecastHigh') }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hist, skus])

  const status = productStatusLine(p, d.today, dateShort, inrShort)
  const mix = productOrderMix(p.rows, d.qtyEdits)
  const orderTotal = mix.total
  const inbound = rows.reduce((a, r) => a + (r.openPo || 0), 0)
  const skuMap = useMemo(() => new Map(skus.map(s => [s.sku, s])), [skus])
  const draft = draftOf(skuMap, rows)
  const admin = !!d.access?.admin
  const nextEta = rows.map(r => r.inboundEta).filter(Boolean).sort()[0]
  const cover = p.stock <= 0 ? 0 : p.coverDays ?? null   // same run-out calculation as the status line (product.js productRunOut)
  const method = rows.find(r => r.orderQty > 0)?.method || rows[0]?.method
  // r15: Best = the product's own best window (payload summary.products[].bestW) at the page-wide window; the planning rate of a Best product = sum of the SKUs' own windows.
  const ch = d.rateChoice || defaultChoice()
  const prodEntry = (summary?.products || []).find(x => x.key === key) || null
  const bestSkuSum = live.reduce((a, s) => a + resolveSkuRate(s, { ...ch, method: 'best' }, { summary }).rate, 0)
  const bestP = bestWindowOf(prodEntry, ch.window, ch.excludeSale)
  const planned = rows.reduce((a, r) => a + (r.rate || 0), 0)
  const customOn = ch.custom?.product?.[key] != null
  const rc = { now: rateSum('now'), normal: rateSum('normal'), best: bestP ? bestP.rate : bestSkuSum, forecast: rateSum('forecast') }
  const estCount = live.filter(s => estW(s, ch.window)).length
  // Order total if the whole product were planned at each method (the active method = the headline itself).
  const mt = useMemo(() => {
    const out = { forecast: 0, normal: 0, best: 0 }
    if (!d.controls) return out
    for (const r of rows) { const s = skus.find(x => x.sku === r.sku); if (!s) continue; for (const m of ['forecast', 'normal', 'best']) out[m] += planSku(s, withSkuOverride(d.controls, s.sku, { method: m }), d.today, summary).orderQty }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, skus, d.controls, d.today])
  const activeM = customOn ? null : method
  const mtShown = { forecast: activeM === 'forecast' ? orderTotal : mt.forecast, normal: activeM === 'normal' ? orderTotal : mt.normal, best: activeM === 'best' ? orderTotal : mt.best }
  const methodsList = [['forecast', 'Forecast'], ['normal', 'Normal'], ['best', `Best ${ch.window}d`]].map(([id, label]) => ({ id, label, total: mtShown[id], on: activeM === id }))
  const planText = customOn || (method || 'forecast') !== 'forecast' ? methodLabel(ch, customOn ? 'custom' : method) : null
  const pg = productGrowthOf(summary, key, DM.productGrowth)
  const gbProd = { likeForLike: { last30: pg.lfl.last30, lastQuarter: pg.lfl.lastQuarter }, total: { last30: pg.total.last30, lastQuarter: pg.total.lastQuarter } }
  const gbAll = DM.growthBoth(summary)
  const primary = rows.find(r => r.orderQty > 0) || rows[0]
  const first = skus.find(s => s.sku === primary?.sku) || live[0] || skus[0]
  const vendor = lastRealVendor([first, ...rows, ...skus].filter(Boolean))
  const grn = hist?.lastGrn || DM.productLastGrn(skus)
  const lt = Math.round(Math.max(0, ...rows.map(r => r.lt || 0)))
  const seasonal = rows.some(r => r.lifecycle === 'Seasonal') ? 'Seasonal' : p.lifecycle
  const planning = !EXPORT_TABS.has(d.tab)
  const back = d.openFrom || TAB_LABEL[d.tab] || 'Back'

  const skuRows = useMemo(() => {
    const m = [...p.rows].map(r => { const s = skus.find(x => x.sku === r.sku) || {}; return { ...r, colour: s.colour ?? r.colour, size: s.size ?? r.size } })
    m.sort((a, b) => (b.orderQty || 0) - (a.orderQty || 0) || (b.stock || 0) - (a.stock || 0))
    return m
  }, [p.rows, skus])
  const needModel = useMemo(() => skuNeedModel(skuRows, d.qtyEdits, dateShort), [skuRows, d.qtyEdits])
  const shown = searchActive(q) ? skuRows.filter(r => matchSearch(q, r.sku, r.colour, r.size, p.name, p.category)) : skuRows
  const vis = all || searchActive(q) ? shown : shown.slice(0, SHOW_FIRST)

  const addPo = () => { if (!d.setQtyEdit) return; let n = 0; for (const r of rows) if (r.orderQty > 0) { d.setQtyEdit(r.sku, r.orderQty); n++ } setMsg(n ? `${n0(p.orderUnits)} units across ${n} SKU${n > 1 ? 's' : ''} added to the PO draft.` : 'Nothing to order for this product.') }
  const doExport = () => exportCSV(skuRows.map(r => ({ product: p.name, sku: r.sku, status: r.status, stock: Math.round(r.stock || 0), rate_per_day: Math.round((r.rate || 0) * 10) / 10, order_qty: r.orderQty || 0, ...DM.rateColumns(r) })), `${key.replace(/[^\w-]+/g, '_')}.csv`)
  const setM = m => {
    if (m === 'custom') { d.setRateChoice(p => ({ ...p, custom: { ...p.custom, product: { ...p.custom.product, [key]: Math.round(planned * 10) / 10 } } })); return }
    d.setProductOverride && d.setProductOverride(key, { method: m })
  }
  const po = d.controls?.productOverrides?.[key] || {}
  const setP = (k, v) => d.setProductOverride && d.setProductOverride(key, { [k]: v === '' ? null : Number(v) })

  return createPortal(
    <div className="dp phone dp-pp" role="dialog" aria-label={`${p.name} product page`}>
      <DpStyle /><style>{CSS}</style>
      <div className="dp-pp-h">
        <button type="button" className="dp-pp-back" onClick={d.closeProduct}>‹ {back}</button>
        <h2>{cleanName(p.name)}</h2>
        <div className="sub">{[p.category, p.source, `${p.abc}${first?.xyz || ''}`, seasonal, `lead ${lt} d`].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="dp-pp-body">
        <PlanningLine d={d} />
        <div className={`dp-pp-st ${status.tone}`} data-testid="pp-status"><b className="h">{status.head}</b> {status.parts.join(' ')}</div>
        <div className="dp-pp-tiles">
          <div className="dp-pp-t"><span className="k">Stock</span><div className="v">{n0(p.stock)}</div></div>
          <div className="dp-pp-t"><span className="k">Inbound</span><div className="v">{n0(inbound)}</div></div>
          <div className="dp-pp-t"><span className="k">Cover</span><div className={`v${cover === 0 ? ' dp-bad' : ''}`}>{cover == null ? '–' : coverDaysText(cover)}</div></div>
          <div className="dp-pp-t"><span className="k">Order</span><div className="v">{n0(orderTotal)}</div></div>
        </div>

        <section className="dp-card" aria-label="Weekly demand">
          <div className="dp-ct"><div><h3>Weekly demand, {historySpanText(series.bars.length)}</h3></div><Info text={INFO2.dvChart + ' Hatched = no stock data.' + stockNote(summary, 'chart')} label="About the history chart" /></div>
          <MiniChart series={series} loading={loading} />
          <div className="dp-mut" style={{ fontSize: 11, marginTop: 4 }}>{STOCK_CHART_CAPTION}</div>
        </section>

        <section className="dp-card" aria-label="Sale rate">
          <div className="dp-ct"><div><h3>Sale rate (units/day)</h3></div><Info text={`Tap a rate to plan this product with it. Now = last 30 in-stock days. Normal = a typical in-stock day. ${INFO2.dvBest} Forecast = what we expect next. Custom = your own average sale per day.${stockNote(summary)}`} label="About sale rates" /></div>
          <div className="dp-pp-rates">
            {[['now', 'Now'], ['normal', 'Normal'], ['best', 'Best'], ['forecast', 'Forecast']].map(([id, label]) => <Rate key={id} id={id} label={label} v={rc[id]} on={!customOn && method === id} onPick={setM} />)}
            <div className={`dp-pp-r${customOn ? ' on' : ''}`} data-testid="pp-custom-card"><span className="k">Custom{customOn ? ' ✓' : ''}</span><div className="v">{customOn ? n1(ch.custom.product[key]) : '–'}</div></div>
          </div>
          <BestHead d={d} />
          <div style={{ fontSize: 12, marginTop: 2 }} data-testid="pp-best-line"><b>{bestHeadline(prodEntry, ch) || `Best ${ch.window}-day: ${n1(rc.best)}/day`}</b></div>
          <div className="dp-mut" data-testid="pp-best-all" style={{ fontSize: 11.5 }}>{bestAllText(prodEntry, ch.excludeSale)}{estCount > 0 ? ` · ${estCount} SKU${estCount > 1 ? 's' : ''} est. from product` : ''}</div>
          <div style={{ marginTop: 8 }}><div className="dp-mut" style={{ fontSize: 11.5, marginBottom: 2 }}>Your own average sale per day for this product (spread over its SKUs by sales share)</div><CustomRate d={d} scope="product" id={key} shown={planned} /></div>
          <div style={{ fontSize: 12, marginTop: 8, lineHeight: 1.6 }}>
            <span className="dp-mut">Growth vs last year: </span><span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap' }}><GrowthPair gb={gbProd} info={false} /></span>
            <div><span className="dp-mut">All products: </span><span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap' }}><GrowthPair gb={gbAll} info={false} /></span></div>
          </div>
        </section>

        {bestW && <div className="dp-mut" data-testid="best-warning-note" title={bestW.title} style={{ fontSize: 12, margin: '0 4px' }}>{bestW.text}</div>}
        <SkuNeedCard model={needModel} planText={planText} forecastTotal={mt.forecast} methods={methodsList} onPick={setM} onForecast={() => setM('forecast')} />
        {msg && <div className="dp-mut" style={{ fontSize: 12, marginTop: -4 }}>{msg}</div>}

        <section className="dp-card" aria-label="Vendor and stock">
          <Line short label="Vendor (last PO)" v={vendor || '–'} />
          <Line short label="Last GRN" v={grn?.date ? `${dateShort(grn.date)} · ${n0(grn.qty)} units` : '–'} />
          <Line short label={<>Open POs<Info text={INFO2.openPos} label="About open POs" /></>} v={inbound > 0 ? `${n0(inbound)} units${nextEta ? ` · ${dateShort(nextEta)}` : ''}` : 'None'} />
          {rows.some(r => r.poChip) && <div style={{ textAlign: 'right' }}><PoAssumedBadge /></div>}
          {poN.leftN > 0 && <div className="dp-mut" data-testid="po-leftout-note" style={{ fontSize: 11.5, textAlign: 'right' }}>{poN.leftText}</div>}
          {poN.convN > 0 && <div className="dp-mut" data-testid="po-converted-note" style={{ fontSize: 11.5, textAlign: 'right' }}>{poN.convText}</div>}
          {poN.etaN > 0 && <div className="dp-mut" data-testid="po-eta-passed-note" style={{ fontSize: 11.5, textAlign: 'right' }}>{poN.etaText}</div>}
          {draft > 0 && <div className="dp-mut" data-testid="draft-po-line" style={{ fontSize: 11.5, textAlign: 'right' }}>Draft PO: {n0(draft)} units (not counted)</div>}
        </section>

        <section aria-label="SKUs" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><h3 style={{ margin: 0, fontSize: 15 }}>SKUs ({skuRows.length})</h3><span className="dp-mut" style={{ fontSize: 11.5 }}>sorted by order qty</span></div>
          <TableSearch value={q} onChange={setQ} shown={shown.length} total={skuRows.length} label="Search SKUs" placeholder="Search SKU, colour or size" />
          {shown.length === 0 && <div className="dp-mut" style={{ fontSize: 12 }}>No SKU matches your search.</div>}
          {vis.map(r => (
            <div key={r.sku} className="dp-pp-sku" data-testid="pp-sku">
              <div className="hd"><div><div className="nm">{r.sku}<CheckChip chip={checkChip(summary, [r], admin)} /><InvestigateChip chip={investigateChipFor(skuMap, [r], !d.access?.marketingOnly)} />{notInStock(skuMap, r) && <MutedTag testid="not-in-stock-tag">{NOT_IN_STOCK_TAG}</MutedTag>}</div><div className="sb">{[r.colour, r.size].filter(Boolean).join(' · ') || '–'}</div></div><StatusPill status={r.status} /></div>
              <div className="g"><div><span className="k">Stock</span><b>{n0(r.stock)}</b></div><div><span className="k">Rate/day</span><b>{n1(r.rate)}</b></div><div><span className="k">Order qty</span><b>{n0(r.orderQty)}</b></div></div>
              <div className="g" data-testid="pp-sku-inbound"><div><span className="k">Inbound</span><b>{n0(r.openPo)}</b>{r.openPo > 0 && <span className="dp-mut" style={{ fontSize: 11 }}> · {r.inboundEtaAssumed ? '~' : ''}{dateShort(r.inboundEtaUsed)}</span>}</div><div><span className="k">Cover</span><b className={r.coverDays != null && r.coverDays < 14 ? 'dp-bad' : ''}>{r.stock <= 0 && !(r.coverDays > 0) ? 'OOS' : coverText(r)}</b></div><div><span className="k">Gap</span><b className={r.gapDays > 0 ? 'dp-bad' : ''}>{r.gapDays > 0 ? `${n0(r.gapDays)} d` : '–'}</b></div></div>
              <div className="dp-mut" data-testid="pp-sku-rate" style={{ fontSize: 11.5, marginTop: 4 }}>{r.rateCustom ? <b>Custom (your rate)</b> : r.rateType === 'best' ? `Best ${r.rateWindow?.size ?? d.rateChoice.window}-day${r.rateWindow?.start ? ` · ${dateShort(r.rateWindow.start)}–${dateShort(r.rateWindow.end)}` : ''}${r.rateEst ? ' · est. from product' : ''}` : `Planning at ${r.rateType}`}</div>
              <div style={{ marginTop: 4 }}><CustomRate d={d} scope="sku" id={r.sku} shown={r.rate} testid="sku-custom-rate" /></div>
              {r.gapDays > 0 && <div className="dp-bad" style={{ fontSize: 11.5, marginTop: 4 }}>Out of stock {n0(r.gapDays)} days before new stock can arrive.</div>}
              <ActionLines lines={skuActions(r, dateShort)} testid="pp-expedite" size={12} />
              {admin && r.blockedStock > 0 && <div className="dp-mut" data-testid="pp-blocked" style={{ fontSize: 11.5, marginTop: 2 }}><MutedTag>Blocked {n0(r.blockedStock)}</MutedTag><Info text={BLOCKED_INFO} label="About blocked stock" /></div>}
            </div>))}
          {!all && !searchActive(q) && shown.length > SHOW_FIRST && <button type="button" className="dp-pp-more" onClick={() => setAll(true)}>Show {shown.length - SHOW_FIRST} more SKUs</button>}
        </section>
      </div>
      <div className="dp-pp-foot">
        {planning ? <>
          <button type="button" className="dp-btn pri" disabled={!(p.orderUnits > 0)} onClick={addPo}>Add to PO draft</button>
          <button type="button" className="dp-btn" onClick={() => setEdit(true)}>Edit rate / days</button>
        </> : <>
          <button type="button" className="dp-btn pri" onClick={doExport}>Export</button>
          <button type="button" className="dp-btn" onClick={d.closeProduct}>Close</button>
        </>}
      </div>
      <Sheet open={edit} onClose={() => setEdit(false)} title="Edit rate / days">
        <div className="dp-mut" style={{ fontSize: 12, marginBottom: 10 }}>Applies to every SKU of {cleanName(p.name)}. Clear a box to go back to the default.</div>
        <div className="dp-pp-ed">
          <div><label>Planning rate</label><select className="dp-sel" aria-label="Planning rate" value={method || 'forecast'} onChange={e => setM(e.target.value)}>{['forecast', 'now', 'normal', 'best'].map(m => <option key={m} value={m}>{m}</option>)}</select></div>
          <div><label>Lead time (d)</label><input className="dp-in" type="number" min="0" inputMode="numeric" value={po.lt ?? ''} placeholder={String(lt)} onChange={e => setP('lt', e.target.value)} /></div>
          <div><label>Cover target (d)</label><input className="dp-in" type="number" min="0" inputMode="numeric" value={po.targetDoi ?? ''} placeholder={String(Math.round(primary?.targetDoi || 0))} onChange={e => setP('targetDoi', e.target.value)} /></div>
          <div><label>Safety (d)</label><input className="dp-in" type="number" min="0" inputMode="numeric" value={po.safetyDays ?? ''} placeholder={String(Math.round(primary?.safetyDays || 0))} onChange={e => setP('safetyDays', e.target.value)} /></div>
        </div>
        <button type="button" className="dp-btn pri" style={{ width: '100%', minHeight: 44, marginTop: 14 }} onClick={() => setEdit(false)}>Done</button>
      </Sheet>
    </div>, document.body)
}
