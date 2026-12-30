// "Best window avg sale": the highest average units/day a product sold over any run of at least `minDays` consecutive days
// inside its look-back series (one number per day, oldest first, zero-filled). Leading zero days before the first sale are
// ignored (they cannot raise the best average and would count as "history" the product did not have). A product with fewer than
// `minDays` days of history in the series gets null, shown as a dash. Used by scripts/generate-inv-cache.mjs only.
export function bestWindowAvg(daily, minDays = 7) {
  let first = 0
  while (first < daily.length && !(daily[first] > 0)) first++
  const n = daily.length - first
  if (n < minDays) return null
  const P = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) P[i + 1] = P[i] + (daily[first + i] || 0)
  let best = 0
  for (let j = minDays; j <= n; j++) {
    for (let i = 0; i <= j - minDays; i++) {
      const avg = (P[j] - P[i]) / (j - i)
      if (avg > best) best = avg
    }
  }
  return best
}
