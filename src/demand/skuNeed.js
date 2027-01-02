// Phone product page: the calm "Why order" per-SKU card. Pure logic, no React.
// One line per sellable SKU (same rows and order quantities as the headline: productOrderMix), sorted by order qty desc.
//   need = rate x target days; has = stock + putaway + open PO - backlog; covered % = has / need.
// The working rows of a SKU always add up to its order qty (a rounding / floor line closes any gap), and the SKU orders add up to the headline.
import { productOrderMix } from './product.js'

const R = v => Math.round(v || 0)
const fmtN = v => R(v).toLocaleString('en-IN')
const fmtN1 = v => (Math.round((v || 0) * 10) / 10).toLocaleString('en-IN')
const code = s => String(s || '').replace(/^FR-/, '')
const sizeShort = s => (s ? String(s).replace(/\s*mm\b/gi, '').replace(/\s*[xX×]\s*/g, '×') : null)

export function methodLabel(choice, method) {
  if (method === 'best') return `Best ${choice?.window ?? 30}-day`
  if (method === 'custom') return '× Forecast'
  if (method === 'mult') return '× Forecast'
  return method ? method.charAt(0).toUpperCase() + method.slice(1) : 'Forecast'
}

// rows = plan rows (with colour / size merged in). fmt = date formatter. Returns { lines, summary, note, foot, total }.
export function skuNeedModel(rows, edits = null, fmt = d => d) {
  const mix = productOrderMix(rows, edits)
  const by = new Map(rows.map(r => [r.sku, r]))
  const lines = mix.lines.map(l => {
    const r = by.get(l.sku) || {}
    const need = l.need, has = l.have, order = l.order
    const covered = has >= need - 0.5
    const pct = need > 0.5 ? (covered ? 100 : Math.min(99, Math.max(0, Math.round((has / need) * 100)))) : 100
    const hasPo = l.inbound > 0
    const eta = hasPo ? fmt(l.inboundEta) : null
    const etaTxt = hasPo && eta ? `${l.etaAssumed ? '~' : ''}${eta}` : null
    const sellable0 = Math.max(0, (r.stock || 0) + (r.putaway || 0) - (r.backlog || 0))
    // units sold before the stock is replenished: before the PO lands when there is one, otherwise before a new order could arrive (lead time)
    const lostPo = hasPo ? R(l.shortUntil) : 0
    const lostNoPo = !hasPo && order > 0 && (r.rate || 0) > 0 ? R(Math.max(0, r.rate * (r.lt || 0) - sellable0)) : 0
    const lost = lostPo || lostNoPo
    const runsOut = !hasPo && r.runsOutDate && (order > 0 || !covered) ? `runs out ~${fmt(r.runsOutDate)}` : null
    const detail = {
      base: [`Need ${fmtN(need)}`, `has ${fmtN(has)}`, ...(etaTxt ? [`PO ${etaTxt}`] : []), ...(runsOut ? [runsOut] : [])].join(' · '),
      red: lost > 0 && order > 0 ? (hasPo ? `${fmtN(lost)} lost till then` : `${fmtN(lost)} lost`) : null,
      tail: lost > 0 && order <= 0 && hasPo ? `${fmtN(lost)} short before ${etaTxt || 'the PO lands'}` : null,
    }
    // working rows, signed; they add up to `order`
    const overridden = !!r.targetOverridden
    const days = overridden ? R(r.targetDoi) : R((r.lt || 0) + (r.review || 0))
    const demand = overridden ? need : (r.rate || 0) * ((r.lt || 0) + (r.review || 0))
    const safety = overridden ? 0 : need - demand
    const backlog = r.backlog || 0
    const work = [{ key: 'demand', label: `${fmtN1(r.rate)} /day × ${days} days`, v: demand, sign: 1 }]
    if (!overridden && Math.abs(safety) >= 0.5) work.push({ key: 'safety', label: `+ safety stock${r.abc ? ` (${r.abc} class)` : ''}`, v: safety, sign: 1 })
    if (backlog > 0.5) work.push({ key: 'backlog', label: '+ backlog (orders waiting)', v: backlog, sign: 1 })
    work.push({ key: 'stock', label: '− stock and putaway', v: (r.stock || 0) + (r.putaway || 0), sign: -1 })
    if (hasPo) work.push({ key: 'po', label: `− PO landing ${etaTxt || ''}`.trim(), v: l.inbound, sign: -1 })
    const sum = work.reduce((a, w) => a + w.sign * w.v, 0)
    const round = order - sum
    if (Math.abs(round) >= 0.5) work.push({ key: 'round', label: order <= 0 ? '+ floor at 0 (already covered)' : '+ rounding / your edit', v: Math.abs(round), sign: round >= 0 ? 1 : -1 })
    const lostNote = lost > 0 ? (hasPo ? `${fmtN(lost)} lost before the PO lands${r.expedite || r.gapDays > 0 ? ' · expedite PO to cut this' : ''}` : `${fmtN(lost)} lost before a new order could arrive`) : null
    return {
      sku: l.sku, code: code(l.sku), colour: r.colour || null, size: sizeShort(r.size) || null, order, orderText: fmtN(order),
      need, has, pct, covered, coverText: covered ? 'covered' : `${pct}% covered`, detail, work, lostNote, lost,
    }
  })
  const n = lines.length
  const short = lines.filter(l => l.order > 0).length
  const inboundTotal = lines.reduce((a, l) => a + (by.get(l.sku)?.openPo || 0), 0)
  const etas = lines.map(l => by.get(l.sku)).filter(r => r && r.openPo > 0).map(r => r.inboundEtaUsed || r.inboundEta).filter(Boolean).sort()
  const poPart = inboundTotal > 0 ? `PO of ${fmtN(inboundTotal)} lands ${etas[0] ? fmt(etas[0]) : 'soon'}. ` : ''
  const note = short > 0 ? `${poPart || 'No PO on the way. '}${short} of ${n} SKU${n === 1 ? ' is' : 's are'} still short${inboundTotal > 0 ? ' after it' : ''}.` : `${poPart}All SKUs covered.`
  const src = lines.length ? rows.filter(r => !r.notForSale && r.orderQty > 0) : []
  const pool = src.length ? src : rows.filter(r => !r.notForSale)
  const lt = R(Math.max(0, ...pool.map(r => r.lt || 0))), review = R(Math.max(0, ...pool.map(r => r.review || 0)))
  return {
    lines, total: mix.total, needTotal: mix.needTotal, haveTotal: mix.haveTotal, note, short,
    foot: `Need = rate × (${lt} d lead + ${review} d review) + safety. Has = stock + putaway + PO − backlog. Tap a SKU for the working.`,
  }
}
