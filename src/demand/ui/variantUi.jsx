/* eslint-disable react-refresh/only-export-components */
// Variant balance building blocks shared by the Variant balance tab and the deep-dive section.
import { useCallback, useState } from 'react'
import { suggestPrices, priceListRows, BELOW_FLOOR_TEXT, RULES, daysText, variantLabel as mathLabel, groupVariantRows, costLabel, coverText, backlogText } from '../index.js'
import { exportCSV } from '../../utils.js'
import { Info, Pill, STATUS_COL, n0, n1, inrShort, inrUnit } from './kit.jsx'
import { INFO2 } from './infoText2.js'

// colour · size · SKU code ('size ?' / 'colour ?' when unknown). Works for sku, plan-row and evaluation-row objects.
export const variantLabel = r => mathLabel(r).text
export { groupVariantRows, costLabel, coverText, backlogText }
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
export const pctSigned = (x, digits = 0) => (x == null || !Number.isFinite(x) ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(digits)}%`)

const CSS = `
.dp-vt{width:100%;border-collapse:collapse;font-size:12.5px}
.dp-vt th{font-size:11px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);font-weight:600;text-align:right;padding:6px 8px;border-bottom:1px solid var(--ln);white-space:nowrap}
.dp-vt th:first-child,.dp-vt td:first-child{text-align:left}
.dp-vt td:first-child{white-space:nowrap}
.dp-vt th.l,.dp-vt td.l{text-align:left}
.dp-vt td{padding:9px 8px;border-bottom:1px solid #eef2ef;text-align:right;vertical-align:middle}
.dp-vt tr:last-child td{border-bottom:0}
.dp-vwrap{overflow-x:auto}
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
.dp-vt td.vl{white-space:normal;min-width:150px;word-break:break-word}
.dp-hard{margin-top:10px;font-size:11.5px;color:var(--mu)}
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
export function effectText(r) {
  if (r.blocked) return r.blocked
  if (r.belowFloor) return BELOW_FLOOR_TEXT
  if (r.role === 'fast') {
    if (r.stock <= 0) return r.note || 'Out of stock: restock (add to PO)'
    if (r.changed) return `cover ${n0(r.coverBefore)} → ${n0(r.coverAfter)} days, add to PO`
    return r.note || 'Add to PO'
  }
  if (r.role === 'slow') {
    if (r.changed && r.daysToClear != null) return `clears in ~${daysText(r.daysToClear)}${r.coverBefore != null ? ` (was ${n0(r.coverBefore)})` : ''}`
    return r.note || '–'
  }
  return r.note || '–'
}

export function PriceBox({ r, onChange, disabled }) {
  const [txt, setTxt] = useState(null)
  const shown = txt ?? (r.newPrice != null ? String(Math.round(r.newPrice)) : '')
  const commit = () => { if (txt != null) { onChange(txt === '' ? null : Number(txt)); setTxt(null) } }
  if (r.priceNow == null) return <span className="dp-mut">–</span>
  return <input className={`dp-in dp-pin${r.changed ? ' ed' : ''}`} inputMode="numeric" aria-label={`Suggested price ${r.sku}`} disabled={disabled} value={shown}
    onChange={e => setTxt(e.target.value.replace(/[^0-9]/g, ''))} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

// The per-product card body: variant table, sliders, result, buttons.
export function VariantBody({ d, ev, skus, inp, vi, compact }) {
  const margin = d.access?.margin, cost = d.access?.cost
  const key = ev.key
  const totalNormal = ev.rows.reduce((a, r) => a + (r.rateBefore || 0), 0) || 1
  const skuOf = sku => skus.find(s => s.sku === sku) || {}
  const costOf = sku => (skuOf(sku).unitCost ?? null)
  const groups = groupVariantRows(ev.rows)
  const colSpan = 7 + (margin ? 2 : 0) + (compact ? 0 : 1)
  const el = skus[0]?.elasticity
  const elVal = inp.elasticity ?? (el?.value ?? RULES.defaultElasticity)
  const elEst = inp.elasticity == null ? (el?.estimated !== false) : false
  const addPo = () => {
    let n = 0
    for (const r of ev.rows) if (r.role === 'fast') { const q = d.plan?.bySku?.[r.sku]?.orderQty; if (q > 0 && d.setQtyEdit) { d.setQtyEdit(r.sku, q); n++ } }
    vi.setNote?.(n ? `${n} fast variant${n > 1 ? 's' : ''} added to the PO draft (Order planner).` : 'No order quantity needed for the fast variants right now.')
  }
  const exportList = () => exportCSV(priceListRows([ev]), `price_list_${String(ev.name || key).replace(/\W+/g, '_')}.csv`)
  const hasFast = ev.rows.some(r => r.role === 'fast')
  return (
    <>
      <div className="dp-vwrap">
        <table className="dp-vt">
          <thead><tr>
            <th>Variant</th><th>Share of demand<Info text={INFO2.vbShareDemand} /></th><th>Stock</th><th>Cover<Info text={INFO2.vbCover} /></th><th>Price now</th>
            <th>Suggested<Info text={INFO2.vbSuggested} /></th><th>Change</th>
            {margin && <><th>CM1 after<Info text={INFO2.vbCm1} /></th><th>CM2 after<Info text={INFO2.vbCm2} /></th></>}
            {!compact && <th className="l">Effect</th>}
          </tr></thead>
          <tbody>
            {groups.map(g => [
              groups.length > 1 && <tr key={`g${g.colour}`} className="dp-vcol"><td colSpan={colSpan}>{g.colour}</td></tr>,
              ...g.rows.map(r => {
                const sk = skuOf(r.sku), noCost = margin && sk.unitCost == null, est = margin && sk.unitCost != null && sk.costEstimate === true
                const bl = backlogText(d.plan?.bySku?.[r.sku])
                const cv = <>{coverText({ coverDays: r.coverBefore, stock: r.stock })}{bl && <div className="dp-mut" style={{ fontSize: 11 }}>{bl}</div>}</>
                return (
                  <tr key={r.sku}>
                    <td className="vl"><b>{variantLabel(r)}</b>{r.sizeKnown === false && <Info text={INFO2.vbSizeUnknown} label="About unknown size" />}{r.role !== 'other' && <div className="dp-mut" style={{ fontSize: 11 }}>{r.role === 'fast' ? 'nearly out' : 'extra stock'}</div>}</td>
                    <td>{Math.round((r.rateBefore / totalNormal) * 100)}%</td>
                    <td className={r.stock <= 0 ? 'dp-bad' : ''}>{n0(r.stock)}{cost && costOf(r.sku) != null && r.role === 'slow' ? <div className="dp-mut" style={{ fontSize: 11 }}>{inrShort(r.stock * costOf(r.sku))} at cost{est && <CostTag row={sk} info={false} />}</div> : null}</td>
                    <td className={r.coverBefore == null ? '' : r.coverBefore < 14 ? 'dp-bad' : ''}>{r.stock <= 0 ? <><b className="dp-bad">OOS</b>{bl && <div className="dp-mut" style={{ fontSize: 11 }}>{bl}</div>}</> : cv}</td>
                    <td>{r.priceNow != null ? inrUnit(r.priceNow) : '–'}</td>
                    <td>{noCost ? <span className="dp-mut">–</span> : <PriceBox r={r} disabled={!margin} onChange={p => vi.setPrice(key, r.sku, p)} />}</td>
                    <td className={r.changePct > 0 ? 'dp-good' : r.changePct < 0 ? 'dp-bad' : 'dp-mut'}>{r.changed && !noCost ? pctSigned(r.changePct) : '–'}</td>
                    {margin && (noCost
                      ? <td colSpan={2}><CostTag row={sk} /></td>
                      : <><td>{r.cm1PctAfter != null ? `${Math.round(r.cm1PctAfter * 100)}%` : '–'}{est && <CostTag row={sk} info={false} />}</td><td>{r.cm2After != null ? inrUnit(r.cm2After) : '–'}{est && <CostTag row={sk} info={false} />}</td></>)}
                    {!compact && <td className={`l ${r.belowFloor ? 'dp-warn' : 'dp-mut'}`} style={{ whiteSpace: 'normal', minWidth: 180 }}>{noCost ? "no cost: can't check CM1/CM2" : effectText(r)}{r.belowFloor && !noCost && <Info text={INFO2.vbBelow} />}</td>}
                  </tr>
                )
              }),
            ])}
          </tbody>
        </table>
      </div>
      {compact && ev.rows.some(r => r.belowFloor || r.note) && <div className="dp-note" style={{ marginTop: 8 }}>{ev.rows.filter(r => r.belowFloor || r.note).map(r => `${variantLabel(r)}: ${margin && skuOf(r.sku).unitCost == null ? "no cost: can't check CM1/CM2" : effectText(r)}`).join(' · ')}</div>}
      {!margin && <div className="dp-note" style={{ marginTop: 10 }}>CM1 / CM2 need P&L access, so profit floors cannot be checked and no prices are suggested. <Info text={INFO2.vbNeedsPnl} /></div>}
      <div className="dp-vsl">
        <div><label>CM1 floor (this product)<Info text={INFO2.vbFloor} /></label>
          <input type="range" min={0} max={60} step={1} value={Math.round(inp.cm1Floor * 100)} aria-label="CM1 floor" onChange={e => vi.set(key, { cm1Floor: Number(e.target.value) / 100 })} />
          <small>{Math.round(inp.cm1Floor * 100)}%{inp.cm1Floor === RULES.cm1Floor ? ' default' : ''}; never below CM2 ₹0</small></div>
        <div><label>Switch share (colour → colour)<Info text={INFO2.vbShare} /></label>
          <input type="range" min={0} max={60} step={1} value={Math.round(inp.switchShare * 100)} aria-label="Switch share" onChange={e => vi.set(key, { switchShare: Number(e.target.value) / 100 })} />
          <small>{Math.round(inp.switchShare * 100)}%{inp.switchShare === RULES.switchShare ? ' default' : ''} · assumption</small></div>
        <div><label>Price response<Info text={INFO2.vbElastic} /></label>
          <input type="range" min={-30} max={-2} step={1} value={Math.round(elVal * 10)} aria-label="Price response" onChange={e => vi.set(key, { elasticity: Number(e.target.value) / 10 })} />
          <div className="big">{n1(elVal)}</div><small>{elEst ? 'estimated (default)' : inp.elasticity != null ? 'set by you' : `from ${el?.nSteps ?? 0} past price changes`}</small></div>
        <div><label>Result this month<Info text={INFO2.vbResult} /></label>
          <div className="big dp-good">{ev.revenueGain30 >= 0 ? '+' : '−'}{inrShort(Math.abs(ev.revenueGain30))} revenue{margin && <> · <span className={ev.cm2Gain30 >= 0 ? '' : 'dp-bad'}>{ev.cm2Gain30 >= 0 ? '+' : '−'}{inrShort(Math.abs(ev.cm2Gain30))} CM2</span></>}</div>
          <small>{ev.daysToClear != null ? `slow variants clear in ~${daysText(ev.daysToClear)}` : 'no slow stock to clear'}{ev.daysGained > 0 ? ` · +${n0(ev.daysGained)} days on the nearly-out variant` : ''}</small></div>
      </div>
      <div className="dp-hard">Never a loss: CM2 stays at or above ₹0 (hard stop) and discounts never go below the CM1 floor. Price rises are capped at +15% and MRP.</div>
      <div className="dp-vbtn">
        <button type="button" className="dp-btn" onClick={exportList} disabled={!margin}>Export price list</button>
        <button type="button" className="dp-btn" onClick={() => vi.reset(key)}>Reset to suggested</button>
        {hasFast && <button type="button" className="dp-btn pri" onClick={addPo}>Add PO for fast variants</button>}
      </div>
      {vi.note && <div className="dp-mut" style={{ marginTop: 8, fontSize: 12 }}>{vi.note}</div>}
    </>
  )
}

