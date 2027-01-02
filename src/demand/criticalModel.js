// Critical & watch tab model (pure). Every list is a view of the SAME plan rows / rolled-up products the Summary and Planner use (d.plan, d.products):
// the tab never plans on its own, so its counts, order qty, gap and ₹ lost always equal the Summary and Planner figures.
import { orderCalendar, productExpedite } from './index.js'
import { investigateRows } from './investigate.js'
import { stockoutRows } from './ui/plannerModel.js'
import { RULES } from './rules.js'
import { effQty } from './ui/plannerModel.js'
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dateShort = s => { if (!s) return '–'; const [, m, d] = String(s).slice(0, 10).split('-'); return `${Number(d)} ${MON[Number(m) - 1]}` }

const byGap = (a, b) => (b.gapLoss || 0) - (a.gapLoss || 0) || b.salesAtRisk30 - a.salesAtRisk30
const withWorst = p => ({ ...p, worst: [...p.rows].sort((a, b) => (a.availableDays ?? 1e9) - (b.availableDays ?? 1e9))[0] })

export function criticalModel(plan, products, summary, today) {
  const idx = new Map((summary?.skus || []).map(s => [s.sku, s]))
  const critical = products.filter(p => p.bucket === 'critical').sort(byGap).map(withWorst)
  const watch = products.filter(p => p.bucket === 'watch').sort(byGap).map(withWorst)
  const expedite = products.filter(p => productExpedite(p.rows, dateShort)).sort(byGap).map(withWorst)
  const fallen = plan.rows.filter(r => r.lifecycle === 'Fallen star' && !r.notForSale && r.stock > 0).map(r => {
    const s = idx.get(r.sku); const now = s?.rates?.now ?? 0, normal = s?.rates?.normal ?? 0
    return { ...r, now, normal, drop: normal > 0 ? 1 - now / normal : 0, gapRs: Math.max(0, normal - now) * 30 * (s?.asp || 0) }
  }).sort((a, b) => b.gapRs - a.gapRs)
  const before = stockoutRows(plan.rows, idx)
  const invest = plan.rows.map(r => ({ ...r, rates: idx.get(r.sku)?.rates || r.rates || {}, investigate: idx.get(r.sku)?.investigate, inStockDays30: idx.get(r.sku)?.inStockDays30 }))
    .filter(r => !r.notForSale && investigateRows([r]).length).sort((a, b) => ((b.rates.best ?? 0) - (b.rates.now ?? 0)) - ((a.rates.best ?? 0) - (a.rates.now ?? 0)))
  const cal = orderCalendar(plan.rows, today, RULES.calendarWeeks)
  return { critical, watch, expedite, fallen, before, invest, idx, cal }
}
// Order qty of a product exactly as the Planner shows it: its sellable rows (or the only row), with the buyer's typed quantities (qtyEdits) where there are any.
export const productOrderQty = (p, edits = {}) => p.rows.filter(r => !r.notForSale || p.rows.length === 1).reduce((a, r) => a + effQty(r, edits), 0)
