// Every rule and threshold behind the "What this says" / "What stands out" lines on Logistics › Cost analytics (new layout), in one place.
// The lines are computed from the loaded data by costInsights.js; nothing here is hand-written text that can go stale.
export const COST_RULES = {
  maxLines: 4,                // lines in a "What stands out" card
  calloutLines: 3,            // bullets in an in-card "What this says" box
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
  // In-card "What this says" boxes on B2C and 3PL sections.
  trend: { watchPct: 5 },             // B2C monthly trend: cost per shipment moved this much between the first and last month shown
  slabDetail: { topN: 3 },            // the biggest N weight slabs are summed into one "x% of spend" line
  tplPartner: { gapMult: 1.25, shareWatch: 0.5 },  // 3PL: a partner 1.25x the blended cost per unit is dear; one partner above half the spend
  tplSite: { gapMult: 1.5 },          // a site 1.5x the blended cost per unit
  tplRate: { spreadMult: 1.5 },       // dearest vs cheapest partner per unit: 1.5x apart is called out
  tplVolume: { gapPts: 5 },           // a partner whose share of spend is 5+ pts above its share of units
  tplTrend: { watchPct: 5 },          // month on month: spend or cost per unit moving this much
  tplWh: { watchPct: 10 },            // a site whose cost per unit moved this much between its first and last billed month
  // Overview partner tables and the FTL/PTL tab's own sections.
  ovB2c: { heavyMult: 3 },            // a courier whose cost per shipment is 3x the blended figure (heavy / B2B-style parcels)
  ovFtl: { gapPct: 25, minTrips: 20 },// a transporter 25%+ dearer per trip than the largest one, with at least 20 trips
  ftlTrend: { watchPct: 5 },          // month on month: spend or cost per trip moving this much
  ftlVehicle: { gapMult: 1.5, minTrips: 10 }, // a vehicle type 1.5x the blended cost per trip (10+ trips)
  ftlLane: { top: 3, spreadMult: 2, minTrips: 8 }, // top-3 lane + vehicle share; cheapest vs dearest trip 2x apart
  ftlType: { gapMult: 1.25 },         // PTL trips 1.25x (or more) the cost of an FTL trip are called out
  ftlSpread: { minTrips: 5, lo: 0.1, hi: 0.9, wideMult: 1.5 }, // rate consistency: selected period, lanes with 5+ trips, P10 to P90 per trip; a lane whose P90 is 1.5x its P10 is wide
  ftlRate: { minTrips: 5, gapPct: 25 },  // same vehicle type only: carriers with 5+ trips on it; 25%+ apart is called out
  // Data-quality guards, every tab.
  data: { minFirstShipments: 100, minSiteUnits: 1000, maxPct: 300 }, // drift starts at the first month with 100+ shipments; a 3PL site needs 1,000+ units in the month for a per-unit rate; no line quotes a % change above 300% (shown as a data check)
  ftlInvoice: { topN: 1 },            // the biggest bill in the list is named
}
