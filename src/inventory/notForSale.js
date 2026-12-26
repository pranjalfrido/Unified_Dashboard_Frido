// Spare covers and spare parts are not for sale (same list as the Push lever: isNonPushable in metricTargets).
// They stay in supply-side items; they are taken out of the SELLABLE excess and dead-stock figures and shown
// as a separate "Not for sale" line. Pure: works on the `skus` of public/inv-data*.json. No ₹ here (skus carry no unit cost).
import { isNonPushable } from '../config/metricTargets.js'

export const isNotForSale = row => isNonPushable(row)

// Same definitions as scripts/generate-inv-cache.mjs summary and InventoryPage's filtered-view recompute:
// dead = sku.isDead (stock, no sale in 90 days, not a new launch); excess = stockStatus 'Excess'.
export function stockFigures(skus = []) {
  const f = { totalUnits: 0, skus: 0, deadUnits: 0, deadSkus: 0, excessUnits: 0, excessSkus: 0 }
  for (const s of skus) {
    const u = s.totalInvt || 0
    f.skus++; f.totalUnits += u
    if (s.isDead) { f.deadSkus++; f.deadUnits += u }
    if (s.stockStatus === 'Excess') { f.excessSkus++; f.excessUnits += u }
  }
  return f
}

// { all, sellable, notForSale } figures; all = sellable + notForSale.
export function splitStock(skus = []) {
  const sell = [], nfs = []
  for (const s of skus) (isNotForSale(s) ? nfs : sell).push(s)
  return { all: stockFigures(skus), sellable: stockFigures(sell), notForSale: stockFigures(nfs) }
}

// Rows with category / subCategory (the slow-moving and dead-stock sub-category lists): keep sellable ones.
export const sellableRows = (rows = []) => rows.filter(r => !isNotForSale(r))

export const notForSaleText = (units, { skus } = {}) =>
  units > 0 ? `Not for sale: ${Math.round(units).toLocaleString('en-IN')} units${skus != null ? ` (${skus} SKUs)` : ''}` : ''

// Units in the rows of a sub-category list (slow / dead) that belong to not-for-sale items.
export const notForSaleRowUnits = (rows = []) => rows.filter(isNotForSale).reduce((a, r) => a + (r.totalInvt || 0), 0)
