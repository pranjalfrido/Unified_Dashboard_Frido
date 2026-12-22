import { boldParts } from './supportInsights.js'
import { Seg as SharedSeg } from '../../shell/Seg.jsx'

// Small shared pieces of the Customer Support desktop layout (xu- classes, see supportV2Css.js).


export function Rich({ text }) {
  return <>{boldParts(text).map((p, i) => (p.b ? <b key={i}>{p.s}</b> : <span key={i}>{p.s}</span>))}</>
}

// In-card callout: "Rising  BIC ▲8.1% · Feedback ▲3.3%"
export function Callouts({ lines }) {
  if (!lines || !lines.length) return <div className="xu-co" aria-hidden="true" />
  return (
    <div className="xu-co" role="note">
      {lines.map((l, i) => <span key={i} className={`xu-cl ${l.tone}`}>{l.label && <em>{l.label}</em>}<Rich text={l.text} /></span>)}
    </div>
  )
}

// Legend in the page's own markup (recharts' legend reorders the stacked series): items = [{ name, color, kind: 'b' | 'l' }]
export function Leg({ items }) {
  return <div className="xu-leg">{items.map(i => <span key={i.name}><i className={i.kind || 'b'} style={{ '--c': i.color }} />{i.name}</span>)}</div>
}

export const Seg = ({ options, value, onChange, label }) => <SharedSeg value={value} options={options} onChange={onChange} label={label} className="xu-seg" />


// Sparkline of the last values (nulls skipped). Plain SVG, no chart library.
export function Spark({ values, color = '#1f5a3d' }) {
  const v = values.map(x => (x == null || !isFinite(x) ? null : x))
  const nums = v.filter(x => x != null)
  if (nums.length < 2) return null
  const lo = Math.min(...nums), hi = Math.max(...nums), span = hi - lo || 1
  const W = 280, H = 42, pad = 3
  const pts = v.map((x, i) => (x == null ? null : [pad + (i / (v.length - 1)) * (W - 2 * pad), H - pad - ((x - lo) / span) * (H - 2 * pad)])).filter(Boolean)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${pts.at(-1)[0].toFixed(1)} ${H} L${pts[0][0].toFixed(1)} ${H} Z`
  return (
    <svg className="xu-sp" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill={color} opacity="0.12" /><path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}


