// Every rule and threshold behind the "What this says" / "What stands out" lines on Logistics › Performance (new layout), in one place.
// The lines are computed from the loaded data by perfInsights.js; nothing here is hand-written text that can go stale.
export const PERF_RULES = {
  minShare: 0.03,            // a courier / facility / slab under 3% of shipments is left out of "worst / best" lines (too small to read anything from)
  ptsWatch: 1.0,             // a rate that moved by at least 1.0 percentage point is called out
  rtoGapPts: 0.5,            // a courier whose RTO % is this many points above the blended RTO % is flagged
  eddWatch: 0.15,            // EDD breach above 15% of delivered is a "watch"
  tat: {                     // bucket tables: a row is "needs attention" when 2+ of its buckets breach (same thresholds as today's red cells)
    redShare: { processing: [0.05], pickup: [0.10], intransit: [0.15], fulfilment: [0.25] }, // share of the slowest bucket(s) above which a cell is red
    breachesForAttention: 2,
  },
  weight: { rtoWatchMult: 1.3, minShare: 0.02 },   // slab RTO % this many times the blended RTO % is flagged
  rto: { ageing5plusWatch: 0.4, customerSideWatch: 0.6 },
  ndr: { rtoWatch: 0.15, rtoGapPts: 2 },           // NDR RTO % above 15% is red (as today); 2 pts above the total is called out
  maxLines: 4,
}
// Why shipments go RTO: which side caused it (LOGI_INTERACTIONS.md "RTO reasons").
export const RTO_REASON_GROUPS = {
  customer: ['otp-based cancellation', 'customer unavailable', 'customer unreachable', 'rejected by customer', 'address issue', 'payment issue'],
  order: ['order already cancelled', 'product mismatch or unavailable', 'mismatch'],
}
export const rtoGroupOf = reason => {
  const r = String(reason || '').toLowerCase()
  if (RTO_REASON_GROUPS.customer.some(x => r.includes(x))) return 'customer'
  if (RTO_REASON_GROUPS.order.some(x => r.includes(x))) return 'order'
  return 'courier'
}
