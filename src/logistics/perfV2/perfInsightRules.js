import { ACTION_LOGISTICS } from '../../config/metricTargets.js'

// Logistics › Performance (new layout): every rule and threshold behind the "What stands out" bullets and the one-line callouts (Slowest / Fastest /
// Watch / Best …) lives in this file. perfInsights.js computes the lines from the loaded data with these rules, so they change with the date range,
// tab and filters, and a line is left out when there is nothing to say. No sentence is written by hand except the templates in perfInsights.js.
export const PERF_RULES = {
  minShare: 0.03,          // a courier / facility / slab under 3% of its table's volume is ignored in "worst / best" lines (too small to mean anything)
  minRows: 2,              // a callout that compares rows needs at least this many rows
  ptsWatch: 1.0,           // a rate that moved by at least 1.0 percentage point is called out
  rtoGapPts: 0.3,          // a courier is "RTO above average" when its RTO % is this many points above the blended RTO %
  eddGapPts: 3,            // EDD miss this many points above the blended EDD miss is a watch
  maxNames: 2,             // how many names a callout lists
  maxBullets: 4,
  // TAT bucket target bands (same bands as today's red cells). higher: the first bucket should be at least `watch`; lower: the bucket should stay under `watch` (percent of the row).
  tat: {
    proc:  { labels: ['0–1D', '2–3D', '4–5D', '5+D'],       bands: [['higher', 60], ['lower', 25], ['lower', 6], ['lower', 5]] },
    pick:  { labels: ['0–12H', '12–24H', '24–48H', '48H+'], bands: [['higher', 45], ['lower', 18], ['lower', 35], ['lower', 6]] },
    trans: { labels: ['0–1d', '2–3d', '4–5d', '5+d'],       bands: [['higher', 25], ['lower', 45], ['lower', 25], ['lower', 20]] },
    fulf:  { labels: ['0–1D', '2–3D', '4–5D', '5+D'],       bands: [['higher', 3], ['lower', 30], ['lower', 35], ['lower', 35]] },
  },
  ageing: {                // red only on outliers (share of RTO, by days)
    rto: { mid: 45, late: 10 }, del: { mid: 40, late: 10 },   // mid = the 5–7D column, late = 8D+
    slowShare: 50,         // "Slow to mark": a courier with at least this % at 5+ days
    minCount: 20,          // ignore couriers with fewer RTOs than this
  },
  weight: { slowMult: 1.1, rtoMult: 1.1, minShare: 0.02 },     // in-transit days / RTO % this many times the average = red
  reasons: { customerWatch: 0.6, topShareWatch: 0.3 },
  ndr: { rtoShareWatch: 15, minShare: 0.02 },
}

// Which side a RTO reason belongs to (LOGI_INTERACTIONS.md). Anything not listed is the courier's.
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
// "What to act on": one action per side / reason. A line is shown only when the data triggers it (the share of RTO is at least `min` %).
export const RTO_ACTIONS = [
  { match: 'otp-based cancellation', min: 20, text: '**{reason}** is {share}% of RTO: COD confirmation before dispatch would cut it most.' },
  { match: 'order already cancelled', min: 5, text: '**{share}%** were already-cancelled orders that still shipped: stop them at the warehouse.' },
  { match: 'customer unavailable', min: 8, text: '**{reason}** is {share}% of RTO: a delivery-slot message before the first attempt helps.' },
  { match: 'address issue', min: 4, text: '**{reason}** is {share}% of RTO: validate the address at checkout.' },
  // Added with the action cards (mins in ACTION_LOGISTICS.reasons).
  { match: 'rejected by customer', min: ACTION_LOGISTICS.reasons.rejected, text: '**{reason}** is {share}% of RTO: nudge the buyer to prepaid, or confirm intent on COD before dispatch.' },
  { match: 'customer unreachable', min: ACTION_LOGISTICS.reasons.unreachable, text: '**{reason}** is {share}% of RTO: confirm the phone number at checkout and call before dispatch.' },
  { match: 'mismatch', min: ACTION_LOGISTICS.reasons.mismatch, text: '**{reason}** is {share}% of RTO: order side, fix the stock sync so these are not sold.' },
  { match: 'delivery delayed', min: ACTION_LOGISTICS.reasons.delayed, text: '**{reason}** is {share}% of RTO: the courier gave up on a delay, raise it with the courier lane by lane.' },
  { match: 'out of delivery area', min: ACTION_LOGISTICS.reasons.outOfArea, text: '**{reason}** is {share}% of RTO: block these pincodes at checkout.' },
]
