// Inventory Health phone parity (M35, M36): the desktop rules, nothing re-derived. Pure.
import { stockOutRows } from '../desktop/health/healthInsights.js'

const BAD = new Set(['Out of Stock', 'Critical'])
// M35 Ready-to-ship cover (days): ready-to-dispatch units ÷ total avg sale (HealthDesktopV2 `rtdCover`).
export const rtdCoverDays = (rtdInvt, totalAvgSale) => (totalAvgSale > 0 ? rtdInvt / totalAvgSale : null)
// M36 Website vs warehouse. Live on the website with no or critical stock, by avg sale (HealthDesktopV2 `liveBad`).
export const liveNoStockRows = skus => (skus || []).filter(s => s.websiteStatus === 'Live' && BAD.has(s.stockStatus)).sort((a, b) => (b.avgSale || 0) - (a.avgSale || 0))
// Out of stock on the website, in stock at the warehouse, 3+ D2C units in 12 months rule included (stockOutRows).
export const websiteStockOut = skus => stockOutRows(skus || [])
// The page's SKUs for this card: with a Status filter on, take the unfiltered feed (still narrowed by category / sub-category / product).
export function websiteSkus({ filters = {}, regularSkus = [], rawSkus = null }) {
  if (!filters.stockStatus?.length || !rawSkus) return regularSkus
  const has = (a, v) => !a?.length || a.includes(v)
  return rawSkus.filter(r => has(filters.category, r.category) && has(filters.subCategory, r.subCategory) && has(filters.productId, r.sku))
}
