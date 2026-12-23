// ONE axis rule for hand-drawn charts: a sensible range that a few outliers cannot stretch, "nice" tick steps, never more than
// maxTicks labels. Values outside the range are pinned to the axis edge (place() says which edge) so the chart can draw an arrow
// marker and keep the real value in its tooltip. The data itself is never changed: only where a point is drawn.
//
//   const ax = axisFor(values, { include: [bar], maxTicks: 7, hardMin: -100 })
//   ax.min, ax.max, ax.ticks            axis range and tick values (ticks.length <= maxTicks)
//   ax.place(v) -> { v, edge }          v = value to draw (clamped), edge = 'lo' | 'hi' | null (real value is outside the axis)

const quant = (sorted, q) => {
  if (!sorted.length) return 0
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

// Tukey fences (1.5 x IQR): the range of the values that are not outliers, never wider than the data itself.
export function robustRange(values, { fence = 1.5 } = {}) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!v.length) return { lo: 0, hi: 1 }
  const q1 = quant(v, 0.25), q3 = quant(v, 0.75), iqr = q3 - q1
  const lo = Math.max(v[0], q1 - fence * iqr), hi = Math.min(v[v.length - 1], q3 + fence * iqr)
  // the fences cut off only points beyond them: pull the range back out to the most extreme point that is still inside
  const inside = v.filter(x => x >= lo && x <= hi)
  return { lo: inside.length ? inside[0] : lo, hi: inside.length ? inside[inside.length - 1] : hi }
}

// Smallest step from 1/2/2.5/5 x 10^k that gives <= maxTicks ticks over [min, max]; range widened to whole steps.
export function niceTicks(min, max, maxTicks = 7) {
  if (!(max > min)) { min -= 1; max += 1 }
  const raw = (max - min) / Math.max(1, maxTicks - 1)
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const steps = []
  for (let k = 0; k < 4; k++) for (const m of [1, 2, 2.5, 5]) steps.push(m * mag * Math.pow(10, k))
  let step = steps[steps.length - 1]
  for (const s of steps) if (Math.floor(max / s + 1e-9) - Math.ceil(min / s - 1e-9) + 1 <= maxTicks && s >= raw * 0.999) { step = s; break }
  const lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step
  const ticks = []
  for (let t = lo; t <= hi + step * 1e-6; t += step) ticks.push(Math.round(t / step) * step)
  return { min: lo, max: hi, step, ticks }
}

export function axisFor(values, { include = [], maxTicks = 7, pad = 0.06, hardMin = -Infinity, hardMax = Infinity, minSpan = 0 } = {}) {
  const r = robustRange(values)
  let lo = Math.min(r.lo, ...include), hi = Math.max(r.hi, ...include)
  if (hi - lo < minSpan) { const mid = (hi + lo) / 2; lo = mid - minSpan / 2; hi = mid + minSpan / 2 }
  const p = (hi - lo) * pad
  lo = Math.max(hardMin, lo - p); hi = Math.min(hardMax, hi + p)
  const n = niceTicks(lo, hi, maxTicks)
  const min = Math.max(hardMin, n.min), max = Math.min(hardMax, n.max)
  const ticks = n.ticks.filter(t => t >= min - 1e-9 && t <= max + 1e-9)
  return { min, max, step: n.step, ticks, place: v => (v < min ? { v: min, edge: 'lo' } : v > max ? { v: max, edge: 'hi' } : { v, edge: null }) }
}
