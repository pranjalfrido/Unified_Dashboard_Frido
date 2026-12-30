// Variant balance, product level: one compact row per product whose selling variants are out / low while other variants hold big stock.
// Pure; builds on rebalanceList / suggestPrices (variants.js). Rows are keyed by product; the variant detail lives in row.ev.
import { rebalanceList, suggestPrices, groupByProduct } from './variants.js'
import { productAvailability } from './product.js'

const pct = x => `${Math.round(Math.abs(x) * 100)}%`
export function actionSummary(ev, { margin = true } = {}) {
  const fast = ev.rows.filter(r => r.role === 'fast'), slow = ev.rows.filter(r => r.role === 'slow')
  const disc = slow.filter(r => r.changed && r.changePct < 0), below = slow.filter(r => r.belowFloor)
  const parts = []
  const out = fast.filter(r => r.stock <= 0).length
  parts.push(`Restock ${fast.length} fast variant${fast.length === 1 ? '' : 's'}${out ? ` (${out} out)` : ''}`)
  if (!margin) parts.push('price suggestion needs P&L access')
  else if (disc.length) parts.push(`discount ${disc.length} slow variant${disc.length === 1 ? '' : 's'} (up to −${pct(Math.min(...disc.map(r => r.changePct)))})`)
  else if (below.length) parts.push('slow stock below the price floor: B2B or marketplace deal')
  else parts.push('no price change possible')
  return parts.join(', ')
}

// summary = payload; inputsByProduct = { [productKey]: inputs } (live slider values); opts = { margin, cost }.
export function variantProductList(summary, inputsByProduct = {}, opts = {}) {
  const margin = opts.margin !== false, cost = opts.cost !== false
  const bySku = groupByProduct(summary?.skus)
  const evals = rebalanceList(summary, inputsByProduct)
  return evals.map(ev => {
    const skus = bySku.get(ev.key) || []
    const by = new Map(skus.map(s => [s.sku, s]))
    const slowRows = ev.rows.filter(r => r.role === 'slow')
    const slowUnits = slowRows.reduce((a, r) => a + r.stock, 0)
    let slowCost = 0, missing = 0, est = false
    for (const r of slowRows) { const s = by.get(r.sku); if (s?.unitCost != null) { slowCost += r.stock * s.unitCost; if (s.costEstimate === true) est = true } else missing++ }
    const av = productAvailability(skus)
    return {
      key: ev.key, name: ev.name, category: ev.category,
      availability: av.availability, effectivelyOos: av.effectivelyOos,
      fast: ev.fast.length, slow: ev.slow.length, slowUnits,
      slowCost: cost ? slowCost : null, slowCostMissing: cost ? missing : 0, slowCostEstimate: cost && est,
      action: actionSummary(ev, { margin }),
      revenueKept: margin ? Math.max(0, ev.revenueGain30) : null,
      daysToClear: ev.daysToClear, ev,
    }
  }).sort((a, b) => (b.revenueKept ?? 0) - (a.revenueKept ?? 0) || b.slowUnits - a.slowUnits)
}
// Re-evaluate one row with its own slider inputs (used by the open panel only).
export function reevaluate(summary, key, inputs) { return suggestPrices(groupByProduct(summary?.skus).get(key) || [], inputs) }
