import { Wrap } from './ui.jsx'
import { useBoxSize } from '../../shell/useBoxSize.js'
import { rs } from './format.js'
import { burnUpGeometry } from './geometry.js'

const niceTicks = (max, n = 5) => {
  const unitV = max >= 1e7 ? 1e7 : max >= 1e5 ? 1e5 : 1e3, steps = [1, 2, 5, 10, 20, 50, 100, 200, 500]
  const raw = max / unitV / n, st = steps.find(s => s >= raw) || 1000
  const out = []; for (let v = 0; v <= max; v += st * unitV) out.push(v)
  return out
}

export default function BurnUpChart({ plan, compact }) {
  const [boxRef, box] = useBoxSize({ w: compact ? 340 : 640, h: 0 })
  if (!plan?.proj || plan.proj.target == null) return null
  const g = burnUpGeometry(plan)
  const W = Math.max(240, box.w), H = compact ? 230 : 300
  const showEnd = !compact && W >= 480
  const m = { l: compact ? 48 : 56, r: compact ? 14 : showEnd ? 165 : 20, t: 16, b: 32 }
  const AX = { fontSize: 11, fill: '#8a958f' }, LB = { fontSize: 12, fontWeight: 700, fill: '#1d2520' }
  const X = x => m.l + (x / g.dim) * (W - m.l - m.r), Y = y => H - m.b - (y / g.ymax) * (H - m.t - m.b)
  const P = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')
  const ticks = niceTicks(g.ymax, compact ? 4 : 5)
  const mname = plan.label.slice(0, 3)
  const xt = (compact ? [1, 8, 15, 22, g.dim] : [1, 5, 10, 15, 20, 25, g.dim]).filter((v, i, a) => a.indexOf(v) === i)
  const fmtAx = v => (v === 0 ? '₹0' : v >= 1e7 ? `₹${+(v / 1e7).toFixed(1)} Cr` : v >= 1e5 ? `₹${+(v / 1e5).toFixed(1)} L` : `₹${Math.round(v / 1e3)} K`)
  const gapPoly = g.pace ? `M${X(g.last.x)},${Y(g.last.y)} L${X(g.dim)},${Y(g.projected)} L${X(g.dim)},${Y(g.target)} Z` : null
  const behind = g.target > g.projected
  const late = g.last.x / g.dim > 2 / 3 // last third of the month: the label goes to the LEFT of the today dot so it never clips at the right edge
  const endGap = g.closed ? g.target - g.last.y : g.target - g.projected
  return (
    <Wrap compact={compact}>
      <div ref={boxRef} style={{ position: 'relative', width: '100%', height: H }}>
      <svg className="tp-svg" width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }} role="img" aria-label={`Burn-up chart: net revenue so far ${rs(g.last.y)} of ${rs(g.target)} target`}>
        {ticks.map(v => <g key={v}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="#f0f3f1" /><text className="tp-ax" style={AX} x={m.l - 6} y={Y(v) + 4} textAnchor="end">{fmtAx(v)}</text></g>)}
        {xt.map(d => <text key={d} className="tp-ax" style={AX} x={X(d)} y={H - 10} textAnchor={d === g.dim ? 'end' : d === 1 ? 'start' : 'middle'}>{d} {mname}</text>)}
        {g.closed && g.last.x > 0 && <path d={`M${X(0)},${Y(0)} ${g.actual.slice(1).map(p => `L${X(p.x)},${Y(p.y)}`).join(' ')} L${X(g.last.x)},${Y(0)} Z`} fill="#eef3f0" />}
        {!g.closed && <path d={`${P(g.actual)} L${X(g.last.x)},${Y(0)} Z`} fill="#eef3f0" />}
        {gapPoly && <path d={gapPoly} fill={behind ? '#fbe3de' : '#e0f0e6'} opacity=".85" />}
        <line x1={X(0)} y1={Y(0)} x2={X(g.dim)} y2={Y(g.target)} stroke="#1d2520" strokeWidth="1.6" strokeDasharray="1.5 3.5" strokeLinecap="round" />
        {g.need && <path d={P(g.need)} fill="none" stroke="#b7791f" strokeWidth="2" strokeDasharray="5 4" />}
        {g.pace && <path d={P(g.pace)} fill="none" stroke="#5e9a78" strokeWidth="2" strokeDasharray="5 4" />}
        <path d={P(g.actual)} fill="none" stroke="#1f5a3d" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        {!g.closed && <><line x1={X(g.last.x)} x2={X(g.last.x)} y1={m.t} y2={H - m.b} stroke="#cfd8d3" strokeDasharray="3 3" /><circle cx={X(g.last.x)} cy={Y(g.last.y)} r="4.5" fill="#1f5a3d" stroke="#fff" strokeWidth="1.5" />
          {late
            ? <text className="tp-lb" style={LB} x={X(g.last.x) - 10} y={Y(g.last.y) - 12} textAnchor="end" stroke="#fff" strokeWidth="3" paintOrder="stroke">Today {rs(g.last.y)}</text>
            : <text className="tp-lb" style={LB} x={X(g.last.x) + 10} y={Y(g.last.y) + 22}>Today {rs(g.last.y)}</text>}</>}
        <circle cx={X(g.dim)} cy={Y(g.target)} r="4.5" fill="#1d2520" />
        {g.pace ? <circle cx={X(g.dim)} cy={Y(g.projected)} r="4.5" fill="#5e9a78" /> : <circle cx={X(g.dim)} cy={Y(g.last.y)} r="4.5" fill="#1f5a3d" />}
        {showEnd && <g>
          <text className="tp-lb" style={LB} x={W - m.r + 12} y={Y(g.target) - 4}>Target {rs(g.target)}</text>
          {g.pace ? <><text className="tp-lb" x={W - m.r + 14} y={Y(g.target) + 14} style={{ ...LB, fill: behind ? '#c0392b' : '#2f7a55' }}>{behind ? 'Gap' : 'Ahead'} {rs(Math.abs(endGap))}</text>
            <text className="tp-lb" style={LB} x={W - m.r + 12} y={Y(g.target) + 32}>Today's pace {rs(g.projected)}</text></>
            : <text className="tp-lb" x={W - m.r + 12} y={Y(g.target) + 16} style={{ ...LB, fill: endGap > 0 ? '#c0392b' : '#2f7a55' }}>{endGap > 0 ? 'Missed by' : 'Beat by'} {rs(Math.abs(endGap))}</text>}
        </g>}
      </svg>
      </div>
    </Wrap>
  )
}
