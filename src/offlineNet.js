// Shared Offline net definition for the front end (mirror of api/_bq.js offlineNetFromTotals).
//   net = Σ Sales ex-GST − |Σ Credit Note ex-GST|; credit notes are booked on the credit-note date
//   (they carry no link to the original invoice). cnRev (inc-GST) feeds Return % and is never
//   deducted from net a second time.
// rows: totalsBySub / prevBySub rows { subChannel, revSales, excRevSales, cnRev, cnExcRev, orders, units }.
// filter: optional predicate on a row (e.g. sub-channel filter).
const n = v => (Number.isFinite(+v) ? +v : 0)

export function offlineNet(rows, filter) {
  const list = (rows || []).filter(r => (filter ? filter(r) : true))
  const sum = k => list.reduce((s, r) => s + n(r?.[k]), 0)
  const revSales = sum('revSales')
  const excRevSales = sum('excRevSales')
  const cnRev = Math.abs(sum('cnRev'))
  const cnExcRev = Math.abs(sum('cnExcRev'))
  return { revSales, excRevSales, cnRev, cnExcRev, netRev: excRevSales - cnExcRev, orders: sum('orders'), units: sum('units') }
}

// Net from already-summed parts (for places that hold totals, not rows).
export function offlineNetFromParts(excRevSales, cnExcRev) {
  return n(excRevSales) - Math.abs(n(cnExcRev))
}
