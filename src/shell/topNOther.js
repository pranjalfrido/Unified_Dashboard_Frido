// Top N rows by a measure, the rest folded into one "Other" row (for bar charts that would otherwise carry 20+ thin bars).
//   topNWithOther(rows, 10, { by: r => r.trips, merge: rest => ({ vehicle: 'Other', ... }), keep: r => r.vehicle === 'X' })
// - rows are ranked by `by` (descending); `keep` rows (e.g. the "unmapped" group) never fall into Other when they rank in the top N.
// - When rows.length <= n nothing is merged. `merge(rest)` builds the Other row from the folded rows; it is skipped when it returns null.
// - Returns { top, other, rest } where `top` is the ranked top-N rows, `other` the merged row (or null) and `rest` the folded rows.
export function topNWithOther(rows, n, { by, merge }) {
  const ranked = [...(rows || [])].sort((a, b) => (by(b) || 0) - (by(a) || 0))
  if (ranked.length <= n) return { top: ranked, other: null, rest: [] }
  const top = ranked.slice(0, n), rest = ranked.slice(n)
  const other = merge ? merge(rest) : null
  return { top, other: other || null, rest }
}

// Same, flattened for a chart: top N then Other, optionally re-sorted by `sortBy` (Other stays last).
export function chartRowsTopN(rows, n, { by, merge, sortBy }) {
  const { top, other } = topNWithOther(rows, n, { by, merge })
  const t = sortBy ? [...top].sort((a, b) => (sortBy(b) || 0) - (sortBy(a) || 0)) : top
  return other ? [...t, other] : t
}
