// Tiny trend line with an end dot (desktop Overview tiles and tables). values may contain nulls.
export default function Spark({ values, color, width = 54, height = 18 }) {
  const v = values.filter(x => x != null)
  if (v.length < 2) return <span style={{ width }} />
  const lo = Math.min(...v), hi = Math.max(...v), W = width, H = height, pad = 2
  const pts = values.map((x, i) => x == null ? null : [1 + i * (W - 2) / (values.length - 1), H - pad - ((x - lo) / ((hi - lo) || 1)) * (H - 2 * pad)]).filter(Boolean)
  const last = pts[pts.length - 1]
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ flex: 'none' }}>
      <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.2" fill={color} />
    </svg>
  )
}
