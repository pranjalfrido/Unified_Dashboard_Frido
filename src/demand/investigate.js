// r14: "Investigate" chip. One source of truth: the generator sets row.investigate / row.inStockDays30; the UI reads them (fallback = same rule on the row fields).
// Rule: for-sale SKU, Best (30-day) >= minBest units/day (noise floor, 5 since r17), known SELLABLE in-stock days (same flag the rates use, incl. the tiny-stock rule)
// on >= minInStock of the last 30 days, and Now < nowFrac x Best.
export const INVESTIGATE_RULE = { window: 30, minInStock: 20, nowFrac: 0.1, minBest: 5 }
export const INVESTIGATE_TEXT = 'Selling far below usual while in stock — check listing/channel'
export const investigateRule = (best, now, inStockDays30, notForSale, rule = INVESTIGATE_RULE) =>
  !notForSale && Number(best) >= rule.minBest && Number(inStockDays30) >= rule.minInStock && Number(now) < rule.nowFrac * Number(best)
export const isInvestigate = r => {
  if (!r) return false
  if (typeof r.investigate === 'boolean') return r.investigate && Number(r.rates?.best) >= INVESTIGATE_RULE.minBest   // r17: payloads built under the old 1/day floor are re-filtered here
  return investigateRule(r.rates?.best, r.rates?.now, r.inStockDays30, r.notForSale)
}
export const investigateRows = rows => (rows || []).filter(isInvestigate)
const nf = v => Math.round(Number(v) * 10) / 10
export const investigateTitle = rows => {
  const l = investigateRows(rows)
  if (!l.length) return ''
  if (l.length === 1) return `${INVESTIGATE_TEXT} (Now ${nf(l[0].rates?.now)}/day vs Best ${nf(l[0].rates?.best)}/day)`
  return `${INVESTIGATE_TEXT}\n` + l.slice(0, 6).map(r => `${r.sku}: Now ${nf(r.rates?.now)}/day vs Best ${nf(r.rates?.best)}/day`).join('\n') + (l.length > 6 ? `\n+ ${l.length - 6} more` : '')
}
// Chip descriptor: null when none flagged or the viewer is marketing-only (caller passes `show`).
export function investigateChip(rows, show = true) {
  if (!show) return null
  const l = investigateRows(rows)
  if (!l.length) return null
  return { n: l.length, text: l.length > 1 ? `Investigate · ${l.length}` : 'Investigate', title: investigateTitle(l) }
}
// Chip for plan rows: looks each row up in the summary SKU index (plan rows may not carry the payload fields).
export const investigateChipFor = (idx, rows, show = true) => investigateChip((rows || []).map(r => (idx instanceof Map ? idx.get(r?.sku) : null) || r), show)
