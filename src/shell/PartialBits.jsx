import { ReferenceArea } from 'recharts'
import { EST } from './estimates.js'

// Recharts: draw the current partial day with the estimated-days pattern (lighter + dashed outline + small label).
// Usage inside a chart: {partialRef(name)} where `name` is the partial day's x-axis category value (or null).
// Overlay = white at (1 - EST.fillOpacity) over the bar, so it reads as the same 0.4 opacity used by the line charts.
export const partialRef = (x, { yAxisId, label = 'partial' } = {}) => (x == null ? null : (
  <ReferenceArea key="partial-day" x1={x} x2={x} {...(yAxisId ? { yAxisId } : {})} fill="#fff" fillOpacity={1 - EST.fillOpacity} stroke="#b9c2bd" strokeDasharray={EST.dash} ifOverflow="visible"
    label={{ value: label, position: 'insideTop', fontSize: 10, fill: EST.grey }} />
))
