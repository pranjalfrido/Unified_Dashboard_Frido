// Insight thresholds for Sales > D2C > Hourly (HOURLY_PAGE_PROMPT.md). One place to tune them.
export const HOURLY_THRESHOLDS = {
  // WATCH: a finished hour is flagged only when it is at least this far below the same hour yesterday…
  dropPct: 10,
  // …and at least this many rupees below it.
  dropAbs: 50000,
  // TRAFFIC / sources: an AOV this many % away from the comparison reads as "different" (and red in the sources table).
  aovGapPct: 20,
  // Payment / KPI wording: changes smaller than this (percentage points) read as "in line".
  flatPts: 0.5,
  // Sources shown before "All N".
  topSources: 5,
  // Products shown before "Show all".
  topProducts: 10,
}
