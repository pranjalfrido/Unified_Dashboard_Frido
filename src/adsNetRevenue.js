// E2: Net revenue / Net ROAS for the Ads Products and Category tables on the cached path.
// Same formula as computeNetRevenueMeasures (api/_bq.js): net ex GST = gross ex GST x retained share,
// retained share = 1 - (RTO + Return + CIR + Cancelled, all inc GST) / gross inc GST (Exchange is not deducted).
// A cache built before this field existed has no grossInc: net is then null (the page shows a dash), never gross.
export const NET_PENDING_TIP = 'Net revenue arrives with the next cache refresh'

export const emptyParts = () => ({ rev: 0, grossInc: 0, deduct: 0, missing: false })

// add one salesDailyByCategory row to an accumulator
export function addParts(acc, x) {
  acc.rev += x.revenue || 0
  if (x.grossInc == null) { acc.missing = true; return acc }
  acc.grossInc += x.grossInc || 0
  acc.deduct += (x.cancelRev || 0) + (x.returnRev || 0) + (x.cirRev || 0)
  return acc
}

// whole rupees, or null when the cache has no net inputs
export function netRevenueOf(parts) {
  if (!parts || parts.missing) return null
  const retained = Math.max(0, 1 - parts.deduct / (parts.grossInc || 1))
  return Math.round(parts.rev * retained)
}

// Net ROAS = net revenue / spend; null when either side is missing or zero
export function netRoas(netRevenue, spend) {
  if (netRevenue == null || !(netRevenue > 0) || !(spend > 0)) return null
  return netRevenue / spend
}

// Total row: sum of the table rows' net revenue. Any table row without net (old cache) makes the total null.
// Extra rows (CRED, Flipkart/Myntra estimate) with no net figure are left out and named in `excluded`.
export function netTotal(rows, extras = []) {
  if (!rows.length || rows.some(r => r.netRevenue == null)) return { net: null, excluded: [], excludedSpend: 0 }
  const miss = extras.filter(r => r.netRevenue == null && ((r.revenue || 0) > 0 || (r.spend || 0) > 0))
  const net = rows.reduce((s, r) => s + r.netRevenue, 0) + extras.reduce((s, r) => s + (r.netRevenue || 0), 0)
  return { net, excluded: miss.map(r => r.label || r.subCategory || r.category), excludedSpend: miss.reduce((s, r) => s + (r.spend || 0), 0) }
}
