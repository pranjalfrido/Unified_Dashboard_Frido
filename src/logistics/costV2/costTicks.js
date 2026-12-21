// Round axis steps (1, 2, 2.5, 5 × 10ⁿ) from 0 up to the first step at or above the largest value.
export function niceTicks(hi, n = 4) {
  const raw = hi / n, mag = 10 ** Math.floor(Math.log10(raw)), step = ([1, 2, 2.5, 5, 10].find(x => x * mag >= raw) || 10) * mag
  const out = []
  for (let v = 0; v <= hi + step * 0.999; v += step) { out.push(+v.toFixed(10)); if (v >= hi) break }
  return out
}
