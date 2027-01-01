// Helpers for AnswerChart.jsx (kept apart so the component file only exports a component).
export function fmtValue(v, unit) {
  if (!Number.isFinite(v)) return ''
  if (unit === '₹') {
    const a = Math.abs(v), s = v < 0 ? '−' : ''
    if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`
    if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} L`
    if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(1)} K`
    return `${s}₹${Math.round(a)}`
  }
  if (unit === '%') return `${v.toFixed(1)}%`
  if (unit === 'x') return `${v.toFixed(2)}x`
  return Math.round(v).toLocaleString('en-IN')
}
export function validChart(c) {
  return !!(c && c.type === 'line' && Array.isArray(c.x) && c.x.length >= 2 && Array.isArray(c.series) && c.series.length
    && c.series.every(s => Array.isArray(s.values) && s.values.length === c.x.length && s.values.every(Number.isFinite)))
}
