// Global Source filter of Inventory > Demand planning (All · Import · Domestic · In-house).
// The summary is filtered ONCE here, so every tab, KPI, table, calendar, export and the planner see only that source's SKUs.
// Trend blocks (growth, sales YoY, seasonality ...) are precomputed per source by the generator under summary.bySource[source] and overlaid.
export const SOURCES = ['All', 'Import', 'Domestic', 'In-house']
export const SOURCE_PARAM = 'src'
const SLUG = { all: 'All', import: 'Import', domestic: 'Domestic', 'in-house': 'In-house', inhouse: 'In-house' }
export const parseSource = v => SLUG[String(v ?? '').toLowerCase()] || 'All'
export const skuSource = s => s?.source || 'Domestic'   // a SKU with no source is planned as Domestic (see plan.js)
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

export const readSourceFromUrl = (search = typeof window !== 'undefined' ? window.location.search : '') => parseSource(new URLSearchParams(search).get(SOURCE_PARAM))
export function writeSourceToUrl(source) {
  if (typeof window === 'undefined') return
  const u = new URL(window.location.href)
  if (!source || source === 'All') u.searchParams.delete(SOURCE_PARAM); else u.searchParams.set(SOURCE_PARAM, source.toLowerCase())
  window.history.replaceState(window.history.state, '', u)
}
