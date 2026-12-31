// Number formats: totals in Cr / L / K, per-unit in whole rupees.
const num = n => n != null && Number.isFinite(Number(n))
export function inrShort(n) {
  if (!num(n)) return '–'
  const v = Number(n), a = Math.abs(v), sg = v < 0 ? '-' : ''
  if (a >= 1e7) return `${sg}₹${(a / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${sg}₹${(a / 1e5).toFixed(1)} L`
  if (a >= 1e3) return `${sg}₹${(a / 1e3).toFixed(1)} K`
  return `${sg}₹${Math.round(a)}`
}
export function inrUnit(n) {
  if (!num(n)) return '–'
  return `${Number(n) < 0 ? '-' : ''}₹${Math.round(Math.abs(Number(n))).toLocaleString('en-IN')}`
}
export const pctText = (x, digits = 0) => (num(x) ? `${(Number(x) * 100).toFixed(digits)}%` : '–')

// SKU-level name everywhere: "SKU code · sub-category" (never the item-master product name, never size/colour text).
export const skuLabel = r => (r ? `${r.sku}${r.subCategory ? ` · ${r.subCategory}` : ''}` : '')
