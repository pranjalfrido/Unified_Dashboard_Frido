import { Wrap } from './ui.jsx'
import { useBoxSize } from '../../shell/useBoxSize.js'
import { rs, crPlain } from './format.js'
import { bridgeAxis } from './geometry.js'

export default function BridgeChart({ plan, compact }) {
  const [boxRef, box] = useBoxSize({ w: compact ? 340 : 640, h: 0 })
  const b = plan?.bridge
  if (!b) return null
  const W = Math.max(240, box.w), H = compact ? 240 : 280
  const m = { l: 48, r: 10, t: 26, b: 52 }
  const AX = { fontSize: 11, fill: '#8a958f' }, CAT = { fontSize: 11, fill: '#4b5650' }
  const { lo, hi } = bridgeAxis(b.steps, plan.proj.target)
  const n = b.steps.length, slot = (W - m.l - m.r) / n, bw = Math.min(compact ? 30 : 56, slot * 0.62)
  const Y = v => H - m.b - ((v - lo) / (hi - lo)) * (H - m.t - m.b)
  const ticks = Array.from({ length: 4 }, (_, i) => lo + (hi - lo) * i / 3)
  const nice = v => (lo >= 1e7 ? `₹${(v / 1e7).toFixed(0)}` : rs(v))
  const labelOf = s => s.kind === 'start' ? "At today's pace" : s.kind === 'open' ? 'Still open' : s.kind === 'end' ? 'Target' : s.kind === 'other' ? "Other teams' levers" : s.label
  const narrow = compact || slot < 90
  const short = t => (narrow ? t.replace('Push spare-stock, high-margin products', 'Push spare stock').replace('Unblock stock on top sellers', 'Unblock top sellers').replace('Cut returns & cancels', 'Cut returns').replace("Other teams' levers", 'Other teams') : t.replace('Push spare-stock, high-margin products', 'Push spare stock').replace('Unblock stock on top sellers', 'Unblock top sellers').replace('Cut returns & cancels', 'Cut returns & cancels'))
  const wrap = t => { const w = t.split(' '), lines = ['']; for (const x of w) { const l = lines[lines.length - 1]; if ((l + ' ' + x).trim().length > Math.max(6, Math.floor((slot - 6) / 6.2)) && l) lines.push(x); else lines[lines.length - 1] = (l + ' ' + x).trim() } return lines.slice(0, 3) }
  return (
    <Wrap compact={compact}>
      <div ref={boxRef} style={{ position: 'relative', width: '100%', height: H }}>
      <svg className="tp-svg" width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }} role="img" aria-label={`Bridge from today's pace ${rs(plan.proj.projected)} to the target ${rs(plan.proj.target)}`}>
        <text className="tp-ax" style={AX} x={m.l} y={11}>Axis starts at {lo >= 1e7 ? `₹${+(lo / 1e7).toFixed(2)} Cr` : rs(lo)}</text>
        {ticks.map(v => <g key={v}><line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="#f0f3f1" /><text className="tp-ax" style={AX} x={m.l - 6} y={Y(v) + 4} textAnchor="end">{nice(v)}</text></g>)}
        <defs><pattern id="tp-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fbe9e7" /><line x1="0" y1="0" x2="0" y2="6" stroke="#c0392b" strokeWidth="2" /></pattern></defs>
        {b.steps.map((s, i) => {
          const cx = m.l + slot * i + slot / 2, x = cx - bw / 2
          let y1, y2, fill, stroke, txt, tc = '#1d2520'
          if (s.kind === 'start') { y1 = Y(s.value); y2 = Y(lo); fill = '#5e9a78'; txt = rs(s.value) }
          else if (s.kind === 'end') { y1 = Y(s.value); y2 = Y(lo); fill = '#1d2520'; txt = rs(s.value) }
          else if (s.kind === 'open') { y1 = Y(s.from + s.value); y2 = Y(s.from); fill = 'url(#tp-hatch)'; stroke = '#c0392b'; txt = crPlain(s.value); tc = '#c0392b' }
          else { y1 = Y(s.from + s.value); y2 = Y(s.from); fill = s.kind === 'other' ? '#b9c2bd' : '#1f5a3d'; txt = `+${crPlain(s.value)}`; tc = s.kind === 'other' ? '#4b5650' : '#1f5a3d' }
          const h = Math.max(2, y2 - y1)
          if (txt.length * 7.2 > slot) txt = txt.replace('₹', '').replace(' Cr', '')
          const prev = i > 0 ? b.steps[i - 1] : null
          const topPrev = prev ? (prev.kind === 'start' ? prev.value : prev.from + prev.value) : null
          return (
            <g key={s.id}>
              {topPrev != null && s.kind !== 'end' && <line x1={cx - slot + bw / 2} x2={x} y1={Y(topPrev)} y2={Y(topPrev)} stroke="#c9d2cd" strokeDasharray="2 3" />}
              <rect x={x} y={y1} width={bw} height={h} rx="3" fill={fill} stroke={stroke} strokeDasharray={stroke ? '3 2' : undefined} />
              <text className="tp-bv" x={cx} y={y1 - 6} textAnchor="middle" style={{ fontSize: 12, fontWeight: 700, fill: tc }}>{txt}</text>
              {wrap(short(labelOf(s))).map((t, j) => <text key={j} className="tp-ax2" style={CAT} x={cx} y={H - m.b + 16 + j * 13} textAnchor="middle">{t}</text>)}
            </g>
          )
        })}
      </svg>
      </div>
      <div className="tp-callout">
        Levers only use sellable stock: spare covers and raw materials are never pushed.<br />
        The levers cover <b>{rs(b.covered)}</b> of {rs(b.gap)}.{' '}
        {b.open > 0 ? <><b className="tp-neg">{rs(b.open)} is still open:</b> needs a promotion or an extra channel push.</> : <b className="tp-pos">The levers close the gap.</b>}
      </div>
    </Wrap>
  )
}
