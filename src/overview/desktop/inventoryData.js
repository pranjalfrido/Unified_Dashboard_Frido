// Pure data for the desktop Inventory tiles: the same numbers the old "State of the business" strip showed
// (invSnapshotData.summary and the top-20 SKU DOI), regrouped. No new formulas.
import { desktopStatus } from '../../config/metricTargets.js'
import { splitStock } from '../../inventory/notForSale.js'

// Weighted-average DOI (by units in stock) over the 20 SKUs with the most revenue; same rule as the old strip.
export function top20Doi({ skus = [], skuRows = [] }) {
  if (!skus.length || !skuRows.length) return null
  const rev = {}
  skuRows.forEach(r => { const k = r.sku || 'Unknown'; rev[k] = (rev[k] || 0) + (r.rev || 0) })
  const top = Object.entries(rev).sort((a, b) => b[1] - a[1]).slice(0, 20)
  const bySku = new Map(skus.map(s => [String(s.sku).trim().toLowerCase(), s]))
  let invt = 0, w = 0, matched = 0
  top.forEach(([sku]) => { const s = bySku.get(String(sku).trim().toLowerCase()); if (!s || s.doi == null || !s.totalInvt) return; matched++; invt += s.totalInvt; w += s.doi * s.totalInvt })
  if (!matched || !invt) return null
  return { doi: Math.round(w / invt), matched }
}
const band = d => (d <= 2 ? 'Critical' : d <= 15 ? 'Low' : d <= 45 ? 'Sufficient' : 'Excess')
// Dead stock = sellable SKUs only (spare covers / spare parts are shown as a separate "Not for sale" line).
// Same definition as the summary (sku.isDead); falls back to the summary when the file has no per-SKU isDead flag.
export function sellableDead(inv) {
  const s = inv?.summary || {}
  const skus = inv?.skus
  if (!Array.isArray(skus) || !skus.length || !skus.some(k => 'isDead' in k)) return { units: s.deadStockUnits || 0, skus: s.deadStockCount || 0, notForSaleUnits: 0, notForSaleSkus: 0 }
  const r = splitStock(skus)
  return { units: r.sellable.deadUnits, skus: r.sellable.deadSkus, notForSaleUnits: r.notForSale.totalUnits, notForSaleSkus: r.notForSale.skus }
}
export function inventoryTiles({ inv, skuRows }) {
  if (!inv) return null
  const s = inv.summary || {}
  const t20 = top20Doi({ skus: inv.skus, skuRows })
  return {
    risk: { value: s.criticalLowCount || 0, status: desktopStatus('stockoutRiskSkus', s.criticalLowCount || 0) },
    dead: (() => { const d = sellableDead(inv); return { units: d.units, skus: d.skus, nfsUnits: d.notForSaleUnits, nfsSkus: d.notForSaleSkus } })(),
    total: { units: s.totalInvt || 0, skus: s.skuCount || 0 },
    doi: s.doi != null ? { value: s.doi, band: band(s.doi) } : null,
    top20: t20 ? { ...t20, status: t20.doi <= 2 ? 'bad' : t20.doi <= 15 ? 'warn' : 'good' } : null,
  }
}
export const DOI_BAND = band
