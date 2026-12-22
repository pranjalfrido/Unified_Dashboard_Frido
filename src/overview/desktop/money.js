// Desktop Overview rupee format (owner rule, Dec 2026): totals in Cr / L / K (₹1.86 Cr, ₹12.4 L, ₹45.2 K), under ₹1,000 the exact rupees.
import { fmt as baseFmt, fmtN } from '../../utils.js'

export const fmt = v => {
  if (v == null || isNaN(v)) return '₹0'
  const a = Math.abs(v), s = baseFmt(a)
  return v < 0 && Math.round(a) !== 0 ? `−${s}` : s
}
export { fmtN }
