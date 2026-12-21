// Which Cost months are fully invoiced. Courier, freight and 3PL invoices for a month arrive through the first half of the NEXT month,
// so the previous month is complete only from the 15th on (before that the month before it is the last full one).
//   10 Dec -> last full month 2026-10 (November still being invoiced)   ·   20 Dec -> 2026-11
// Every month after the last full one is "part-invoiced": hatched in every Cost chart and left out of "What stands out" and of
// every vs-previous figure on the desktop layout.
export const BILLING_CUTOFF_DAY = 15
export function lastFullMonth(today = new Date()) {
  const back = today.getDate() >= BILLING_CUTOFF_DAY ? 1 : 2
  // day 1 of the current month, then step back whole months (no overflow from the 31st)
  const d = new Date(today.getFullYear(), today.getMonth() - back, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
// key = 'YYYY-MM' (the ledger's month_year). Unknown / blank keys are never partial.
export const isPartialMonth = (key, today) => /^\d{4}-\d{2}/.test(String(key || '')) && String(key).slice(0, 7) > lastFullMonth(today)
// Rows without the part-invoiced months (key = the field holding 'YYYY-MM').
export const fullMonthsOnly = (rows, key = 'raw', today) => (rows || []).filter(r => !isPartialMonth(r?.[key], today))
