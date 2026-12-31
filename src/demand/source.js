// Global Source filter of Inventory > Demand planning (All · Import · Domestic · In-house).
// The summary is filtered ONCE here, so every tab, KPI, table, calendar, export and the planner see only that source's SKUs.
// Trend blocks (growth, sales YoY, seasonality ...) are precomputed per source by the generator under summary.bySource[source] and overlaid.
// One mapping for the whole app lives in src/productSource.js (Inventory tabs use it too); re-exported here.
import { SOURCES, SOURCE_PARAM, parseSource, readSourceFromUrl, writeSourceToUrl } from '../productSource.js'
export { SOURCES, SOURCE_PARAM, parseSource, readSourceFromUrl, writeSourceToUrl }
// Demand planning plans a SKU with no Product_Source as Domestic (plan.js defaults); the Inventory tabs show it as 'Not mapped' instead.
export const skuSource = s => s?.source || 'Domestic'
// Keys the generator precomputes per source (same shapes as the top-level ones).
export const SOURCE_BLOCKS = ['growth', 'yoy', 'salesYoY', 'seasonality', 'seasonMonths', 'seasonalityYoY', 'seasonalityByProduct', 'trend12ByProduct', 'productHistory']

export function filterSummary(summary, source) {
  if (!summary || !source || source === 'All') return summary
  const skus = (summary.skus || []).filter(s => skuSource(s) === source)
  const keys = new Set(skus.map(s => s.product))
  const out = { ...summary, skus, source, products: (summary.products || []).filter(p => keys.has(p.key)) }
  const b = summary.bySource?.[source]
  if (b) { for (const k of SOURCE_BLOCKS) if (b[k] !== undefined) out[k] = b[k] }
  else out.sourceTrendsMissing = true
  return out
}
