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

// r29: some item-master names arrive double-encoded (UTF-8 read as Windows-1252): 'Chair ï¿½ Black', 'Pillow â€“ Grey', '800Ã—400'.
// Repair the common sequences, then treat a lost character like cleanName did: letter + ? + s = apostrophe, between spaces = dash, else dropped.
const MOJIBAKE = [[/\u00e2\u20ac\u201c/g, '\u2013'], [/\u00e2\u20ac\u201d/g, '\u2014'], [/\u00e2\u20ac\u2122/g, '\u2019'], [/\u00e2\u20ac\u02dc/g, '\u2018'], [/\u00e2\u20ac\u0153/g, '\u201c'], [/\u00e2\u20ac\u009d/g, '\u201d'], [/\u00c3\u2014/g, '\u00d7'], [/\u00c2\u00a0/g, ' '], [/\u00ef\u00bf\u00bd/g, '\ufffd']]
export function fixText(s) {
  if (typeof s !== 'string') return s
  let t = s
  for (const [re, to] of MOJIBAKE) t = t.replace(re, to)
  return t.replace(/(\p{L})\uFFFD(?=s\b)/gu, "$1'").replace(/ \uFFFD /g, ' \u2013 ').replace(/\uFFFD/g, '')
}

// r30 (item 6): the product name as the screens show it (planner / drawer / Critical): the part of the product key after 'Category::'. The item-master name is the SKU name.
export const screenProductName = r => (r ? String(r.product || '').split('::').pop() || r.subCategory || r.name || '' : '')

// SKU-level name everywhere: "SKU code · sub-category" (never the item-master product name, never size/colour text).
export const skuLabel = r => (r ? `${r.sku}${r.subCategory ? ` · ${r.subCategory}` : ''}` : '')
