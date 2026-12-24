// Vendor Central gross revenue incl. GST (ordered revenue) for the selected range.
// Same basis as the API's Amazon total (api/bq.js chMap['Amazon'] = Seller Central gross + the sum of the VC account rows), so
// Amazon Overall = Seller Central + Vendor Central. The SKU-grain resolvedAgg.gross is only a fallback: it is built from SKU rows,
// so it reads 0 when a range returns none (blank/unmapped SKUs), while the account and daily rows still carry the revenue.
const n = v => (typeof v === 'number' && isFinite(v) ? v : 0)
export function vcGrossOf(vc) {
  const acc = (vc?.accounts || []).reduce((s, a) => s + n(a.orderedRev), 0)
  if (acc > 0) return acc
  const day = (vc?.daily || []).reduce((s, d) => s + (d.estimated ? 0 : n(d.orderedRev)), 0)
  if (day > 0) return day
  return n(vc?.resolvedAgg?.gross)
}
