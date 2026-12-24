// One rule for every ▲/▼ on the desktop Overview: a change smaller than 0.05 (percent, or points for a rate)
// is "no change": grey "0.0", no arrow, no colour.
export const ZERO_BAND = 0.05

// value: percent change (or points). lowerIsBetter flips which direction is green.
export function deltaView(value, { lowerIsBetter = false, unit = '%' } = {}) {
  if (value == null || !isFinite(value)) return null
  const n = Math.abs(value)
  const text = `${n.toFixed(1)}${unit === 'pts' ? ' pt' : '%'}`
  if (n < ZERO_BAND) return { zero: true, up: false, good: null, arrow: '', text: `0.0${unit === 'pts' ? ' pt' : '%'}` }
  const up = value > 0
  return { zero: false, up, good: lowerIsBetter ? !up : up, arrow: up ? '▲' : '▼', text }
}
