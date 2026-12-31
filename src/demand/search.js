// Table search of Inventory > Demand planning: every word typed must appear in the SKU code, product (sub-category) or category (any order, case-insensitive).
export const norm = v => String(v ?? '').toLowerCase()
export function matchSearch(q, ...fields) {
  const words = norm(q).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = fields.flat().map(norm).join(' \u0001 ')
  return words.every(w => hay.includes(w))
}
export const searchActive = q => norm(q).trim() !== ''
