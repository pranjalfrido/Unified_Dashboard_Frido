// Daily stock chart of the Inventory history card. Drawn in SVG at the size of its container (ResizeObserver), so it fills
// whatever height the card gives it and is redrawn on resize. Line mode (Trend: Total / RTD / RAW) and stacked-bar mode
// (Product history: RTD + RAW + RAW blocked). No-data days are a hatched band, joined by a dashed line (line mode);
// opening and closing are solid points; the y-axis follows the data.
import { useEffect, useMemo, useRef, useState } from 'react'
import { G } from '../shared/ivKit.jsx'
import { big, num, fmtDay, fmtTime, gapRuns } from '../../history/model.js'

const PAD = { l: 50, r: 14, t: 12, b: 26 }


function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1
  const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw) || raw
  const a = Math.floor(lo / step) * step, out = []
  for (let v = a; v <= hi + step * 0.01; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}

export default function HistChart({ days, metric = 'total', mode = 'line', label = 'Daily stock' }) {
  const box = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => setSize({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) })
    read()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null
    ro?.observe(el)
    window.addEventListener('resize', read)
    return () => { ro?.disconnect(); window.removeEventListener('resize', read) }
  }, [])

  const g = useMemo(() => {
    const { w, h } = size
    const n = days.length
    if (!w || !h || !n) return null
    const iw = w - PAD.l - PAD.r, ih = h - PAD.t - PAD.b
    const val = d => (mode === 'stack' ? d.total : d[metric])
    const vals = days.filter(d => d.hasData).map(val)
    if (!vals.length) return { empty: true }
    const hi0 = Math.max(...vals), lo0 = Math.min(...vals)
    let lo, hi
    if (mode === 'stack') { lo = 0; hi = hi0 || 1 } else {
      const pad = Math.max((hi0 - lo0) * 0.18, hi0 * 0.01, 1)
      lo = Math.max(0, lo0 - pad); hi = hi0 + pad
    }
    const ticks = niceTicks(lo, hi)
    const yMin = mode === 'stack' ? 0 : Math.min(lo, ticks[0]), yMax = Math.max(hi, ticks[ticks.length - 1])
    const y = v => PAD.t + ih - ((v - yMin) / ((yMax - yMin) || 1)) * ih
    const band = iw / n
    const x = i => (mode === 'stack' ? PAD.l + band * (i + 0.5) : PAD.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1)))
    const runs = gapRuns(days)
    return { w, h, iw, ih, n, ticks: ticks.filter(t => t >= yMin - 1e-6 && t <= yMax + 1e-6), y, x, band, runs, val, yMax }
  }, [size, days, metric, mode])

  const idxs = days.map((d, i) => (d.hasData ? i : -1)).filter(i => i >= 0)
  const first = idxs[0], last = idxs[idxs.length - 1]

  const onMove = e => {
    if (!g || g.empty) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const i = Math.max(0, Math.min(g.n - 1, Math.round(g.n === 1 ? 0 : mode === 'stack' ? (px - PAD.l - g.band / 2) / g.band : ((px - PAD.l) / g.iw) * (g.n - 1))))
    setHover({ i, left: g.x(i) })
  }

  let body = null
  if (g && g.empty) body = <div className="iv-h-nochart">No data in this range.</div>
  else if (g) {
    const { w, h, ticks, y, x, band, runs } = g
    const xt = days.map((d, i) => i).filter(i => i % Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(g.iw / 62)))) === 0)
    const segs = []
    if (mode === 'line') {
      let cur = []
      days.forEach((d, i) => { if (d.hasData) cur.push([x(i), y(d[metric])]); else if (cur.length) { segs.push(cur); cur = [] } })
      if (cur.length) segs.push(cur)
    }
    const join = runs.map(r => {
      const a = r.start - 1, b = r.end + 1
      return a >= 0 && b < days.length && days[a].hasData && days[b].hasData ? [x(a), y(days[a][metric]), x(b), y(days[b][metric])] : null
    }).filter(Boolean)
    const hd = hover ? days[hover.i] : null
    body = (
      <>
        <svg width={w} height={h} role="img" aria-label={label} onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: 'block' }}>
          <defs><pattern id="iv-h-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f4f7f5" /><line x1="0" y1="0" x2="0" y2="6" stroke="#d9e2dc" strokeWidth="2" /></pattern></defs>
          {ticks.map(t => <g key={t}><line x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} stroke="#eef2ef" /><text x={PAD.l - 7} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8a948f">{big(t)}</text></g>)}
          {runs.map(r => {
            const x1 = mode === 'stack' ? PAD.l + band * r.start : x(r.start) - (g.iw / Math.max(1, g.n - 1)) / 2
            const wdt = mode === 'stack' ? band * (r.end - r.start + 1) : (g.iw / Math.max(1, g.n - 1)) * (r.end - r.start + 1)
            return <g key={r.from}><rect x={Math.max(PAD.l, x1)} y={PAD.t} width={wdt} height={g.ih} fill="url(#iv-h-hatch)" /><text x={Math.max(PAD.l, x1) + wdt / 2} y={PAD.t + 12} textAnchor="middle" fontSize="10" fill="#8a948f">No data</text></g>
          })}
          {mode === 'line' && segs.map((s, i) => <polyline key={i} points={s.map(p => p.join(',')).join(' ')} fill="none" stroke={G.g} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />)}
          {mode === 'line' && join.map((p, i) => <line key={i} x1={p[0]} y1={p[1]} x2={p[2]} y2={p[3]} stroke={G.g} strokeWidth="1.6" strokeDasharray="4 4" />)}
          {mode === 'line' && first != null && <circle cx={x(first)} cy={y(days[first][metric])} r="4.5" fill={G.g} stroke="#fff" strokeWidth="2" />}
          {mode === 'line' && last != null && last !== first && <circle cx={x(last)} cy={y(days[last][metric])} r="4.5" fill={G.g} stroke="#fff" strokeWidth="2" />}
          {mode === 'stack' && days.map((d, i) => {
            if (!d.hasData) return null
            const bw = Math.max(2, Math.min(26, band * 0.66)), bx = x(i) - bw / 2
            let acc = 0
            return [['rtd', G.g], ['raw', G.g4], ['rb', G.g5]].map(([k, c]) => {
              const v = d[k] || 0
              if (!v) return null
              const y0 = y(acc), y1 = y(acc + v); acc += v
              return <rect key={d.date + k} x={bx} y={y1} width={bw} height={Math.max(0.5, y0 - y1)} fill={c} rx={k === 'rb' || (k === 'raw' && !d.rb) || (k === 'rtd' && !d.raw && !d.rb) ? 2 : 0} />
            })
          })}
          {xt.map(i => <text key={i} x={x(i)} y={h - 8} textAnchor="middle" fontSize="11" fill="#8a948f">{fmtDay(days[i].date)}</text>)}
          {hover && <line x1={hover.left} x2={hover.left} y1={PAD.t} y2={PAD.t + g.ih} stroke="#c9d3cd" strokeDasharray="3 3" />}
          {hover && mode === 'line' && hd?.hasData && <circle cx={hover.left} cy={y(hd[metric])} r="4" fill="#fff" stroke={G.g} strokeWidth="2" />}
        </svg>
        {hover && hd && (
          <div className="iv-h-tip" style={{ left: Math.min(Math.max(hover.left + 12, 8), Math.max(8, w - 190)), top: 8 }}>
            <b>{fmtDay(hd.date)}</b>
            {!hd.hasData ? <div className="m">No data (sync down)</div> : <>
              {[['Total', hd.total, metric === 'total' || mode === 'stack'], ['RTD', hd.rtd, metric === 'rtd'], ['RAW', hd.raw, metric === 'raw'], ['RAW blocked', hd.rb, false]].map(([k, v, bold]) => <div key={k} className="r"><span>{k}</span><span style={{ fontWeight: bold ? 700 : 500 }}>{num(v)}</span></div>)}
              {hd.closedEarly && <div className="m">Closed early: last snapshot {fmtTime(hd.cutoff)}</div>}
              {hd.isToday && <div className="m">As of {fmtTime(hd.cutoff)}</div>}
            </>}
          </div>
        )}
      </>
    )
  }
  return <div className="iv-h-chart" ref={box}>{body}</div>
}


