// Product deep-dive: side panel on laptop, bottom sheet on phone. Reads d.openKey; renders nothing when it is null.
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBoxSize } from '../../shell/useBoxSize.js'
import { DpStyle, ActionLines, Seg, Info, TableSearch, TableFoot, PAGE, NameCell, OrderByText, Skel, SkelCard, SourceChip, Pill, n0, n1, dateShort, inrShort } from './kit.jsx'
import { buildHistorySeries, axisTicks, whatIfs, airShip, demoHistory, splitShares, stockNote, variantTag } from './diveHelpers.js'
import { VariantBody, VariantCss, useVariantInputs, skusOf, evaluateProduct, skuLabel, StatusTag as StatusPill, GrowthPair, CostTag } from './variantUi.jsx'
import * as DM from '../index.js'
import { productGrowthOf } from '../trends.js'

const { growthBoth, coverText, backlogText, sortVariantRows } = DM
import { INFO2 } from './infoText2.js'
import { KPI_INFO } from './infoText.js'
import { BestSub } from './rateUi.jsx'
import { resolveSkuRate, defaultChoice, estW } from '../rateChoice.js'
import { matchSearch, searchActive } from '../search.js'
import MarketingTag from './MarketingTag.jsx'
import ProductPage, { WhyMix } from './ProductPage.jsx'
import { productOrderMix, skuActions, productStatusLine, airShipText } from '../product.js'
import { coverDaysText } from '../plan.js'
import { CheckChip, MutedTag, InvestigateChip } from './phoneUi.jsx'
import { investigateChipFor } from '../investigate.js'
import { checkChip, draftOf, notInStock, NOT_IN_STOCK_TAG, BLOCKED_INFO } from './checkFlags.js'
import { ruleText } from '../exports.js'
import { planningSummary } from '../choiceRates.js'
import { poNotes, poLineShort } from '../poNote.js'
import { bestWarningNote } from '../bestWarning.js'
import { lastRealVendor } from '../vendor.js'

const FIXTURE = import.meta.env.VITE_DEMAND_FIXTURE === '1'
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthLabel = w => { const [y, m] = w.split('-'); return `${MON[Number(m) - 1]} ${y.slice(2)}` }

const CSS = `
.dp-pnl-bg{position:fixed;inset:0;background:rgba(15,30,22,.35);z-index:800}
.dp-pnl{position:fixed;top:0;right:0;bottom:0;width:min(920px,64vw);min-width:560px;background:var(--bg,#f3f6f4);z-index:801;overflow:auto;box-shadow:-12px 0 40px rgba(0,0,0,.18);padding:0 20px 40px;display:flex;flex-direction:column;gap:14px}
.dp-pnl-h{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;position:sticky;top:0;z-index:5;background:var(--bg,#f3f6f4);padding:16px 0 10px;margin:0 0 -4px;border-bottom:1px solid var(--ln)}
.dp-pnl-h .acts{display:flex;gap:8px;align-items:center;flex-shrink:0}
.dp-pnl-h .m{font-size:12px}
.dp-pban{border-radius:10px;padding:9px 14px;font-size:13px;font-weight:600;background:#e4f1e9;color:#1f5a3d;border:1px solid #cfe5d8}.dp-pban.bad{background:#fbeceb;color:#8f2f25;border-color:#f0c8c3}.dp-pban.warn{background:#fff4dc;color:#7a5200;border-color:#efd79b}
.dp-p6{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));background:#fff;border:1px solid var(--ln);border-radius:12px}.dp-p6>div{padding:10px 14px;min-width:0;border-left:1px solid #eef2ef}.dp-p6>div:first-child{border-left:0}.dp-p6 .k{font-size:11.5px;color:var(--mu);white-space:nowrap}.dp-p6 .v{font-size:19px;font-weight:700;margin-top:2px;font-variant-numeric:tabular-nums;white-space:nowrap}.dp-p6 .h{font-size:11px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dp-pnl .dp-rc5{grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.dp-rc5 .dp-rcard{padding:9px 10px}.dp-rc5 .dp-rcard.on{padding:8px 9px}.dp-rc5 .v{font-size:18px}
.dp-pplan{font-size:12px;color:var(--mu);display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:-6px}.dp-pplan b{color:var(--ink,#1a2a21)}
.dp-pnl .dp-ct .dp-leg{margin:0;gap:12px}
.dp-pnl-h h2{margin:0;font-size:20px}.dp-pnl-h .m{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}
.dp-x{border:1px solid var(--ln);background:#fff;border-radius:10px;width:34px;height:34px;font-size:18px;cursor:pointer}
.dp-rc{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.dp.phone .dp-rc{grid-template-columns:repeat(2,1fr)}
.dp-rcard{background:#fff;border:1px solid var(--ln);border-radius:12px;padding:10px 12px;min-width:0}
.dp-rcard.on{border:2px solid var(--g);background:#f4f9f6;padding:9px 11px}
.dp-rcard .t{font-size:11.5px;color:var(--mu);display:flex;align-items:center}.dp-rcard .v{font-size:20px;font-weight:700;margin:2px 0}.dp-rcard .s{font-size:11px;color:var(--mu);line-height:1.35}
.dp-ml{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid #eef2ef;font-size:12.5px}.dp-ml b{font-variant-numeric:tabular-nums;white-space:nowrap}
.dp-ml.tot{border-bottom:0;font-size:14px;font-weight:700;padding-top:9px}
.dp-chartbox{height:230px;width:100%;position:relative}.dp.phone .dp-chartbox{height:200px}
.dp-leg{display:flex;gap:14px;font-size:11.5px;color:var(--mu);flex-wrap:wrap;margin-bottom:6px}.dp-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.dp-eg{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}.dp-eg label{font-size:11px;color:var(--mu);display:block}.dp.phone .dp-eg{grid-template-columns:1fr 1fr}
.dp-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:stretch}
.dp-pnl .dp-rcard .t{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:24px}.dp-pnl .dp-rcard .t .dp-seg{padding:1px;border-radius:8px}.dp-pnl .dp-rcard .t .dp-seg button{padding:2px 6px;font-size:11px;border-radius:6px}
.dp-pnl .dp-rcard .dp-cin{width:100%;min-height:34px;margin:4px 0 2px;font-size:17px;font-weight:700}
.dp-pnl .dp-rcard .dp-link{font-size:11.5px;font-weight:700;color:var(--g)}
.dp-pnl .dp-ratecard .dp-pplan{margin-top:12px;font-size:12.5px}.dp-pnl .dp-xs{display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.dp-gr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid #eef2ef}.dp-gr>div{min-width:0;font-size:12px}.dp-gr .k{display:block;color:var(--mu);font-size:11px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dp-gr .dp-gp{gap:8px;flex-wrap:nowrap;white-space:nowrap}@media(max-width:1400px){.dp-gr{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:12px}}
.dp-mixbox{margin-top:12px;padding-top:10px;border-top:1px solid #eef2ef}.dp-mixh{font-size:12.5px;margin-bottom:6px}
.dp-chr{display:grid;grid-template-columns:84px minmax(40px,1fr) auto;gap:12px;align-items:center}.dp-bar{display:block;height:5px;background:#eef2ef;border-radius:3px;overflow:hidden}.dp-bar s{display:block;height:100%;background:#5e9a78;border-radius:3px}
.dp-pnl .dp-vt3 td.dp-act{white-space:normal;min-width:120px}.dp-pnl .dp-vt3 td,.dp-pnl .dp-vt3 th{padding-left:8px;padding-right:8px}
.dp-pnl .dp-two>.dp-card{display:flex;flex-direction:column}
.dp-pnl .dp-ml{align-items:baseline}
.dp-pnl .dp-chartbox{width:auto}
.dp-pnl .dp-vt3 td.dp-act{vertical-align:middle;display:table-cell}.dp-pnl .dp-vt3 td.dp-act>span{display:block;line-height:1.35}
.dp.phone .dp-two{grid-template-columns:1fr}
`

function HistoryChart({ series, loading }) {
  const [ref, { w, h }] = useBoxSize({ w: 640, h: 230 })
  const { bars, fc, max } = series
  const L = 58, R = 8, T = 16, B = 20
  const n = bars.length + fc.length
  const pw = Math.max(10, w - L - R), ph = Math.max(10, h - T - B)
  const step = n ? pw / n : pw
  const bw = Math.max(1.2, step * 0.74)
  const y = v => T + ph - (v / max) * ph
  const x = i => L + i * step
  const ticks = axisTicks(bars, w < 480 ? 3 : 5)
  const fcX = x(bars.length)
  const top = fc.map((f, i) => `${x(bars.length + i) + step / 2},${y(f.high)}`)
  const bot = fc.map((f, i) => `${x(bars.length + i) + step / 2},${y(f.low)}`).reverse()
  const mid = fc.map((f, i) => `${x(bars.length + i) + step / 2},${y(f.mid)}`)
  return (
    <div className="dp-chartbox" ref={ref}>
      {loading ? <Skel h={h} /> : <svg width={w} height={h} role="img" aria-label="Weekly units since first sale with 13-week forecast" style={{ display: 'block' }}>
        {[0.5, 1].map(f => <g key={f}><line x1={L} x2={w - R} y1={y(max * f)} y2={y(max * f)} stroke="#eef2f0" /><text x={L - 6} y={y(max * f) + 3} textAnchor="end" fontSize="10.5" fill="#7c8781">{n0(max * f)}/wk</text></g>)}
        <defs><pattern id="dp-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#f7f9f8" /><line x1="0" y1="0" x2="0" y2="5" stroke="#d9dfdb" strokeWidth="1.6" /></pattern></defs>
        {bars.map((b, i) => b.unk && <rect key={`u${i}`} x={x(i)} y={T} width={step + 0.5} height={ph} fill="url(#dp-hatch)" />)}
        {bars.map((b, i) => b.oos && <rect key={`o${i}`} x={x(i)} y={T} width={step} height={ph} fill="#eceeed" />)}
        {bars.map((b, i) => <rect key={i} x={x(i) + (step - bw) / 2} y={y(b.units)} width={bw} height={Math.max(0.5, T + ph - y(b.units))} fill={b.oos ? '#c9d6cf' : '#5e9a78'}><title>{`Week of ${b.w}: ${b.units} units${b.oos ? ' (out of stock most of the week)' : ''}${b.unk ? ' (no stock data)' : ''}`}</title></rect>)}
        {fc.length > 0 && <>
          <polygon points={[...top, ...bot].join(' ')} fill="#e0a43a" opacity=".18" />
          <polyline points={mid.join(' ')} fill="none" stroke="#b7791f" strokeWidth="2" strokeDasharray="5 3" />
          <line x1={fcX} x2={fcX} y1={T} y2={T + ph} stroke="#9aa6a0" strokeDasharray="3 3" />
          <text x={fcX - 4} y={T + 8} textAnchor="end" fontSize="10.5" fill="#b7791f" fontWeight="700">Forecast (13 wks)</text></>}
        {ticks.map(t => <text key={t.i} x={x(t.i)} y={h - 5} fontSize="10.5" fill="#7c8781">{monthLabel(t.w)}</text>)}
      </svg>}
    </div>
  )
}

function RateCard({ title, v, sub, on, head }) {
  return <div className={`dp-rcard${on ? ' on' : ''}`}><div className="t"><span>{title}{on ? ' ✓' : ''}</span>{head}</div><div className="v">{v}<span style={{ fontSize: 11, fontWeight: 400, color: 'var(--mu)' }}> /day</span></div><div className="s">{sub}</div></div>
}

function Body({ d, p, phone }) {
  const key = p.key
  const summary = d.summary
  const skus = useMemo(() => skusOf(summary, key), [summary, key])
  const live = skus.filter(s => !s.notForSale)
  const primary = useMemo(() => [...(live.length ? live : skus)].sort((a, b) => (d.plan?.bySku?.[b.sku]?.orderQty || 0) - (d.plan?.bySku?.[a.sku]?.orderQty || 0) || (b.rev12m || 0) - (a.rev12m || 0))[0], [live, skus, d.plan])
  const [selSku, setSelSku] = useState(null)
  const [vq, setVq] = useState('')
  const [vmore, setVmore] = useState(PAGE)
  const [scope, setScope] = useState(null)   // where the single Custom input applies: 'sku' (this variant) or 'product'; null = follow what is already set
  // r29: pin the variant shown when the drawer opens. `primary` is re-ranked by order qty on every plan change, so typing a Custom rate
  // (which lowers that variant's order) used to jump the drawer to another variant: the typed value and its "reset" link vanished.
  // (Body is keyed by the product key, so this initial value is per product.)
  const [pinSku] = useState(() => primary?.sku ?? null)
  const sku = skus.find(s => s.sku === selSku) || skus.find(s => s.sku === pinSku) || primary
  const row = d.plan?.bySku?.[sku?.sku]
  const [res, setRes] = useState({ key: null, h: null, err: null })
  const [edit, setEdit] = useState(false)
  const [msg, setMsg] = useState(null)
  const vi = useVariantInputs()
  const mkMonth = d.marketing?.month ?? d.controls?.marketing?.month

  useEffect(() => {
    let alive = true
    Promise.resolve(d.loadHistory(key)).then(async h => {
      if (FIXTURE) { await new Promise(r => setTimeout(r, 450)); if (!h?.weeks?.length) h = demoHistory(key, summary, d.today) }
      if (alive) setRes({ key, h, err: null })
    }).catch(e => { if (alive) setRes({ key, h: null, err: e.message || 'Could not load history' }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d.loadHistory])
  const loading = res.key !== key
  const hist = res.key === key ? res.h : null

  const rateSum = f => live.reduce((a, s) => a + (s.rates?.[f] || 0), 0)
  const series = useMemo(() => buildHistorySeries(hist?.weeks || [], { forecast: rateSum('forecast'), low: rateSum('forecastLow'), high: rateSum('forecastHigh') }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hist, skus])
  const wi = useMemo(() => (sku && d.controls ? whatIfs(sku, d.controls, d.today, row, d.summary) : null), [sku, d.controls, d.today, row, d.summary])
  // r29: the Variant balance section works on SKUs carrying the page's planning rate, exactly like the Variant balance tab (r15 planningSummary);
  // on the raw payload rates the drawer showed other covers / "Result this month" / days to clear than the tab for the same product.
  const planSkus = useMemo(() => skusOf(planningSummary(summary, d.plan), key), [summary, d.plan, key])
  const evaluation = useMemo(() => {
    const e = evaluateProduct(planSkus, vi.get(key))
    return e
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planSkus, vi.inputs, key])
  const firstSale = skus.map(s => s.firstSale).filter(Boolean).sort()[0]
  const lt = row?.lt
  if (!sku || !row) return <SkelCard rows={6} />
  const vAll = sortVariantRows(p.rows.map(r => { const s = skus.find(x => x.sku === r.sku) || {}; return { ...r, colour: s.colour ?? r.colour, size: s.size ?? r.size, sizeKnown: s.sizeKnown } }))
  const skuMap = new Map(skus.map(s => [s.sku, s]))
  const mix = productOrderMix(p.rows, d.qtyEdits)
  const draftAll = draftOf(skuMap, vAll)
  const admin = !!d.access?.admin
  const vRows = searchActive(vq) ? vAll.filter(r => matchSearch(vq, r.sku, r.colour, r.size, p.name, p.category)) : vAll
  const vSearch = <TableSearch value={vq} onChange={setVq} shown={vRows.length} total={vAll.length} label="Search variants" placeholder="Search SKU, colour, size" />
  const cost = d.access?.cost
  const method = row.method
  const ch = d.rateChoice || defaultChoice()
  const rc = { ...(sku.rates || {}), best: resolveSkuRate(sku, { ...ch, method: 'best' }, { summary }).rate }   // r15: Best = this SKU's own window at the page-wide window
  const customSku = ch.custom?.sku?.[sku.sku] != null, customProd = ch.custom?.product?.[key] != null
  const rawLines = row.rate * (row.lt + row.review)
  const safetyLine = row.rate * row.targetDoi - rawLines
  const avail = row.stock + row.putaway + row.openPo
  const suspectQty = sku.openPoSuspectQty ?? sku.openPoRaw ?? null
  const gbAll = growthBoth(summary), gbCat = growthBoth(summary, sku.category)
  // whole product (all variants combined), never one variant
  const pg = productGrowthOf(summary, key, DM.productGrowth)
  const gbProd = { likeForLike: { last30: pg.lfl.last30, lastQuarter: pg.lfl.lastQuarter }, total: { last30: pg.total.last30, lastQuarter: pg.total.lastQuarter } }
  const noCost = row.orderCost == null && row.orderQty > 0
  const addPo = () => { if (d.setQtyEdit) { d.setQtyEdit(row.sku, row.orderQty); setMsg(`${n0(row.orderQty)} units of ${sku.sku} added to the PO draft.`) } }
  const chn = splitShares(hist?.channels90 || sku.channels90), wh = splitShares(hist?.warehouses || sku.stockByWh)
  const grn = hist?.lastGrn || (sku.lastGrn ? { date: sku.lastGrn, qty: sku.lastGrnQty } : null)
  const wiLine = (label, qty, extra) => <div className="dp-ml"><span>{label}</span><b>{qty == null ? '–' : n0(qty)}{extra}</b></div>
  const delta = (q) => (q == null || wi == null ? null : <span className={q - wi.base <= 0 ? 'dp-good' : 'dp-bad'} style={{ marginLeft: 6, fontWeight: 400, fontSize: 11 }}>{q - wi.base >= 0 ? '+' : '−'}{n0(Math.abs(q - wi.base))}</span>)
  const prodStock = p.rows.reduce((a, r) => a + (r.stock || 0), 0), prodBlocked = p.rows.reduce((a, r) => a + (r.blockedStock || 0), 0)
  const prodInbound = p.rows.reduce((a, r) => a + (r.openPo || 0), 0), prodOrder = p.rows.reduce((a, r) => a + (r.orderQty || 0), 0)
  const prodGapLoss = p.rows.reduce((a, r) => a + (r.gapLoss || 0), 0)
  const draftQty = prodOrder
  const addPoAll = () => { if (d.setQtyEdit) { p.rows.forEach(r => { if (r.orderQty > 0) d.setQtyEdit(r.sku, r.orderQty) }); setMsg(`${n0(prodOrder)} units added to the PO draft.`) } }
  const exportProduct = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [['SKU', 'Stock', 'Inbound', 'Cover', 'Gap days', 'Order qty'].join(',')].concat(vAll.map(r => [r.sku, r.stock, r.openPo, coverText(r), r.gapDays || 0, r.orderQty || 0].map(q).join(',')))
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = `${p.name.replace(/[^\w]+/g, '_')}_variants.csv`; a.click()
  }
  const st = productStatusLine(p, d.today, dateShort, inrShort)
  const prodCover = prodStock <= 0 ? 0 : p.coverDays ?? null
  const withCover = p.rows.filter(r => !r.notForSale && r.coverDays != null && r.stock > 0)
  const lowCover = p.rows.length > 1 && prodCover > 0 ? withCover.reduce((m, r) => (!m || r.coverDays < m.coverDays ? r : m), null) : null
  const firstOut = p.rows.filter(r => r.runsOutDate && !r.notForSale).sort((a, b) => String(a.runsOutDate).localeCompare(String(b.runsOutDate)))[0]
  const others = p.rows.filter(r => r.sku !== row.sku && (r.orderQty || 0) > 0)
  const othersSum = others.reduce((a, r) => a + (r.orderQty || 0), 0)
  const othersText = others.slice(0, 4).map(r => `${variantTag(p.rows, r.sku)} ${n0(r.orderQty)}`).join(' · ') + (others.length > 4 ? ` · +${others.length - 4} more` : '')
  const roundLine = row.orderQty - (rawLines + safetyLine + row.backlog - avail)
  const prodRate = p.rows.reduce((a, r) => a + (r.rate || 0), 0)
  const scopeNow = scope || (customProd && !customSku ? 'product' : 'sku')
  const scopeId = scopeNow === 'product' ? key : sku.sku
  const scopeCustom = ch.custom?.[scopeNow]?.[scopeId] ?? null
  const setCustom = v => d.setRateChoice && d.setRateChoice(q => {
    const custom = { product: { ...q.custom.product }, sku: { ...q.custom.sku } }
    if (v === '' || v == null || !Number.isFinite(Number(v))) delete custom[scopeNow][scopeId]; else custom[scopeNow][scopeId] = Math.max(0, Number(v))
    return { ...q, custom }
  })
  const chnMax = Math.max(0.0001, ...chn.map(c => c.pct))
  const poN = poNotes(p.rows)
  const bestW = bestWarningNote(p.rows)
  const vendorName = lastRealVendor([sku, ...skus.filter(s => s !== sku)])
  return (
    <>
      <div className="dp-pnl-h">
        <div style={{ minWidth: 0 }}>
          <h2>{p.name}</h2>
          <div className="m"><SourceChip source={p.source} /><Pill>{p.abc}{sku.xyz}</Pill><Pill color="#1f5a3d" bg="#e4f1e9">{p.lifecycle}</Pill><StatusPill status={p.status} />{p.rows.some(r => r.marketingPush) && <MarketingTag rows={p.rows} month={mkMonth} />}
            <span className="dp-mut">{p.category ? p.category + ' · ' : ''}{skus.length} variant{skus.length === 1 ? '' : 's'} · first sale {firstSale ? dateShort(firstSale) + ' ' + firstSale.slice(0, 4) : '–'} · lead time {lt}d{row.ltFlagged ? ' (default)' : ''}{vendorName ? ' · ' + vendorName : ''}</span></div>
        </div>
        <div className="acts">
          <button type="button" className="dp-btn" onClick={exportProduct} title="Download this product as CSV">Export</button>
          <button type="button" className="dp-btn pri" disabled={!(draftQty > 0)} onClick={addPoAll}>Add to PO draft · {n0(draftQty)}</button>
          <button type="button" className="dp-x" aria-label="Close" onClick={d.closeProduct}>×</button>
        </div>
      </div>
      <div className={`dp-pban ${st.tone === 'bad' ? 'bad' : st.tone === 'warn' ? 'warn' : ''}`} data-testid="pp-banner"><b>{st.head}</b> {st.parts.join(' ')}</div>
      {(poN.leftN > 0 || poN.convN > 0) && <div style={{ display: 'grid', gap: 6, marginTop: -4 }}>
        {poN.leftN > 0 && <div className="dp-pnote left" data-testid="po-leftout-note">{poN.leftText}</div>}
        {poN.convN > 0 && <div className="dp-pnote" data-testid="po-converted-note">{poN.convText}</div>}
        {poN.etaN > 0 && <div className="dp-pnote" data-testid="po-eta-passed-note">{poN.etaText}</div>}
        {bestW && <div className="dp-pnote" data-testid="best-warning-note" title={bestW.title}>{bestW.text}</div>}
      </div>}
      <div className="dp-p6" data-testid="pp-strip">
        <div><div className="k">Stock (sellable)</div><div className="v">{n0(prodStock)}</div><div className="h">{admin && prodBlocked > 0 ? `blocked ${n0(prodBlocked)}` : 'units'}</div></div>
        <div><div className="k">Inbound</div><div className="v">{n0(prodInbound)}</div><div className="h">{prodInbound > 0 ? 'open POs' : 'no open PO'}</div></div>
        <div><div className="k">Cover</div><div className={`v${prodCover === 0 ? ' dp-bad' : ''}`}>{prodCover == null ? '–' : coverDaysText(prodCover)}</div><div className="h">{lowCover ? `${variantTag(p.rows, lowCover.sku)} only ${coverDaysText(lowCover.coverDays)}` : `at ${method} ${n1(row.rate)}/day`}</div></div>
        <div><div className="k">First variant out</div><div className="v" data-testid="pp-first-out">{firstOut?.runsOutDate ? dateShort(firstOut.runsOutDate) : '–'}</div><div className="h" title={firstOut?.runsOutDate ? `The whole product runs out ${p.runsOutDate ? dateShort(p.runsOutDate) : 'later'} (see the banner): this is the first single variant to run out` : undefined}>{firstOut?.runsOutDate ? `(${firstOut.sku})` : 'no run-out'}</div></div>
        <div><div className="k">Order qty</div><div className="v">{n0(prodOrder)}</div><div className="h">{p.rows.filter(r => r.orderQty > 0).length} SKU{p.rows.filter(r => r.orderQty > 0).length === 1 ? '' : 's'}</div></div>
        <div><div className="k">₹ lost in gap</div><div className={`v${prodGapLoss > 0 ? ' dp-bad' : ''}`}>{prodGapLoss > 0 ? inrShort(prodGapLoss) : '–'}</div><div className="h">{prodGapLoss > 0 ? 'if ordered today' : 'no gap'}</div></div>
      </div>

      <section className="dp-card" aria-label="Weekly history">
        <div className="dp-ct"><div><h3>Weekly units since first sale</h3><Info text={INFO2.dvChart + ' Hatched = no stock data.' + stockNote(summary, 'chart')} label="About the history chart" /></div>
          <div className="dp-leg"><span><i style={{ background: '#5e9a78' }} />Units / week</span><span><i style={{ background: '#c9d6cf' }} />Out of stock</span><span><i style={{ background: 'repeating-linear-gradient(45deg,#f7f9f8 0 2px,#d9dfdb 2px 3px)', border: '1px solid #d9dfdb' }} />No stock data</span><span><i style={{ background: '#e0a43a' }} />Forecast + range</span></div></div>
        {res.err ? <div className="dp-note">History could not be loaded: {res.err}</div> : <HistoryChart series={series} loading={loading} />}
      </section>

      <section className="dp-card dp-ratecard" aria-label="Sale rate and planning rate">
        <div className="dp-ct"><div><h3>Sale rate &amp; planning rate</h3><Info text={`Now = last 30 in-stock days. Normal = a typical in-stock day, spikes trimmed. ${INFO2.dvBest} Forecast = what we expect, with a range. Custom = your own average sale per day: pick whether it applies to this variant or the whole product.`} label="About the rates" /><span className="s">Rates for variant <b>{sku.sku}</b> · the chart covers the whole product</span></div>
          {skus.length > 1 && <label className="dp-mut" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>Variant: <select className="dp-sel" aria-label="Variant" value={sku.sku} onChange={e => setSelSku(e.target.value)}>{skus.map(s => <option key={s.sku} value={s.sku}>{skuLabel(s)}{s.notForSale ? ' (not for sale)' : ''}</option>)}</select></label>}</div>
        <div className="dp-rc dp-rc5">
          <RateCard title="Now" v={n1(rc.now)} on={method === 'now'} sub="last 30 in-stock days" />
          <RateCard title="Normal" v={n1(rc.normal)} on={method === 'normal'} sub="typical in-stock day, spikes trimmed" />
          <RateCard title="Best" v={n1(rc.best)} on={method === 'best'} head={<Seg label="Best window" value={ch.window} onChange={w => d.setRateChoice && d.setRateChoice(p0 => ({ ...p0, window: w }))} options={[7, 15, 30].map(w => [w, `${w}d`])} />} sub={<BestSub entry={sku} choice={ch} est={estW(sku, ch.window)} />} />
          <RateCard title="Forecast" v={n1(rc.forecast)} on={method === 'forecast'} sub={`range ${n1(rc.forecastLow)}–${n1(rc.forecastHigh)}`} />
          <div className={`dp-rcard${customSku || customProd ? ' on' : ''}`} data-testid="panel-custom">
            <div className="t"><span>Custom{customSku || customProd ? ' ✓' : ''}</span>{scopeCustom != null && <button type="button" className="dp-link" data-testid="custom-reset" onClick={() => setCustom(null)}>reset</button>}</div>
            <input className="dp-in dp-cin" data-testid="custom-rate-input" type="number" min="0" step="0.1" inputMode="decimal" aria-label={scopeNow === 'product' ? 'Custom average sale per day, whole product' : 'Custom average sale per day, this variant'} placeholder={n1(scopeNow === 'product' ? prodRate : row.rate)} value={scopeCustom ?? ''} onChange={e => setCustom(e.target.value)} />
            <div className="s">{scopeCustom != null ? 'your rate' : 'type units/day'} · {scopeNow === 'product' ? 'whole product' : 'this variant'}</div>
          </div>
        </div>
        <div className="dp-pplan" data-testid="pp-planning">Planning at <b>{method} {n1(row.rate)}/day</b>{row.marketingPush ? ' (marketing push)' : row.rateCustom ? ' (your rate)' : ''} · <label className="dp-xs">exclude sale days <input type="checkbox" aria-label="Exclude sale days" checked={!!ch.excludeSale} onChange={e => { const v = e.target.checked; d.setRateChoice && d.setRateChoice(p0 => ({ ...p0, excludeSale: v })) }} /></label> · apply to <Seg label="Apply custom rate to" value={scopeNow} onChange={setScope} options={[['sku', 'This variant'], ['product', 'Whole product']]} /></div>
        <div className="dp-gr" data-testid="pp-growth">
          <div><span className="k">This product · last 30 d<Info text={`${INFO2.dvGrowth} Growth here is for the whole product (all variants added together), not for one variant. Like-for-like = the same SKUs sold in both years; total also counts new SKUs.`} label="About growth" /></span><GrowthPair gb={gbProd} info={false} /></div>
          <div><span className="k">This product · last quarter</span><GrowthPair gb={gbProd} field="lastQuarter" info={false} /></div>
          <div><span className="k">{sku.category || 'Category'}</span><GrowthPair gb={gbCat} info={false} /></div>
          <div><span className="k">All products</span><GrowthPair gb={gbAll} info={false} /></div>
        </div>
      </section>

      <div className="dp-two dp-two-top">
        <section className="dp-card" aria-label="Why order">
          <div className="dp-ct"><div><h3>Why order {n0(prodOrder)}</h3><Info text={INFO2.dvOrderMaths} label="About order maths" /><span className="s">{sku.sku}{others.length ? ` + ${others.length} variant${others.length === 1 ? '' : 's'}` : ''}</span></div></div>
          <div className="dp-ml"><span>{method} {n1(row.rate)}/day × (lead {row.lt} + review {row.review} days)</span><b>{n0(rawLines)}</b></div>
          <div className="dp-ml"><span>+ Safety stock ({row.abc} class{row.safetyFloorApplied ? ', floor applied' : ''}, {n0(row.safetyDays)} days)</span><b>+ {n0(safetyLine)}</b></div>
          <div className="dp-ml"><span>+ Sold while out of stock, not shipped</span><b>+ {n0(row.backlog)}</b></div>
          <div className="dp-ml"><span>− Stock {n0(row.stock)} · putaway {n0(row.putaway)} · open POs {n0(row.openPo)}{row.poSuspect && suspectQty != null ? ` (PO line of ${n0(suspectQty)} left out)` : ''}</span><b>− {n0(avail)}</b></div>
          {row.poChip && <div className="dp-ml dp-ml-po" data-testid="po-assumed-note"><span><span className="dp-cst" style={{ color: '#b3261e', background: '#fde8e6' }}>PO line left out — check</span><Info text={KPI_INFO.poAssumed} label="About the assumed PO quantity" /></span><b>{n0((sku.poAssumedLines || []).reduce((a, l) => a + (l.counted ? l.pending : 0), 0))}</b></div>}
          {row.poChip && (sku.poAssumedLines || []).map((l, i) => <div key={i} className="dp-mut" data-testid="po-line-short" title={`${l.po}: ${l.cartons ? n0(l.cartons) + ' cartons × ' + (l.pack || '?') + ' = ' : ''}${l.pieces != null ? n0(l.pieces) + ' pcs' : 'left out'} (${ruleText(l)})`} style={{ fontSize: 11.5, paddingLeft: 2 }}>{poLineShort(l)}</div>)}
          {Math.abs(roundLine) >= 1 && <div className="dp-ml"><span>+ Rounded to cartons / floor at 0 / your edits</span><b>{roundLine >= 0 ? '+' : '−'} {n0(Math.abs(roundLine))}</b></div>}
          {others.length > 0 && <div className="dp-ml"><span>+ Other variants ({othersText})</span><b>+ {n0(othersSum)}</b></div>}
          <div className="dp-ml tot"><span>Order now</span><b>{n0(prodOrder)}</b></div>
          {row.poSuspect && <div className="dp-ml"><span><span className="dp-cst" style={{ color: '#b5483b', background: '#fbeceb' }}>PO quantity looks wrong</span><Info text={INFO2.dvPoSuspect} label="About the PO quantity check" /> the open PO line is not counted as available</span><b>{suspectQty != null ? n0(suspectQty) : '–'}</b></div>}
          {cost && row.orderCost != null && <div className="dp-mut" style={{ fontSize: 11.5 }}>{sku.sku} order value {inrShort(row.orderCost)}{row.costEstimate && <CostTag row={row} />}</div>}
          {cost && noCost && <div className="dp-mut" style={{ fontSize: 11.5 }}>{sku.sku}: <CostTag row={row} /></div>}
          {(row.flags.length > 0 || row.carton) && <div className="dp-mut" style={{ fontSize: 11.5, marginTop: 4 }}>{[row.carton ? `Carton of ${row.carton}` : null, ...row.flags].filter(Boolean).join(' · ')}</div>}
          <div className="dp-vbtn" style={{ marginTop: 'auto', paddingTop: 10 }}>
            <button type="button" className="dp-btn" onClick={() => setEdit(v => !v)} aria-expanded={edit}>Edit inputs</button>
            <button type="button" className="dp-btn" disabled={!(row.orderQty > 0)} onClick={addPo}>Add {sku.sku} to PO draft</button>
          </div>
          {edit && <div className="dp-eg">
            <div><label>Rate method</label><select className="dp-sel" value={row.method} onChange={e => d.setSkuOverride(row.sku, { method: e.target.value })}>{['forecast', 'now', 'normal', 'best'].map(m => <option key={m} value={m}>{m}</option>)}</select></div>
            <div><label>Lead time (d)</label><input className="dp-in" type="number" min="0" value={Math.round(row.lt)} onChange={e => d.setSkuOverride(row.sku, { lt: e.target.value === '' ? null : Number(e.target.value) })} /></div>
            <div><label>Target DOI (d)</label><input className="dp-in" type="number" min="0" value={Math.round(row.targetDoi)} onChange={e => d.setSkuOverride(row.sku, { targetDoi: e.target.value === '' ? null : Number(e.target.value) })} /></div>
            <div><label>Safety (d)</label><input className="dp-in" type="number" min="0" value={Math.round(row.safetyDays)} onChange={e => d.setSkuOverride(row.sku, { safetyDays: e.target.value === '' ? null : Number(e.target.value) })} /></div>
          </div>}
          {msg && <div className="dp-mut" style={{ marginTop: 6, fontSize: 12 }}>{msg}</div>}
        </section>
        <section className="dp-card" aria-label="What if">
          <div className="dp-ct"><div><h3>What if</h3><Info text={INFO2.dvWhatIf} label="About what-ifs" /><span className="s">Order qty if only that one thing changes</span></div></div>
          {wi && <>
            {wiLine(`Use Best ${ch.window}-day rate`, wi.best, delta(wi.best))}
            {wiLine('Use Normal rate', wi.normal, delta(wi.normal))}
            {wiLine(`Lead time ${wi.longLtDays} days instead of ${Math.round(row.lt)}`, wi.longLt, delta(wi.longLt))}
            <div className="dp-ml"><span>{wi.air.units > 0 ? `Air-ship ${n0(wi.air.units)} units (${wi.air.days} days) to cover the gap` : 'Air-ship: no gap to cover'}</span><b className="dp-good">{wi.air.units > 0 ? `saves ≈ ${inrShort(wi.air.saves)} sales` : '–'}</b></div>
          </>}
          <div className="dp-ml"><span>Order by<Info text={INFO2.dvOrderBy} /></span><b>{row.overdue && !row.orderBy ? <StatusPill status="Overdue" /> : <OrderByText date={row.orderBy} today={d.today} overdue={row.overdue} />}{row.overdue && <Info text={INFO2.dvOverdue} />}</b></div>
        </section>
      </div>

      {mix.mixOff && <section className="dp-card" aria-label="Why order per SKU">
        <div className="dp-ct"><div><h3>{mix.total > 0 ? 'Per-SKU need' : 'Supply mix'}</h3><Info text={INFO2.dvOrderMaths} label="About order maths" /><span className="s">whole product, per SKU</span></div></div>
        <WhyMix mix={mix} />
      </section>}

      <section className="dp-card" aria-label="Variants">
        <div className="dp-ct"><div><h3>Variants <span className="dp-mut" style={{ fontWeight: 500 }}>· {vAll.length}</span></h3><Info text={INFO2.dvVariants + (admin ? ' ' + BLOCKED_INFO : '')} label="About variants" /></div><div>{vSearch}</div></div>
        {vRows.length === 0 && <div className="dp-mut" style={{ padding: '10px 0', fontSize: 12 }}>No variant matches your search.</div>}
        <div className="dp-vwrap dp-flush"><table className="dp-vt dp-vt3"><thead><tr><th>SKU</th><th>Stock</th><th>Inbound</th><th>Cover</th><th>Plan rate</th><th>Order qty</th><th>Gap</th><th className="l">Status</th><th className="l">Action</th></tr></thead><tbody>
          {vRows.slice(0, vmore).map(r => { const lines = skuActions(r, dateShort); return (
            <tr key={r.sku}><td className="vl"><NameCell name={<b>{r.sku}</b>} meta={[r.colour, r.size && r.size !== r.colour ? r.size : null, admin && r.blockedStock > 0 ? `blocked ${n0(r.blockedStock)}` : null].filter(Boolean).join(' · ') || undefined}><CheckChip chip={checkChip(summary, [r], admin)} /><InvestigateChip chip={investigateChipFor(skuMap, [r], !d.access?.marketingOnly)} />{notInStock(skuMap, r) && <MutedTag testid="not-in-stock-tag">{NOT_IN_STOCK_TAG}</MutedTag>}{r.marketingPush && <MarketingTag row={r} month={mkMonth} compact />}</NameCell></td>
              <td>{n0(r.stock)}</td>
              <td>{n0(r.openPo)}{r.openPo > 0 && <div className="dp-mut" style={{ fontSize: 11 }}>{r.inboundEtaAssumed ? '~' : ''}{dateShort(r.inboundEtaUsed)}</div>}</td>
              <td className={r.coverDays != null && r.coverDays < 14 ? 'dp-bad' : ''} title={backlogText(r) || undefined} style={{ whiteSpace: 'nowrap' }}>{r.stock <= 0 && !(r.coverDays > 0) ? <b>OOS</b> : coverText(r)}{backlogText(r) && <span className="dp-quiet">+backlog</span>}</td>
              <td title={r.rateCustom ? 'Custom rate' : `Plan rate: ${r.method}`} style={{ whiteSpace: 'nowrap' }}>{n1(r.rate)}{r.rateCustom && <span className="dp-mut" data-testid="pp-rate-custom" style={{ fontSize: 11 }}> custom</span>}</td>
              <td><span className="dp-qty"><span className="dp-qtyin-ro">{n0(r.orderQty)}</span></span>{r.poSuspect && <div className="dp-bad" style={{ fontSize: 11 }}>PO looks wrong</div>}</td>
              <td className={r.gapDays > 0 ? 'dp-bad' : ''}>{r.gapDays > 0 ? `${n0(r.gapDays)} d` : '–'}</td>
              <td className="l"><StatusPill status={r.status} /></td>
              <td className="l dp-act">{(() => { const air = airShipText(r, airShip(r)); return <>{air && <span data-testid="pp-airship">{air}</span>}{lines.length ? <ActionLines lines={lines} testid="pp-expedite" size={12} /> : !air && (r.orderQty > 0 ? <span>Order</span> : <span className="dp-mut">–</span>)}</> })()}</td></tr>) })}
        </tbody></table></div>
        {vRows.length > PAGE && <TableFoot shown={Math.min(vmore, vRows.length)} total={vRows.length} onMore={() => setVmore(m => m + PAGE)} />}
      </section>

      <div className="dp-two">
        <section className="dp-card" aria-label="Channels">
          <div className="dp-ct"><div><h3>Channels · last 90 days</h3><Info text={INFO2.dvSplit} label="About the split" /></div></div>
          {loading && !chn.length ? <Skel h={40} /> : chn.map(c => <div className="dp-ml dp-chr" key={c.k}><span>{c.k}</span><i className="dp-bar"><s style={{ width: `${Math.max(2, Math.round(100 * c.pct / chnMax))}%` }} /></i><b>{Math.round(c.pct * 100)}% · {n0(c.v)}</b></div>)}
        </section>
        <section className="dp-card" aria-label="Warehouses">
          <div className="dp-ct"><div><h3>Warehouses &amp; last GRN</h3><Info text={INFO2.dvGrn} label="About warehouses and GRN" /></div></div>
          {loading && !wh.length ? <Skel h={40} /> : wh.map(c => <div className="dp-ml" key={c.k}><span>{c.k}</span><b>{n0(c.v)} units</b></div>)}
          <div className="dp-ml"><span>Last vendor GRN</span><b>{grn?.date ? `${dateShort(grn.date)} · ${n0(grn.qty)} units` : '–'}</b></div>
          <div className="dp-ml"><span>Open POs<Info text={INFO2.openPos} label="About open POs" /></span><b>{n0(vAll.reduce((a, r) => a + (r.openPo || 0), 0))} units</b></div>
          {draftAll > 0 && <div className="dp-mut" data-testid="draft-po-line" style={{ fontSize: 11.5, textAlign: 'right' }}>Draft PO: {n0(draftAll)} units (not counted)</div>}
        </section>
      </div>

      {evaluation.triggered && (
        <section className="dp-card" aria-label="Variant balance">
          <div className="dp-ct"><div><h3>Variant balance by price</h3><Info text={INFO2.vbAll} label="About variant balance" /><span className="s">fast variants out · slow variants with extra stock</span></div></div>
          <VariantBody d={d} ev={evaluation} skus={planSkus} inp={vi.get(key)} vi={vi} compact cards={phone} />
        </section>
      )}
      {!d.access?.margin && !evaluation.triggered ? null : null}
    </>
  )
}

export default function ProductPanel({ d, phone }) {
  const key = d.openKey
  useEffect(() => {
    if (!key || phone) return undefined
    const onKey = e => { if (e.key === 'Escape') d.closeProduct() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [key, phone, d])
  if (!key) return null
  const p = (d.products || []).find(x => x.key === key)
  if (!p) return null
  if (phone) {
    return <ProductPage key={key} d={d} p={p} />
  }
  return createPortal(
    <div className="dp">
      <DpStyle /><VariantCss /><style>{CSS}</style>
      <div className="dp-pnl-bg" onClick={d.closeProduct} />
      <aside className="dp-pnl" role="dialog" aria-label={`${p.name} deep-dive`}><Body key={key} d={d} p={p} /></aside>
    </div>, document.body)
}
