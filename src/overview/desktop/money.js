// Desktop Overview rupee format: no "K". Under ₹1 L the full rupee amount with Indian grouping (₹95,760), then L / Cr as elsewhere.
import { fmt as baseFmt, fmtN } from '../../utils.js'

export const fmt = v => {
  if (v == null || isNaN(v)) return '₹0'
  const a = Math.abs(v)
  const s = a >= 1e5 ? baseFmt(a) : `₹${Math.round(a).toLocaleString('en-IN')}`
  return v < 0 && Math.round(a) !== 0 ? `−${s}` : s
}
export { fmtN }
