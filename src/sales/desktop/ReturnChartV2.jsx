import { useEffect, useRef, useState } from 'react'

// Return analysis headline chart (desktop only): daily stacked bars (cancel, RTO, CIR) with the total on top, a total return % line
// (solid = settled, dotted = still coming in), the previous period's total return % as a light dashed line, the limit line.
// The tooltip is absolute inside the chart box: hovering never changes the card's height.
// chart theme: stacked bars use the green ramp in order (the first shade is left for the line), the Total return % line is #1f5a3d
const CANCEL = '#2f7a55', RTO = '#5e9a78', CIR = '#8fb8a0', LINE = '#1f5a3d', LIMIT = '#b5483b', GREY = '#9aa59f'
const niceTop = v => { const s = [10, 15, 20, 25, 30, 40, 50, 60, 80, 100]; return s.find(x => x >= v) || Math.ceil(v / 10) * 10 }
const dayLbl = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const axLbl = (d, g) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', g === 'monthly' ? { month: 'short', year: '2-digit', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' })
const p1 = v => `${v.toFixed(1)}`

// prevSeries: previous period's total return % per point (aligned with rows, null where missing); when absent the flat prevPct line is drawn.
export default function ReturnChartV2({ rows, groupBy, limit, prevPct = null, prevSeries = null, prevLabel = 'previous period', height = 240, fmtMoney }) {
  const ref = useRef(null)
  const [w, setW] = useState(900)
  const [hi, setHi] = useState(null)
  useEffect(() => { const el = ref.current; if (!el) return undefined; const ro = new ResizeObserver(([e]) => setW(Math.max(360, e.contentRect.width))); ro.observe(el); return () => ro.disconnect() }, [])
  const H = height, L = 42, R = 14, T = 22, B = 26
  const n = rows.length, iw = w - L - R, ih = H - T - B
  const top = niceTop(Math.max(limit || 0, ...rows.map(r => r.total), prevSeries ? Math.max(0, ...prevSeries.filter(v => v != null)) : prevPct || 0) * 1.0 + 0.0001)
  const slot = iw / Math.max(n, 1)
  const bw = Math.min(34, Math.max(4, slot - 12 > 4 ? slot - 12 : slot * 0.7))
  const cx = i => L + slot * (i + 0.5)
  const y = v => T + ih - (v / top) * ih
  const firstUnsettled = rows.findIndex(r => !r.settled)
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 58))))
  const showVals = slot >= 26
  const pts = rows.map((r, i) => [cx(i), y(r.total)])
  const upto = firstUnsettled < 0 ? n : firstUnsettled
  const solid = pts.slice(0, Math.max(upto, 0))
  const dotted = firstUnsettled < 0 ? [] : pts.slice(Math.max(firstUnsettled - 1, 0))
  const onMove = e => { const r = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - L) / slot)))) }
  const hr = hi != null ? rows[hi] : null
  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', height: H }}>
      <svg width={w} height={H} onMouseMove={onMove} onMouseLeave={() => setHi(null)} role="img" aria-label="Total return % trend, cancel, RTO and CIR stacked" style={{ display: 'block' }}>
        {[0, 1, 2, 3, 4].map(t => { const v = top * t / 4; return <g key={t}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="#eef1ef" /><text x={L - 6} y={y(v) + 4} fontSize="10.5" fill="#76807b" textAnchor="end">{Math.round(v * 10) / 10}%</text></g> })}
        {rows.map((r, i) => {
          const a = r.cancel, b = r.rto, c = r.cir, o = r.settled ? 1 : 0.45
          return (
            <g key={r.date} opacity={o}>
              <rect x={cx(i) - bw / 2} y={y(a)} width={bw} height={Math.max(0, y(0) - y(a))} fill={CANCEL} />
              <rect x={cx(i) - bw / 2} y={y(a + b)} width={bw} height={Math.max(0, y(a) - y(a + b))} fill={RTO} />
              <rect x={cx(i) - bw / 2} y={y(a + b + c)} width={bw} height={Math.max(0, y(a + b) - y(a + b + c))} fill={CIR} />
              {showVals && <text x={cx(i)} y={y(a + b + c) - 8} fontSize="10.5" fontWeight="600" fill={LINE} textAnchor="middle">{p1(r.total)}</text>}
            </g>
          )
        })}
        {rows.map((r, i) => (i % every === 0 ? <text key={`x${r.date}`} x={cx(i)} y={H - 8} fontSize="10.5" fill="#76807b" textAnchor="middle">{axLbl(r.date, groupBy)}</text> : null))}
        {!prevSeries && prevPct != null && <line x1={L} x2={w - R} y1={y(prevPct)} y2={y(prevPct)} stroke={GREY} strokeWidth="1.5" strokeDasharray="4 4" />}
        {prevSeries && prevSeries.filter(v => v != null).length > 1 && <polyline points={prevSeries.map((v, i) => (v == null ? null : `${cx(i)},${y(v)}`)).filter(Boolean).join(' ')} fill="none" stroke={GREY} strokeWidth="1.5" strokeDasharray="4 4" />}
        {solid.length > 1 && <polyline points={solid.map(p => p.join(',')).join(' ')} fill="none" stroke={LINE} strokeWidth="2" />}
        {dotted.length > 1 && <polyline points={dotted.map(p => p.join(',')).join(' ')} fill="none" stroke={LINE} strokeWidth="2" strokeDasharray="2 3" opacity=".7" />}
        {pts.map((p, i) => <circle key={`d${i}`} cx={p[0]} cy={p[1]} r="3.2" fill="#fff" stroke={LINE} strokeWidth="1.6" opacity={rows[i].settled ? 1 : 0.7} />)}
        {firstUnsettled > 0 && (
          <g>
            <line x1={L + slot * firstUnsettled} x2={L + slot * firstUnsettled} y1={T} y2={y(0)} stroke={GREY} strokeDasharray="3 3" />
            <text x={L + slot * firstUnsettled + 6} y={T + 10} fontSize="10.5" fill="#76807b">settled · still coming in</text>
          </g>
        )}
        {limit != null && <g><line x1={L} x2={w - R} y1={y(limit)} y2={y(limit)} stroke={LIMIT} strokeDasharray="5 4" /><text x={w - R} y={y(limit) - 4} fontSize="10.5" fill={LIMIT} textAnchor="end">limit {limit}%</text></g>}
        {hi != null && <rect x={L + slot * hi} y={T} width={slot} height={ih} fill="#1f5a3d" opacity=".05" />}
      </svg>
      {hr && (
        <div className="st-tip" style={{ position: 'absolute', pointerEvents: 'none', left: Math.min(Math.max(cx(hi) + 16, L), w - 200), top: 8, minWidth: 170, whiteSpace: 'nowrap', background: '#17211c', color: '#fff', borderRadius: 10, padding: '9px 12px', fontSize: 11, boxShadow: '0 8px 20px rgba(0,0,0,.2)', zIndex: 5 }}>
          <span style={{ color: '#b9c2bd', display: 'block' }}>{groupBy === 'daily' ? dayLbl(hr.date) : groupBy === 'weekly' ? `Week of ${axLbl(hr.date, 'daily')}` : axLbl(hr.date, 'monthly')}{hr.settled ? '' : ' · still coming in'}</span>
          <b style={{ display: 'block', fontSize: 14, margin: '2px 0 4px' }}>{p1(hr.total)}% total return</b>
          {[['Cancel', hr.cancel, CANCEL], ['RTO', hr.rto, RTO], ['CIR', hr.cir, CIR]].map(([l, v, c]) => <span key={l} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><i style={{ width: 8, height: 8, borderRadius: 2, background: c, display: 'inline-block' }} />{l}<b style={{ marginLeft: 'auto', paddingLeft: 14 }}>{p1(v)}%</b></span>)}
          <span style={{ color: '#b9c2bd', display: 'block', marginTop: 3 }}>Gross {fmtMoney(hr.revenue)}</span>
          {prevSeries ? (prevSeries[hi] != null && <span style={{ color: '#b9c2bd', display: 'block' }}>{prevLabel} {p1(prevSeries[hi])}%</span>) : prevPct != null && <span style={{ color: '#b9c2bd', display: 'block' }}>{prevLabel} {p1(prevPct)}%</span>}
        </div>
      )}
    </div>
  )
}
