// Direct-expense bands for the Product Cost Analysis COGS (approved by Suraj, 2026-12-02; docs/PRODUCT_COST_PROMPT.md §5).
// The band is picked on product cost + packaging cost per unit (₹). A value exactly on an edge goes to the
// lower band (₹500 → first band, ₹5,000 → the 2,000–5,000 band). Shared by api/product-cost.js and the page.
export const COGS_BANDS = [
  { upTo: 500, pct: 0.08, label: '≤ ₹500' },
  { upTo: 1000, pct: 0.08, label: '₹500 – 1K' },
  { upTo: 2000, pct: 0.08, label: '₹1K – 2K' },
  { upTo: 5000, pct: 0.07, label: '₹2K – 5K' },
  { upTo: 10000, pct: 0.06, label: '₹5K – 10K' },
  { upTo: 25000, pct: 0.03, label: '₹10K – 25K' },
  { upTo: Infinity, pct: 0.015, label: '> ₹25K' },
]

// The band for a per-unit base (product + packaging). Returns null for a missing / non-positive base.
export function bandFor(base) {
  if (!(base > 0)) return null
  return COGS_BANDS.find(b => base <= b.upTo)
}
