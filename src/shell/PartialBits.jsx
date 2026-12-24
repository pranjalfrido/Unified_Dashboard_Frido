import { ReferenceArea } from 'recharts'
import { EST } from './estimates.js'

// Recharts: draw the current partial day with the estimated-days pattern (lighter + dashed outline + small label).
// Usage inside a chart: {partialRef(name, { yAxisId })} where `name` is the partial day's x-axis category value (or null).
// Overlay = white at (1 - EST.fillOpacity) over the bar (zIndex above the bars at 300), the same 0.4 opacity as the line charts.
export const partialRef = (x, { yAxisId, label = 'partial' } = {}) => (x == null ? null : (
  <ReferenceArea key="partial-day" x1={x} x2={x} {...(yAxisId ? { yAxisId } : {})} zIndex={350} fill="#fff" fillOpacity={1 - EST.fillOpacity} stroke="#b9c2bd" strokeDasharray={EST.dash} ifOverflow="visible"
    label={{ value: label, position: 'insideTop', fontSize: 10, fill: EST.grey }} />
))
