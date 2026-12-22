// Whole-rupee text with Indian grouping (₹12,56,00,000), minus sign for negatives. Used by the new desktop tables that keep one
// rupee style per column (no Cr / L / K mixing). null / NaN show a dash.
export const rsWhole = v => (v == null || !Number.isFinite(+v) ? '—' : `${Math.round(+v) < 0 ? '−' : ''}₹${Math.abs(Math.round(+v)).toLocaleString('en-IN')}`)

// ---- App-wide number rule (owner decision, Dec 2026) -------------------------------------------------------------------------
// TOTALS (revenue, spend, cost, profit, value ...): Cr / L / K, e.g. ₹1.86 Cr, ₹12.4 L, ₹45.2 K, ₹840.
// PER-UNIT values (AOV, ASP, CAC, cost per order / trip / shipment / unit, per-unit rates, avg ticket): whole rupees, ₹1,245.
// One format per column: a column of totals uses ONE unit chosen from its largest value (rsTotalCol), a per-unit column is always whole rupees.
const NB = '\u202f' // narrow no-break space, same as fmt() in utils.js
const sgn = v => (v < 0 ? '−' : '')
const bad = v => v == null || !Number.isFinite(+v)
export const UNITS = { Cr: 1e7, L: 1e5, K: 1e3 }
export function rsTotal(v, { dash = '—' } = {}) {
  if (bad(v)) return dash
  const a = Math.abs(+v)
  if (a >= 1e7) return `${sgn(v)}₹${(a / 1e7).toFixed(2)}${NB}Cr`
  if (a >= 1e5) return `${sgn(v)}₹${(a / 1e5).toFixed(1)}${NB}L`
  if (a >= 1e3) return `${sgn(v)}₹${(a / 1e3).toFixed(1)}${NB}K`
  return `${sgn(v)}₹${Math.round(a).toLocaleString('en-IN')}`
}
export const rsUnit = rsWhole
// Unit for a whole column: the biggest absolute value decides ('Cr' | 'L' | 'K' | '').
export function totalUnit(values) {
  let m = 0
  for (const v of values || []) if (!bad(v)) m = Math.max(m, Math.abs(+v))
  return m >= 1e7 ? 'Cr' : m >= 1e5 ? 'L' : m >= 1e3 ? 'K' : ''
}
// Returns a formatter that writes every value of the column in the same unit (₹0.45 L next to ₹12.4 L, never ₹45 K next to ₹12.4 L).
export function rsTotalCol(values, { dash = '—' } = {}) {
  const u = totalUnit(values)
  if (!u) return v => (bad(v) ? dash : `${sgn(v)}₹${Math.round(Math.abs(+v)).toLocaleString('en-IN')}`)
  const div = UNITS[u], dp = u === 'Cr' ? 2 : 1
  return v => (bad(v) ? dash : `${sgn(v)}₹${(Math.abs(+v) / div).toFixed(dp)}${NB}${u}`)
}
