import { useState } from 'react'
import { niceTicks } from './adsV2Data.js'
import { barWidth } from '../../shell/seriesPalette.js'

import { chColor, money, moneyAx, dayLabel, useWidth } from './adsFmt.js'

// Bars (spend / revenue) or a line with dots (ROAS) for one metric; the previous period is a dashed line (spend only).
export function MetricChart({ points, lo, metric, fmtValue, height = 250, pendingNote = null }) {
  const [ref, W] = useWidth()
  const [hov, setHov] = useState(null)
  const padL = 62, padR = 10, padT = 14, padB = 26
  const H = height
  const vals = points.flatMap(p => [p.value, p.prev]).filter(v => v != null)
  const { max, ticks } = niceTicks(vals.length ? Math.max(...vals) : 1)
  const iw = Math.max(W - padL - padR, 10), ih = H - padT - padB
  const n = points.length || 1
  const band = iw / n
  const bw = barWidth(band)
  const x = i => padL + band * i + band / 2
  const y = v => padT + ih - (v / max) * ih
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 62))))
  const axisFmt = metric === 'roas' ? v => `${v}x` : moneyAx
  const isLine = metric === 'roas'
  const path = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const linePts = points.map((p, i) => (p.value != null ? [x(i), y(p.value)] : null))
  return (
    <div ref={ref} style={{ width: '100%', position: 'relative' }}>
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={`${metric} by day`} style={{ display: 'block', overflow: 'visible' }} onMouseLeave={() => setHov(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e6ebe8" strokeWidth="1" />
              <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#76807b">{axisFmt(t)}</text>
            </g>
          ))}
          {!isLine && points.map((p, i) => {
            if (p.value == null) return null
            const h = Math.max((p.value / max) * ih, p.value > 0 ? 1 : 0)
            const shade = p.value === lo && points.length > 2 ? '#5e9a78' : '#1f5a3d'
            return <rect key={p.key} x={x(i) - bw / 2} y={padT + ih - h} width={bw} height={h} rx="3" fill={shade} opacity={hov == null || hov === i ? 1 : 0.55} />
          })}
          {isLine && <path d={path(linePts.filter(Boolean))} fill="none" stroke="#1f5a3d" strokeWidth="2" />}
          {isLine && points.map((p, i) => p.value != null && <circle key={p.key} cx={x(i)} cy={y(p.value)} r={hov === i ? 4.5 : 3} fill="#1f5a3d" />)}
          {points.some(p => p.prev != null) && <path d={path(points.map((p, i) => (p.prev != null ? [x(i), y(p.prev)] : null)).filter(Boolean))} fill="none" stroke="#7d8a83" strokeWidth="1.6" strokeDasharray="5 4" />}
          {points.map((p, i) => p.pending && <text key={'pn' + p.key} x={x(i)} y={padT + ih - 6} textAnchor="middle" fontSize="12" fill="#b8862b">◌</text>)}
          {points.map((p, i) => i % every === 0 && <text key={'l' + p.key} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#76807b">{dayLabel(p.key)}</text>)}
          {points.map((p, i) => <rect key={'h' + p.key} x={padL + band * i} y={padT} width={band} height={ih} fill="transparent" onMouseEnter={() => setHov(i)} />)}
        </svg>
      )}
      {hov != null && points[hov] && W > 0 && (
        <div className="av2-tip" style={{ left: Math.min(Math.max(x(hov) - 70, 4), W - 150), top: 0 }}>
          <b>{dayLabel(points[hov].key)}</b>
          <div>{points[hov].pending ? 'Revenue not loaded yet (late report)' : fmtValue(points[hov].value)}</div>
          {points[hov].prev != null && <div className="mu">{dayLabel(points[hov].prevKey)}: {fmtValue(points[hov].prev)}</div>}
        </div>
      )}
      {pendingNote}
    </div>
  )
}

// Stacked daily bars by channel / platform. mode 'abs' = ₹, 'share' = 100 % bars.
export function StackedDaily({ rows, series, mode = 'abs', height = 250 }) {
  const [ref, W] = useWidth()
  const [hov, setHov] = useState(null)
  const padL = 62, padR = 10, padT = 14, padB = 26
  const H = height
  const dayTotal = r => series.reduce((s, x) => s + (r.spend[x.key] || 0), 0)
  const max = mode === 'share' ? 100 : Math.max(1, ...rows.map(dayTotal))
  const { max: top, ticks } = niceTicks(max)
  const iw = Math.max(W - padL - padR, 10), ih = H - padT - padB
  const n = rows.length || 1, band = iw / n, bw = barWidth(band)
  const y = v => padT + ih - (v / top) * ih
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(iw / 62))))
  return (
    <div ref={ref} style={{ width: '100%', position: 'relative' }}>
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label="Daily spend by channel" style={{ display: 'block', overflow: 'visible' }} onMouseLeave={() => setHov(null)}>
          {ticks.map(t => (
            <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e6ebe8" /><text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#76807b">{mode === 'share' ? `${t}%` : moneyAx(t)}</text></g>
          ))}
          {rows.map((r, i) => {
            const tot = dayTotal(r) || 1
            let acc = 0
            return (
              <g key={r.date} opacity={hov == null || hov === i ? 1 : 0.6}>
                {series.map(s => {
                  const v = r.spend[s.key] || 0
                  const val = mode === 'share' ? v / tot * 100 : v
                  const y0 = y(acc + val), h = y(acc) - y0
                  acc += val
                  return h > 0.3 ? <rect key={s.key} x={padL + band * i + (band - bw) / 2} y={y0} width={bw} height={h} fill={series.length === 1 ? '#1f5a3d' : chColor(s.key)} /> : null
                })}
                {series.some(s => r.pending?.[s.key]) && <text x={padL + band * i + band / 2} y={padT + ih + 0} textAnchor="middle" fontSize="11" fill="#b8862b" dy="-2">◌</text>}
              </g>
            )
          })}
          {rows.map((r, i) => i % every === 0 && <text key={'l' + r.date} x={padL + band * i + band / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#76807b">{dayLabel(r.date)}</text>)}
          {rows.map((r, i) => <rect key={'h' + r.date} x={padL + band * i} y={padT} width={band} height={ih} fill="transparent" onMouseEnter={() => setHov(i)} />)}
        </svg>
      )}
      {hov != null && rows[hov] && W > 0 && (
        <div className="av2-tip" style={{ left: Math.min(Math.max(padL + band * hov - 40, 4), W - 190), top: 0, minWidth: 170 }}>
          <b>{dayLabel(rows[hov].date)}</b>
          {series.filter(s => (rows[hov].spend[s.key] || 0) > 0).map(s => <div key={s.key} style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}><span><i className="av2-dot" style={{ background: chColor(s.key) }} />{s.label}</span><span>{money(rows[hov].spend[s.key])}</span></div>)}
          <div style={{ borderTop: '1px solid #e6ebe8', marginTop: 3, paddingTop: 3, display: 'flex', justifyContent: 'space-between' }}><span>Total</span><b>{money(dayTotal(rows[hov]))}</b></div>
        </div>
      )}
    </div>
  )
}

// Last 6 months: stacked monthly columns by series, totals on top, the last month = so far (solid) + projection (hatched).
// months: [{ key, label, partial }]; cells[monthKey][seriesKey] = value | null; projected: { total } for the last month, or null.
export function MonthlyColumns({ months, series, cells, totals, projectedTotal, fmtValue, height = 270, isRatio = false, labels = {} }) {
  const [ref, W] = useWidth()
  const padL = 62, padR = 10, padT = 30, padB = 26
  const H = height
  const maxV = Math.max(1, ...months.map((m, i) => (i === months.length - 1 && projectedTotal ? Math.max(projectedTotal, totals[m.key] || 0) : totals[m.key] || 0)))
  const { max, ticks } = niceTicks(maxV)
  const iw = Math.max(W - padL - padR, 10), ih = H - padT - padB
  const n = months.length || 1, band = iw / n, bw = barWidth(band)
  const y = v => padT + ih - (v / max) * ih
  return (
    <div ref={ref} style={{ width: '100%' }}>
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label="Last 6 months" style={{ display: 'block', overflow: 'visible' }}>
          <defs><pattern id="av2hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#c4dccd" /><rect width="3" height="7" fill="#8fb8a0" /></pattern></defs>
          {ticks.map(t => <g key={t}><line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e6ebe8" /><text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#76807b">{isRatio ? `${t}x` : moneyAx(t)}</text></g>)}
          {months.map((m, i) => {
            const cx = padL + band * i + band / 2
            let acc = 0
            const total = totals[m.key] || 0
            const last = i === months.length - 1
            return (
              <g key={m.key}>
                {series.map(s => {
                  const v = cells[m.key]?.[s.key] || 0
                  if (isRatio) return null
                  const y0 = y(acc + v), h = y(acc) - y0
                  acc += v
                  return h > 0.3 ? <rect key={s.key} x={cx - bw / 2} y={y0} width={bw} height={h} fill={series.length === 1 ? '#1f5a3d' : chColor(s.key)} /> : null
                })}
                {isRatio && total > 0 && <rect x={cx - bw / 2} y={y(total)} width={bw} height={y(0) - y(total)} rx="3" fill="#1f5a3d" />}
                {last && projectedTotal > total && <rect x={cx - bw / 2} y={y(projectedTotal)} width={bw} height={y(total) - y(projectedTotal)} fill="url(#av2hatch)" stroke="#8fb8a0" strokeWidth="1" />}
                {last && projectedTotal > total && !isRatio && y(0) - y(total) > 26 && <text x={cx} y={y(total) + 17} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">{fmtValue(total)}</text>}
                <text x={cx} y={y(last && projectedTotal > total ? projectedTotal : total) - 7} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#18221d">{fmtValue(last && projectedTotal > total ? projectedTotal : total)}{last && projectedTotal > total ? ' projected' : ''}</text>
                <text x={cx} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#76807b">{labels[m.key] || m.label}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

export function Spark({ values, w = 64, h = 22, mark = null }) {
  const v = values.filter(x => x != null)
  if (v.length < 2) return <span className="mu">—</span>
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1
  const pts = values.map((x, i) => (x == null ? null : [i / (values.length - 1) * (w - 6) + 1, h - 3 - ((x - lo) / r) * (h - 6)])).filter(Boolean)
  return (
    <svg width={w} height={h} aria-hidden="true" style={{ display: 'block' }}>
      <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} fill="none" stroke="#2f7a55" strokeWidth="1.5" />
      {mark != null && pts.length && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.2" fill="#fff" stroke="#2f7a55" strokeWidth="1.3" />}
    </svg>
  )
}
