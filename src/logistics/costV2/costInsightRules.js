// Every rule and threshold behind the "What this says" / "What stands out" lines on Logistics › Cost analytics (new layout), in one place.
// The lines are computed from the loaded data by costInsights.js; nothing here is hand-written text that can go stale.
export const COST_RULES = {
  maxLines: 4,                // lines in a "What stands out" card
  calloutLines: 2,            // chips in an in-card callout (fixed two-line area)
  labels: { bad: 'Watch', good: 'Good', watch: 'Note' },   // chip label per line kind (red / green / grey)
  minShare: 0.03,            // a courier / slab / category under 3% of its table's spend is left out of "worst / best" lines
  courier: {
    overWeightWatch: 30,     // % of a courier's parcels billed in a heavier slab than declared: above this is red (as in today's table)
    overWeightGapPts: 5,     // also called out when this many points above the blended over-weight %
  },
  slab: { rateGapMult: 1.25 },        // a slab whose cost per kg is this many times the blended cost per kg is called out
  zone: { shareWatch: 0.4, gapMult: 1.3 },   // a zone with 40%+ of spend, or an average cost per parcel 1.3x the blended average
  legs: { reverseShareWatch: 0.12 },  // forward-leg vs reverse + RTO: reverse legs above 12% of spend are "wasted freight" worth a line
  drift: { watchPct: 5 },             // a courier whose cost per kg moved 5% or more between its first and latest month
  category: { rateGapMult: 1.3, minShare: 0.03 }, // a category whose forward cost per parcel is 1.3x the blended forward cost
  lfl: { gapPct: 10 },                // cheapest vs dearest courier on the same zone / slab / leg: 10%+ apart is called out
  freight: { topShareWatch: 0.6, top3LaneWatch: 0.6 },  // FTL/PTL: one transporter, or three lanes, above 60% of spend
  tpl: { rentalShareWatch: 0.5 },     // 3PL: fixed rental above half the bill
}
