// Inventory → POs (desktop): every rule threshold in one place. Shares are fractions (0.3 = 30%).
export const T = {
  overdueShare: 0.3,      // "What stands out" red box: overdue pieces ≥ 30% of pending
  vendorShare: 0.4,       // red box: one vendor holds ≥ 40% of pending pieces
  staleTagShare: 0.3,     // vendor tag "N% of all stale": the vendor holds ≥ 30% of all stale pieces
  likelyOpenFill: 0.98,   // "likely just open": 12-month fill ≥ 98% …
  likelyOpenStale: 0.8,   // … and more than 80% of the vendor's pending pieces are stale
  closeAfterGrn: 0.1,     // Arriving next: a PO can close after this GRN when what is left is ≤ 10% of ordered
  barLabelPcs: 2e5,       // Expected arrivals: value labels on bars of 2 L pieces or more
  sourceShiftPts: 5,      // amber box: a source's share of booked POs moved ≥ 5 points, last FY vs this FY
  fillGood: 0.8,          // Fill 12m colour: green ≥ 80%, amber 30–79%, red < 30%
  fillBad: 0.3,
}
