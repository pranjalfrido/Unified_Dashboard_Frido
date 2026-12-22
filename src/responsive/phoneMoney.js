// Phone / tablet rupee formats (owner rule, 22 Dec 2026): ONE format per column / tile group.
//   rsTotal  totals in Cr / L / K:   ₹1.86 Cr · ₹12.4 L · ₹4.2 K · ₹840   (Cr 2 decimals, L and K 1 decimal, under 1,000 whole rupees)
//   rsUnit   per-unit values (AOV, ASP, CAC, avg ticket, cost per trip / order / shipment) in whole rupees: ₹1,245
// Display only. Phone-local on purpose: the shared formatters in utils.js / overview/desktop/money.js / shell/rupees.js are not touched,
// so desktop text stays as it is. Minus sign is the typographic "−" like the other phone formatters; null / NaN show ₹0 like the formatters they replace.
const sign = v => (v < 0 ? '−' : '')
export function rsTotal(v) {
  if (v == null || !Number.isFinite(+v)) return '₹0'
  const a = Math.abs(+v)
  if (a >= 1e7) return `${sign(+v)}₹${(a / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${sign(+v)}₹${(a / 1e5).toFixed(1)} L`
  if (a >= 1e3) return `${sign(+v)}₹${(a / 1e3).toFixed(1)} K`
  return `${Math.round(a) === 0 ? '' : sign(+v)}₹${Math.round(a).toLocaleString('en-IN')}`
}
export function rsUnit(v) {
  if (v == null || !Number.isFinite(+v)) return '₹0'
  const r = Math.round(Math.abs(+v))
  return `${r === 0 ? '' : sign(+v)}₹${r.toLocaleString('en-IN')}`
}
// Same as rsTotal, but 0 / missing show a dash (inventory screens, where ₹0 means "no value").
export const rsTotalDash = v => (v == null || !Number.isFinite(+v) || +v === 0 ? '—' : rsTotal(v))
