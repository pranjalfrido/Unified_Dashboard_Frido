import { GAP_COLS } from '../pcDefs.jsx'
import { download } from '../productCostFmt.js'

// Export ▾ items of the new layout that are not the SKU table: every Data health list in one workbook (one row per item,
// the card's title in the Type column, the columns the list downloads today), and the import shipments.
export function gapRows(cards, gaps) {
  const out = []
  for (const c of cards || []) {
    const def = GAP_COLS[c.key]
    if (!def || !gaps?.[c.key]) continue
    for (const x of gaps[c.key]) out.push({ Type: c.title, ...def[1](x) })
  }
  return out
}
export const downloadGaps = (cards, gaps) => download('product_cost_data_health', gapRows(cards, gaps))
export const downloadShipments = ships => download('import_shipments', ships.map(s => ({ Invoice: s.voucher, Vendor: s.vendor, Date: s.date, 'Goods ₹': s.goods, 'Landed ÷ goods': s.mult ?? null, Status: s.status })))
