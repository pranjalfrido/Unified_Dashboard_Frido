/* eslint-disable react-refresh/only-export-components */
// Variant balance building blocks shared by the Variant balance tab and the deep-dive section.
import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { suggestPrices, priceListRows, BELOW_FLOOR_TEXT, RULES, daysText, coverDaysText, groupVariantRows, costLabel, coverText, backlogText, skuLabel } from '../index.js'
import { marginAfterStatus } from '../variants.js'
import { exportCSV } from '../../utils.js'
import { Info, Pill, TableSearch, STATUS_COL, DpStyle, n0, n1, inrShort, inrUnit, pctText } from './kit.jsx'
import { INFO2 } from './infoText2.js'
import { matchSearch, searchActive } from '../search.js'

// Variant rows show the SKU code only (no size / colour text). Works for sku, plan-row and evaluation-row objects.
export const variantLabel = r => r?.sku ?? r?.code ?? ''
export { groupVariantRows, costLabel, coverText, backlogText, skuLabel }
// Status chip that also knows 'Overdue' (kit's STATUS_COL may not carry it yet).
const EXTRA_COL = { Overdue: ['#b5483b', '#fbeceb'], Critical: ['#b5483b', '#fbeceb'] }
export function StatusTag({ status }) { const [c, b] = EXTRA_COL[status] || STATUS_COL[status] || STATUS_COL.OK; return <Pill color={c} bg={b}>{status}</Pill> }
// Like-for-like and total growth side by side, both labelled. gb = growthBoth(...) result; field = 'last30' | 'lastQuarter'.
const gTxt = v => (v == null || !Number.isFinite(v) ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(0)}%`)
const gCls = v => (v == null ? 'dp-mut' : v >= 0 ? 'dp-good' : 'dp-bad')
export function GrowthPair({ gb, field = 'last30', info = true, stack = false }) {
  const l = gb?.likeForLike?.[field], t = gb?.total?.[field]
  const lflNA = l == null && t == null
  return (
    <span className="dp-gp" style={stack ? { flexDirection: 'column', alignItems: 'flex-end' } : undefined}>
      <span><span className="dp-mut">Like-for-like </span><b className={gCls(l)}>{gTxt(l)}</b></span>
      <span><span className="dp-mut">Total </span><b className={gCls(t)}>{gTxt(t)}</b></span>
      {info && <Info text={lflNA ? INFO2.gLflUnavailable : INFO2.gLikeForLike} label="Like-for-like versus total growth" />}
    </span>
  )
}
// Small 'est.' / 'no cost' tag next to a cost-based number.
export function CostTag({ row, info = true }) {
  const l = costLabel(row)
  if (!l) return null
  return <span className="dp-cst" title={l === 'estimate' ? 'Estimated cost' : 'No cost'}>{l === 'estimate' ? 'est.' : 'no cost'}{info && <Info text={l === 'estimate' ? INFO2.vbCostEst : INFO2.vbNoCost} label={l === 'estimate' ? 'About estimated cost' : 'About missing cost'} />}</span>
}
// 'Margin after' badge. P&L users also get the CM1 %; everyone else sees the badge only (never a number).
const MA_COL = { OK: ['#1f7a4d', '#e6f4ec'], Low: ['#8a6d0b', '#fbf5da'], 'Below floor': ['#b5483b', '#fbeceb'] }
export function marginBadgeText(r, withPct) {
  const st = r.marginAfter ?? marginAfterStatus(r)
  if (!st) return null
  return { status: st, pct: withPct && r.cm1PctAfter != null ? `${Math.round(r.cm1PctAfter * 100)}%` : null }
}
export function MarginAfter({ r, withPct = false }) {
  const m = marginBadgeText(r, withPct)
  if (!m) return <span className="dp-mut">–</span>
  const [c, b] = MA_COL[m.status] || MA_COL.OK
  return <span className="dp-ma"><Pill color={c} bg={b}>{m.status}</Pill>{m.pct && <span className="dp-mut"> CM1 {m.pct}</span>}</span>
}
export const pctSigned = (x, digits = 0) => (x == null || !Number.isFinite(x) ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(digits)}%`)

const MA_INFO = 'OK: margin stays comfortably above the margin floor. Low: within 5 points of the floor. Below floor: the price would breach the floor, so it is not suggested.'
const CSS = `
.dp-vt{width:100%;border-collapse:collapse;font-size:12.5px}
.dp-vt th{font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);font-weight:600;text-align:right;padding:6px 5px;border-bottom:1px solid var(--ln);white-space:normal;line-height:1.2;vertical-align:bottom}
.dp-vt th:first-child,.dp-vt td:first-child{text-align:left}
.dp-vt td:first-child{white-space:normal}
.dp-vt th.l,.dp-vt td.l{text-align:left}
.dp-vt td{padding:8px 5px;border-bottom:1px solid #eef2ef;text-align:right;vertical-align:middle}
.dp-vt tr:last-child td{border-bottom:0}
.dp-vwrap{overflow-x:auto}
.dp:not(.phone) .dp-vwrap{overflow:auto;max-height:65vh}
.dp:not(.phone) .dp-vt{border-collapse:separate;border-spacing:0;font-size:13px}
.dp:not(.phone) .dp-vt th{position:sticky;top:0;z-index:2;background:#f8faf9;height:36px;padding:0 10px;font-size:11px;white-space:nowrap;vertical-align:middle}
.dp:not(.phone) .dp-vt td{height:40px;padding:0 10px;line-height:1.25}
.dp:not(.phone) .dp-vt th:first-child,.dp:not(.phone) .dp-vt td:first-child{position:sticky;left:0;z-index:1;background:#fff;border-right:1px solid #eef2ef}.dp:not(.phone) .dp-vt th:first-child{z-index:3;background:#f8faf9}
.dp:not(.phone) .dp-vt tr.dp-subrow td:first-child{background:#fafcfb}
.dp:not(.phone) .dp-vt td{padding:0 8px}.dp:not(.phone) .dp-vt th{padding:0 8px}
.dp:not(.phone) .dp-vt td:last-child{white-space:normal;min-width:200px;max-width:300px;line-height:1.25}
.dp-vsearch{display:flex;justify-content:flex-end;margin-bottom:8px;flex:none}
.dp-vsl{display:grid;grid-template-columns:repeat(4,1fr);gap:22px;margin-top:14px;align-items:start}
.dp.phone .dp-vsl{grid-template-columns:1fr 1fr;gap:14px}
.dp-vsl label{font-size:11.5px;color:var(--mu);display:flex;align-items:center;gap:2px;margin-bottom:2px}
.dp-vsl input[type=range]{width:100%;accent-color:var(--g)}
.dp-vsl .big{font-size:19px;font-weight:700}
.dp-vsl small{display:block;color:var(--mu);font-size:11.5px}
.dp-vbtn{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.dp-pin{width:74px}
.dp-warn{color:#a8602f;font-weight:600}
.dp-subrow{background:#fafcfb!important}
.dp-gp{display:inline-flex;gap:4px 12px;align-items:center;flex-wrap:wrap;font-size:12.5px}
.dp-cst{display:inline-flex;align-items:center;font-size:10.5px;font-weight:600;color:#8a6d0b;background:#fbf5da;border-radius:6px;padding:0 5px;margin-left:4px;white-space:nowrap}
.dp-vcol td{background:#f4f7f5;font-size:11px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.03em;text-align:left!important;padding:4px 8px}
.dp-vt td{white-space:nowrap}.dp-vt td.vl{white-space:nowrap}.dp-vt td.l{white-space:normal}
.dp-vt .dp-pin{width:62px}.dp-vt td .dp-cst{margin-left:0;margin-top:2px}
.dp-vc{border:1px solid var(--ln);border-radius:12px;padding:10px 12px;margin-bottom:10px;background:#fff}
.dp-vc .h{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.dp-vc .h b{overflow-wrap:anywhere}
.dp-vc .g{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;margin-top:8px;font-size:12.5px}
.dp-vc .g span.k{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu)}
.dp-vc .e{margin-top:8px;padding-top:7px;border-top:1px solid #eef2ef;font-size:12.5px;line-height:1.35}
.dp-hard{margin-top:10px;font-size:11.5px;color:var(--mu)}
.dp-ma{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.dp-vt td,.dp-vt th{font-variant-numeric:tabular-nums}
.dp-vbody{display:flex;flex-direction:column;min-height:0;flex:1}
.dp-vbody .dp-vwrap{flex:1 1 auto;min-height:140px;overflow:auto;border:1px solid var(--ln);border-radius:10px}
.dp-vbody .dp-vt th{position:sticky;top:0;z-index:2;background:#f8faf9}
.dp-vbody .dp-vcards{flex:1 1 auto;min-height:140px;max-height:52vh;overflow:auto;padding-right:2px}
`
export const VariantCss = () => <style>{CSS}</style>

// State: per product { cm1Floor, switchShare, elasticity (null = product's own), pricesBySku }.
export function useVariantInputs() {
  const [inputs, setInputs] = useState({})
  const [note, setNote] = useState(null)
  const get = useCallback(key => ({ cm1Floor: RULES.cm1Floor, switchShare: RULES.switchShare, elasticity: null, pricesBySku: {}, ...(inputs[key] || {}) }), [inputs])
  const set = useCallback((key, patch) => setInputs(s => ({ ...s, [key]: { ...(s[key] || {}), ...patch } })), [])
  const setPrice = useCallback((key, sku, price) => setInputs(s => {
    const cur = s[key] || {}
    const p = { ...(cur.pricesBySku || {}) }
    if (price == null || price === '' || !Number.isFinite(Number(price))) delete p[sku]; else p[sku] = Number(price)
    return { ...s, [key]: { ...cur, pricesBySku: p } }
  }), [])
  const reset = useCallback(key => setInputs(s => { const n = { ...s }; delete n[key]; return n }), [])
  return { inputs, get, set, setPrice, reset, note, setNote }
}

export function skusOf(summary, key) { return (summary?.skus || []).filter(s => s.product === key) }
export function evaluateProduct(skus, inp) {
  const list = inp.elasticity == null ? skus : skus.map(s => ({ ...s, elasticity: { value: inp.elasticity, nSteps: s.elasticity?.nSteps ?? 0, estimated: false } }))
  return suggestPrices(list, { cm1Floor: inp.cm1Floor, switchShare: inp.switchShare, pricesBySku: inp.pricesBySku })
}
// Plain-word effect text for one evaluated row.
export function effectText(r, margin = true) {
  if (!margin) return r.role === 'fast' ? (r.stock <= 0 ? 'Out of stock: restock (add to PO)' : 'Nearly out: add to PO') : r.role === 'slow' ? 'Extra stock' : '–'
  if (r.blocked) return r.blocked
  if (r.belowFloor) return BELOW_FLOOR_TEXT
  if (r.role === 'fast') {
    if (r.stock <= 0) return r.note || 'Out of stock: restock (add to PO)'
    if (r.changed) return `cover ${coverDaysText(r.coverBefore)} → ${coverDaysText(r.coverAfter)}, add to PO`
    return r.note || 'Add to PO'
  }
  if (r.role === 'slow') {
    if (r.changed && r.daysToClear != null) return `clears in ~${daysText(r.daysToClear)}${r.coverBefore != null ? ` (was ${coverDaysText(r.coverBefore)})` : ''}`
    return r.note || '–'
  }
  return r.note || '–'
}

// r30: price inputs show thousands separators (1,299); only digits are kept when typing
const groupIN = s => (s === '' || s == null ? '' : Number(s).toLocaleString('en-IN'))
export function PriceBox({ r, onChange, disabled }) {
  const [txt, setTxt] = useState(null)
  const shown = txt ?? (r.newPrice != null ? String(Math.round(r.newPrice)) : '')
  const commit = () => { if (txt != null) { onChange(txt === '' ? null : Number(txt)); setTxt(null) } }
  if (r.priceNow == null) return <span className="dp-mut">–</span>
  return <input className={`dp-in dp-pin${r.changed ? ' ed' : ''}`} inputMode="numeric" aria-label={`Suggested price ${r.sku}`} disabled={disabled} value={groupIN(shown)}
    onChange={e => setTxt(e.target.value.replace(/[^0-9]/g, ''))} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

// The per-product body: variant table (SKU code rows), sliders, result, buttons. Money columns, sliders and figures only with cost access.
export function VariantBody({ d, ev, skus, inp, vi, compact, cards = false, panel = false }) {
  const margin = !!d.access?.margin
  const showMa = margin || ev.rows.some(r => r.marginAfter != null)
  const key = ev.key
  const totalNormal = ev.rows.reduce((a, r) => a + (r.rateBefore || 0), 0) || 1
  const skuOf = sku => skus.find(s => s.sku === sku) || {}
  const el = skus[0]?.elasticity
  const elVal = inp.elasticity ?? (el?.value ?? RULES.defaultElasticity)
  const elEst = inp.elasticity == null ? (el?.estimated !== false) : false
  const addPo = () => {
    let n = 0
    for (const r of ev.rows) if (r.role === 'fast') { const q = d.plan?.bySku?.[r.sku]?.orderQty; if (q > 0 && d.setQtyEdit) { d.setQtyEdit(r.sku, q); n++ } }
    vi.setNote?.(n ? `${n} fast variant${n > 1 ? 's' : ''} added to the PO draft (Order planner).` : 'No order quantity needed for the fast variants right now.')
  }
  const exportList = () => exportCSV(priceListRows([ev], { withMargin: !!d.access?.margin }), `price_list_${String(ev.name || key).replace(/\W+/g, '_')}.csv`)   // r29: no CM1 % column without P&L / cost access
  const hasFast = ev.rows.some(r => r.role === 'fast')
  const [q, setQ] = useState('')
  const vrows = searchActive(q) ? ev.rows.filter(r => matchSearch(q, r.sku, variantLabel(r), r.colour, r.size, skus[0]?.category, ev.name)) : ev.rows
  return (
    <div className={panel ? 'dp-vbody' : undefined}>
      <div className={compact && cards ? 'dp-tsearch-row' : 'dp-vsearch'}><TableSearch value={q} onChange={setQ} shown={vrows.length} total={ev.rows.length} label="Search variants" placeholder="Search SKU, colour, size" /></div>
      {cards ? <div className="dp-vcards">
        {vrows.map(r => {
          const sk = skuOf(r.sku), noCost = sk.ml == null, est = false
          const bl = backlogText(d.plan?.bySku?.[r.sku]).replace('backlog ', '')
          return (
            <div key={r.sku} className="dp-vc">
              <div className="h"><span style={{ minWidth: 0 }}><b>{variantLabel(r)}</b>{r.role !== 'other' && <div className="dp-mut" style={{ fontSize: 11 }}>{r.role === 'fast' ? 'nearly out' : 'extra stock'}</div>}</span><span className="dp-mut" style={{ whiteSpace: 'nowrap' }}>{Math.round((r.rateBefore / totalNormal) * 100)}% of demand</span></div>
              <div className="g">
                <div><span className="k">Stock</span><span className={r.stock <= 0 ? 'dp-bad' : ''}>{n0(r.stock)}</span></div>
                <div><span className="k">Cover</span>{r.stock <= 0 ? <b className="dp-bad">OOS</b> : <span className={r.coverBefore != null && r.coverBefore < 14 ? 'dp-bad' : ''}>{coverText({ coverDays: r.coverBefore, stock: r.stock })}</span>}</div>
                <div><span className="k">Backlog</span><span className={bl ? 'dp-bad' : 'dp-mut'}>{bl || '–'}</span></div>
                <div><span className="k">Price now</span>{r.priceNow != null ? inrUnit(r.priceNow) : '–'}</div>
                {<div><span className="k">Suggested</span>{noCost ? <span className="dp-mut">–</span> : <PriceBox r={r} onChange={p => vi.setPrice(key, r.sku, p)} />}</div>}
                {<div><span className="k">Change</span><span className={r.changePct > 0 ? 'dp-good' : r.changePct < 0 ? 'dp-bad' : 'dp-mut'}>{r.changed && !noCost ? pctSigned(r.changePct) : '–'}</span></div>}
                {showMa && (noCost ? <div style={{ gridColumn: '1 / -1' }}><CostTag row={sk} /></div> : <div style={{ gridColumn: '1 / -1' }}><span className="k">Margin after</span><MarginAfter r={r} withPct={margin} />{est && <CostTag row={sk} info={false} />}</div>)}
              </div>
              <div className={`e ${r.belowFloor ? 'dp-warn' : 'dp-mut'}`}><b style={{ fontWeight: 600 }}>Effect: </b>{noCost ? "no margin data: can't check the margin" : effectText(r)}{r.belowFloor && !noCost && <Info text={INFO2.vbBelow} />}</div>
            </div>
          )
        })}
      </div> :
      <div className="dp-vwrap">
        <table className="dp-vt">
          <thead><tr>
            <th>SKU</th><th>Share of demand<Info text={INFO2.vbShareDemand} /></th><th>Stock</th><th>Cover<Info text={INFO2.vbCover} /></th><th>Backlog<Info text={INFO2.dvBacklog} /></th>
            <th>Price now</th>
            {<><th>Suggested<Info text={INFO2.vbSuggested} /></th><th>Change</th></>}{showMa && <th>Margin after<Info text={MA_INFO} /></th>}
            {!compact && <th className="l">Effect</th>}
          </tr></thead>
          <tbody>
            {vrows.map(r => {
              const sk = skuOf(r.sku), noCost = sk.ml == null, est = false
              const bl = backlogText(d.plan?.bySku?.[r.sku]).replace('backlog ', '')
              return (
                <tr key={r.sku}>
                  <td className="vl"><b>{variantLabel(r)}</b>{r.role !== 'other' && <div className="dp-mut" style={{ fontSize: 11 }}>{r.role === 'fast' ? 'nearly out' : 'extra stock'}</div>}</td>
                  <td>{Math.round((r.rateBefore / totalNormal) * 100)}%</td>
                  <td className={r.stock <= 0 ? 'dp-bad' : ''}>{n0(r.stock)}</td>
                  <td className={r.coverBefore == null ? '' : r.coverBefore < 14 ? 'dp-bad' : ''}>{r.stock <= 0 ? <b className="dp-bad">OOS</b> : coverText({ coverDays: r.coverBefore, stock: r.stock })}</td>
                  <td className={bl ? 'dp-bad' : 'dp-mut'}>{bl || '–'}</td>
                  <td>{r.priceNow != null ? inrUnit(r.priceNow) : '–'}</td>
                  {<td>{noCost ? <span className="dp-mut">–</span> : <PriceBox r={r} onChange={p => vi.setPrice(key, r.sku, p)} />}</td>}
                  {<td className={r.changePct > 0 ? 'dp-good' : r.changePct < 0 ? 'dp-bad' : 'dp-mut'}>{r.changed && !noCost ? pctSigned(r.changePct) : '–'}</td>}
                  {showMa && <td>{noCost ? <CostTag row={sk} /> : <><MarginAfter r={r} withPct={margin} />{est && <CostTag row={sk} info={false} />}</>}</td>}
                  {!compact && <td className={`l ${r.belowFloor ? 'dp-warn' : 'dp-mut'}`} style={{ whiteSpace: 'normal', minWidth: 150, lineHeight: 1.3 }}>{noCost ? "no margin data: can't check the margin" : effectText(r)}{r.belowFloor && !noCost && <Info text={INFO2.vbBelow} />}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>}
      {compact && !cards && ev.rows.some(r => r.belowFloor || r.note) && <div className="dp-note" style={{ marginTop: 8 }}>{ev.rows.filter(r => r.belowFloor || r.note).map(r => `${variantLabel(r)}: ${skuOf(r.sku).ml == null ? "no margin data: can't check the margin" : effectText(r)}`).join(' · ')}</div>}
      {<div className="dp-vsl">
        <div><label>Switch share (colour → colour)<Info text={INFO2.vbShare} /></label>
          <input type="range" min={0} max={60} step={1} value={Math.round(inp.switchShare * 100)} aria-label="Switch share" onChange={e => vi.set(key, { switchShare: Number(e.target.value) / 100 })} />
          <small>{Math.round(inp.switchShare * 100)}%{inp.switchShare === RULES.switchShare ? ' default' : ''} · assumption</small></div>
        <div><label>Price response<Info text={INFO2.vbElastic} /></label>
          <input type="range" min={-30} max={-2} step={1} value={Math.round(elVal * 10)} aria-label="Price response" onChange={e => vi.set(key, { elasticity: Number(e.target.value) / 10 })} />
          <div className="big">{n1(elVal)}</div><small>{elEst ? 'estimated (default)' : inp.elasticity != null ? 'set by you' : `from ${el?.nSteps ?? 0} past price changes`}</small></div>
        <div><label>Result this month<Info text={INFO2.vbResult} /></label>
          <div className="big dp-good">{ev.revenueGain30 >= 0 ? '+' : '−'}{inrShort(Math.abs(ev.revenueGain30))} revenue</div>
          <small>{ev.daysToClear != null ? `slow variants clear in ~${daysText(ev.daysToClear)}` : 'no slow stock to clear'}{ev.daysGained > 0 ? ` · +${n0(ev.daysGained)} days on the nearly-out variant` : ''}</small></div>
      </div>}
      {<div className="dp-hard">Never a loss: discounts never go below the margin floor or into a loss. Price rises are capped at +15% and MRP.</div>}
      <div className="dp-vbtn">
        {<button type="button" className="dp-btn" onClick={exportList}>Export price list</button>}
        {<button type="button" className="dp-btn" onClick={() => vi.reset(key)}>Reset to suggested</button>}
        {hasFast && <button type="button" className="dp-btn pri" onClick={addPo}>Add PO for fast variants</button>}
      </div>
      {vi.note && <div className="dp-mut" style={{ marginTop: 8, fontSize: 12 }}>{vi.note}</div>}
    </div>
  )
}


// ── phone variant sheet (mockup screen 6) ──
// Status chip of a variant: Nearly out / Out of stock (fast) or Extra stock (slow); none for the rest.
export function variantChip(r) {
  if (r.role === 'fast') return r.stock <= 0 ? { text: 'Out of stock', tone: 'cr' } : { text: 'Nearly out', tone: 'wa' }
  if (r.role === 'slow') return { text: 'Extra stock', tone: 'ok' }
  return null
}
// Phone margin badge: OK / Low only (Below floor shows as Low). null = unknown.
export function phoneMargin(r) {
  const st = r.marginAfter ?? marginAfterStatus(r)
  return !st ? null : st === 'OK' ? 'OK' : 'Low'
}
// One price line: old struck, new, and the change chip. null when the price does not change.
export function priceLine(r) {
  if (r.priceNow == null || r.newPrice == null || !r.changed) return null
  const pct = Math.round(Math.abs(r.changePct) * 100)
  const up = r.newPrice > r.priceNow
  return { from: r.priceNow, to: r.newPrice, pct, up, label: `${up ? '▲' : '▼'} ${pct}% · ${up ? 'raise' : 'discount'}` }
}
// Header status sentence, cost-free (units, never rupees at cost).
export function sheetStatusText(availability, slowUnits) {
  const a = availability != null && Number.isFinite(availability) ? `Only ${pctText(availability)} of demand can be served` : null
  const s = slowUnits > 0 ? `${n0(slowUnits)} units stuck in slow variants` : null
  return [a, s].filter(Boolean).join(' · ')
}
const SHEET_CSS = `
.dp-vsbg{position:fixed;inset:0;background:rgba(15,30,22,.5);z-index:900}
.dp-vsh{position:fixed;left:0;right:0;bottom:0;height:76vh;background:#fff;border-radius:20px 20px 0 0;z-index:901;display:flex;flex-direction:column;padding:6px 14px 14px;box-sizing:border-box}
.dp-vsh .grab{align-self:center;width:60px;height:20px;border:0;background:none;padding:0;cursor:pointer;flex:none}.dp-vsh .grab:after{content:'';display:block;width:38px;height:4px;border-radius:2px;background:#cfd8d3;margin:8px auto}
.dp-vsh .hd{flex:none;padding-bottom:8px;border-bottom:1px solid var(--ln)}.dp-vsh .hd b{font-size:15px;display:block}.dp-vsh .hd .st{font-size:11.5px;color:var(--mu);margin-top:2px}
.dp-vsh .hd .dp-tsearch{margin-top:8px}
.dp-vsh .ls{flex:1 1 auto;min-height:0;overflow-y:auto;padding-top:8px;display:flex;flex-direction:column;gap:8px}
.dp-vsh .ft{flex:none;padding-top:8px}.dp-vsh .ft .res{font-size:11.5px;margin-bottom:8px}.dp-vsh .ft .bt{display:flex;gap:8px}.dp-vsh .ft .bt .dp-btn{min-height:40px}.dp-vsh .ft .bt .dp-btn.pri{flex:1}
.dp-vk{border:1px solid var(--ln);border-radius:12px;padding:10px 12px;background:#fff;flex:none}
.dp-vk .top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}.dp-vk .top b{font-size:13px;overflow-wrap:anywhere}.dp-vk .top em{display:block;font-style:normal;font-size:11px;color:var(--mu)}
.dp-vk .chp{font-size:10px;font-weight:700;border-radius:5px;padding:1px 6px;white-space:nowrap}.dp-vk .chp.cr{background:#fbeceb;color:#b5483b}.dp-vk .chp.wa{background:#fbf1e4;color:#a8602f}.dp-vk .chp.ok{background:#e4f1e9;color:#1f5a3d}
.dp-vk .g3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}.dp-vk .g3 em{display:block;font-style:normal;font-size:10.5px;color:var(--mu)}.dp-vk .g3 b{font-size:13px}
.dp-vk .pm{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;padding:0;padding-top:8px;border-top:1px solid #eef2ef;font-size:12.5px;min-height:40px;width:100%;box-sizing:border-box;background:none;border-left:0;border-right:0;border-bottom:0;font-family:inherit;color:inherit;text-align:left;cursor:pointer}
.dp-vk .pm.ro{cursor:default}.dp-vk .pm s{color:var(--mu)}.dp-vk .pm .to{font-weight:700}
.dp-vk .pc{font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px;white-space:nowrap}.dp-vk .pc.up{background:#e4f1e9;color:#1f5a3d}.dp-vk .pc.dn{background:#fbeceb;color:#b5483b}
.dp-vk .pe{display:flex;gap:6px;align-items:center}.dp-vk .pe .dp-in{width:90px;min-height:34px}
.dp-vk .bdg{font-size:10.5px;font-weight:700;border-radius:5px;padding:1px 7px}.dp-vk .bdg.ok{background:#e6f4ec;color:#1f7a4d}.dp-vk .bdg.lo{background:#fbf5da;color:#8a6d0b}
`
export function PhoneVariantSheet({ d, ev, skus, vi, onClose, availability, slowUnits }) {
  const margin = !!d.access?.margin
  const showMa = margin || ev.rows.some(r => r.marginAfter != null)
  const key = ev.key
  const totalNormal = ev.rows.reduce((a, r) => a + (r.rateBefore || 0), 0) || 1
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)
  const [txt, setTxt] = useState('')
  const vrows = searchActive(q) ? ev.rows.filter(r => matchSearch(q, r.sku, r.colour, r.size, r.label, ev.name)) : ev.rows
  const exportList = () => exportCSV(priceListRows([ev], { withMargin: !!d.access?.margin }), `price_list_${String(ev.name || key).replace(/\W+/g, '_')}.csv`)   // r29: no CM1 % column without P&L / cost access
  const commit = sku => { vi.setPrice(key, sku, txt === '' ? null : Number(txt)); setEditing(null) }
  const status = sheetStatusText(availability, slowUnits)
  return createPortal(
    <div className="dp phone">
      <DpStyle /><style>{SHEET_CSS}</style>
      <div className="dp-vsbg" onClick={onClose} />
      <div className="dp-vsh" role="dialog" aria-label={`${ev.name} variants`}>
        <button type="button" className="grab" aria-label="Close" onClick={onClose} />
        <div className="hd">
          <b>{ev.name}</b>
          {status && <div className="st">{status}</div>}
          <TableSearch value={q} onChange={setQ} shown={vrows.length} total={ev.rows.length} label="Search variants" placeholder={`Search variants (${ev.rows.length})`} />
        </div>
        <div className="ls">
          {vrows.length === 0 && <div className="dp-mut" style={{ padding: '14px 0' }}>No variant matches your search.</div>}
          {vrows.map(r => {
            const chip = variantChip(r), pm = phoneMargin(r), pl = priceLine(r)
            const sub = [r.colour, r.size].filter(Boolean).join(' · ')
            const noCost = skus.find(s => s.sku === r.sku)?.ml == null
            return (
              <div key={r.sku} className="dp-vk">
                <div className="top"><div style={{ minWidth: 0 }}><b>{variantLabel(r)}</b>{sub && <em>{sub}</em>}</div>{chip && <span className={`chp ${chip.tone}`}>{chip.text}</span>}</div>
                <div className="g3">
                  <div><em>Stock</em><b className={r.stock <= 0 ? 'dp-bad' : ''}>{n0(r.stock)}</b></div>
                  <div><em>Cover</em>{r.stock <= 0 ? <b className="dp-bad">OOS</b> : <b className={r.coverBefore != null && r.coverBefore < 14 ? 'dp-bad' : ''}>{coverText({ coverDays: r.coverBefore, stock: r.stock })}</b>}</div>
                  {showMa ? <div><em>Margin</em><b>{pm && !noCost ? <span className={`bdg ${pm === 'OK' ? 'ok' : 'lo'}`}>{pm}</span> : <span className="dp-mut">–</span>}</b></div>
                    : <div><em>Demand</em><b>{Math.round((r.rateBefore / totalNormal) * 100)}%</b></div>}
                </div>
                {editing === r.sku && (
                  <div className="pm ro"><span className="pe">Price ₹<input className="dp-in ed" inputMode="numeric" autoFocus aria-label={`Suggested price ${r.sku}`} value={groupIN(txt)}
                    onChange={e => setTxt(e.target.value.replace(/[^0-9]/g, ''))} onBlur={() => commit(r.sku)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></span></div>
                )}
                {editing !== r.sku && !noCost && r.priceNow != null && (
                  <button type="button" className="pm" aria-label={`Edit price ${r.sku}`} onClick={() => { setEditing(r.sku); setTxt(String(Math.round(r.newPrice ?? r.priceNow))) }}>
                    {pl ? <span>Price <s>{inrUnit(pl.from)}</s> → <span className="to">{inrUnit(pl.to)}</span></span> : <span>Price <span className="to">{inrUnit(r.priceNow)}</span> <span className="dp-mut">· no change</span></span>}
                    {pl && <span className={`pc ${pl.up ? 'up' : 'dn'}`}>{pl.label}</span>}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {(
          <div className="ft">
            <div className="res">If applied: <b className={ev.revenueGain30 >= 0 ? 'dp-good' : 'dp-bad'}>{ev.revenueGain30 >= 0 ? '+' : '−'}{inrShort(Math.abs(ev.revenueGain30))} revenue this month</b>{ev.daysToClear != null ? ` · slow variants clear in ~${daysText(ev.daysToClear)}` : ''}</div>
            <div className="bt"><button type="button" className="dp-btn pri" onClick={exportList}>Export price list</button><button type="button" className="dp-btn" onClick={() => vi.reset(key)}>Reset</button></div>
          </div>
        )}
      </div>
    </div>, document.body)
}
