// Sales › International desktop: every rule that decides whether an insight, tile or attention row shows.
export const T = {
  topStoreShare: 70,        // % of international sales: "<store> is N% of international sales" bullet
  collapsePct: 10,          // this period under N% of the same months last year (per month): "has almost stopped"
  collapseMinLy: 50000,     // …and last year was at least ₹ this a month (no alarm on a tiny base)
  ageAmber: 7,              // unfulfilled order older than N days: amber chip, and the hero bullet
  ageRed: 14,               // older than N days: red chip
  sourceShare: 80,          // one traffic source ≥ N% of sales: one-line insight
  tinyBase: 5,              // a growth figure on fewer than N orders gets a note
  stuckUnder: 100000,       // store under ₹ this a month…
  stuckMonths: 3,           // …for at least N months in a row (to the selected month), after being above it
  liveGapMonths: 3,         // a store's first month with sales after N+ empty months is marked "<store> live"…
  liveMinEx: 100000,        // …when that month sold at least ₹ this (one-off orders don't count as a launch)
  familyShare: 50,          // a product family with ≥ N% of sales gets the size strip
}
