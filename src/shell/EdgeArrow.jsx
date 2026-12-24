// Small triangle drawn just outside a dot that was pinned to the edge of a chart axis (see axisRule.js place()): points the way the
// real value lies. edge = 'lo' (below the axis) | 'hi' (above it).
export default function EdgeArrow({ cx, cy, edge, r = 6, fill = '#c0392b', size = 4.5 }) {
  if (!edge) return null
  const d = edge === 'lo' ? 1 : -1
  const y0 = cy + d * (r + 1.5), y1 = y0 + d * (size + 1.5)
  return <path d={`M${cx - size},${y0} L${cx + size},${y0} L${cx},${y1} Z`} fill={fill} pointerEvents="none" aria-hidden="true" />
}
