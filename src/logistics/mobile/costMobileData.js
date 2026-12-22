// Logistics → Cost on phones: small shared constants and the headline-change rules of the desktop Cost page.
import { isPartialMonth, fullMonthsOnly } from '../costV2/costPartial.js'
import { ovChange } from '../costV2/costInsights.js'

// Monthly-trend window choices, the same as the desktop 3M / 6M / 12M / All buttons (999 = All).
export const TREND_WINDOWS = [{ id: 3, label: '3M' }, { id: 6, label: '6M' }, { id: 12, label: '12M' }, { id: 999, label: 'All' }]

// Courier, freight and 3PL invoices for a month arrive through the first half of the next month: a part-invoiced month is never
// compared with another month (desktop rule, costV2/costPartial.js). `today` is for tests.

// Overview headline (desktop CostHeadline in the 'all' scope): the selected month's total against the month before it.
// ms = every month, oldest first, [{ raw, month, total }]; selMonths = the month slicer; null when one month is not selected,
// either month is part-invoiced, or there is no previous month.
export function overviewHeadDelta(ms, selMonths, total, today) {
  const sel = [...(selMonths || [])].sort()
  const curRaw = sel.length ? sel[sel.length - 1] : ms?.[ms.length - 1]?.raw
  const ix = (ms || []).findIndex(x => x.raw === curRaw)
  const prevM = ix > 0 ? ms[ix - 1] : null
  const chg = sel.length <= 1 && !isPartialMonth(curRaw, today) && !isPartialMonth(prevM?.raw, today) ? ovChange(total, prevM) : null
  return chg ? { pct: chg.pct, prev: prevM.month } : null
}

// FTL/PTL headline (desktop block of the 'b2b' scope): monthly rows with the invoice-ledger figures where no transporter / vehicle /
// freight-type slicer is on, then the last selected (else last fully invoiced) month against the month before it.
export function ftlMonthRows(varMonthRows, b2b, filters) {
  const ledM = new Map((b2b?.allMonths || b2b?.months || []).map(m => [m.key, m]))
  const sliced = (filters?.couriers || []).length || (filters?.vehicleTypes || []).length || (filters?.freightTypes || []).length
  return (varMonthRows || []).map(m => {
    const l = !sliced ? ledM.get(m.raw) : null
    const billed = l ? Number(l.cost) || 0 : m.billed, trips = l ? Number(l.trips) || 0 : m.trips
    return { ...m, billed, trips, perTrip: trips ? billed / trips : 0 }
  })
}
export function ftlHeadDelta(rowsM, selMonths, head, unpricedRows, today) {
  const selM = selMonths || []
  const lastM = (selM.length ? rowsM.filter(m => selM.includes(m.raw)) : fullMonthsOnly(rowsM, 'raw', today)).slice(-1)[0]
  const prevM = lastM ? rowsM[rowsM.findIndex(m => m.raw === lastM.raw) - 1] : null
  const partial = (lastM && isPartialMonth(lastM.raw, today)) || (prevM && isPartialMonth(prevM.raw, today))
  const pct = partial ? null : lastM && prevM && prevM.billed ? (lastM.billed / prevM.billed - 1) * 100 : (head && head.momPct != null ? head.momPct : null)
  return pct == null || unpricedRows > 0 ? null : pct
}

// 3PL headline (desktop block of the 'tpl' scope): warehousing cost of the one selected month against the previous billed month.
// monthKeys = t.monthKeys; months = tplTrendMonths [{ key, cost }]; noChg = some site is billed but not matched to volume.
export function tplHeadDelta(monthKeys, months, cost, noChg, today) {
  const mk1 = monthKeys || []
  const ci = mk1.length === 1 ? (months || []).findIndex(m => m.key === mk1[0]) : -1
  const pm = ci > 0 ? months[ci - 1] : null
  const costDelta = pm && pm.cost > 0 && !(isPartialMonth(mk1[0], today) || isPartialMonth(pm.key, today)) ? ((cost - pm.cost) / pm.cost) * 100 : null
  return costDelta != null && !noChg ? { pct: costDelta, prev: pm.key } : null
}

// The part-invoiced months among monthly chart rows (key = the field holding 'YYYY-MM').
export const partialMonthsOf = (rows, key = 'raw', today) => (rows || []).map(r => r?.[key]).filter(k => isPartialMonth(k, today))
