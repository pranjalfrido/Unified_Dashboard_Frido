import { createElement as h } from 'react'
import { ReferenceArea } from 'recharts'
import { isPartialMonth } from './costPartial.js'

// Part-invoiced months (see costPartial.js) are drawn hatched in every Cost chart: a diagonal-stripe overlay with a dashed outline.
// Recharts charts: put {partialMonthAreas(rows, { xKey: 'month', rawKey: 'raw', yAxisId })} inside the chart (null when no month is partial).
// Hand-drawn SVG charts: put {hatchDefs()} inside the <svg> and fill the month's column with url(#costHatch).
export const hatchDefs = () => h('defs', { key: 'costHatchDefs' },
  h('pattern', { id: 'costHatch', patternUnits: 'userSpaceOnUse', width: 7, height: 7, patternTransform: 'rotate(45)' },
    h('rect', { width: 7, height: 7, fill: '#fff', fillOpacity: 0.55 }),
    h('line', { x1: 0, y1: 0, x2: 0, y2: 7, stroke: '#6b7c86', strokeOpacity: 0.6, strokeWidth: 2 })))

export function partialMonthAreas(rows, { xKey = 'month', rawKey = 'raw', yAxisId } = {}) {
  const part = (rows || []).filter(r => isPartialMonth(r?.[rawKey]))
  if (!part.length) return null
  return [
    hatchDefs(),
    ...part.map(r => h(ReferenceArea, {
      key: `pm-${r[rawKey]}`, x1: r[xKey], x2: r[xKey], ...(yAxisId ? { yAxisId } : {}), zIndex: 350, fill: 'url(#costHatch)', fillOpacity: 1,
      stroke: '#9aa39e', strokeDasharray: '3 3', ifOverflow: 'visible', label: { value: 'part-invoiced', position: 'insideTop', fontSize: 10, fill: '#76807b' },
    })),
  ]
}
