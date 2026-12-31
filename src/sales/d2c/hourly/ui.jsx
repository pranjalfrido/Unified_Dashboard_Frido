// Small pieces shared by the desktop and phone layouts of Sales > D2C > Hourly.
// Colours: accent-role colours are theme tokens (var(--acc) …); status (good / bad), the payment categories and the
// gold "yesterday closed" tick are fixed on purpose (theme-token discipline).
import { pct } from './hourlyModel.js'
import { GOOD, BAD } from './theme.js'
import { fmt } from '../../../utils.js'

export function Delta({ cur, prev, lowerIsBetter, ptsValue, onDark }) {
  const p = ptsValue != null ? ptsValue : pct(cur, prev)
  if (p == null) return <span className="dl" style={{ background: onDark ? 'rgba(255,255,255,.9)' : 'var(--hov,#F2F6F4)', color: 'var(--t3,#72847E)' }}>new</span>
  const zero = Math.abs(p) < 0.05
  const good = lowerIsBetter ? p < 0 : p > 0
  const col = zero ? 'var(--t3,#72847E)' : good ? GOOD : BAD
  const bg = onDark ? 'rgba(255,255,255,.94)' : zero ? 'var(--hov,#F2F6F4)' : good ? '#E3F5EC' : '#FBE5E2'
  const txt = ptsValue != null ? `${Math.abs(p).toFixed(1)} pts` : `${Math.abs(p) >= 1000 ? '999+' : Math.abs(p).toFixed(1)}%`
  return <span className="dl tn" style={{ color: col, background: bg }}>{zero ? '' : p > 0 ? '↑' : '↓'}{txt}</span>
}

export function Seg({ value, options, onChange, label, className = '' }) {
  return (
    <span className={`seg ${className}`} role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v || 'all'} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  )
}

// Today so far (solid) · projected day (dashed outline) · yesterday's close (gold tick).
export function PaceBar({ proj, onDark = true }) {
  const max = Math.max(proj.projected, proj.prevClose, 1) * 1.06
  const w = v => `${Math.min(100, v / max * 100)}%`
  return (
    <div className="pace" style={onDark ? undefined : { color: 'var(--t1,#16211D)' }}>
      <div className="lbl"><span>On pace for <b style={{ fontSize: 15 }}>≈ {fmt(proj.projected)}</b> today</span><span style={{ opacity: 0.85 }}>Yesterday closed <b>{fmt(proj.prevClose)}</b></span></div>
      <div className="trk" role="img" aria-label={`Today so far ${fmt(proj.projected - proj.toCome)}, projected ${fmt(proj.projected)}, yesterday closed ${fmt(proj.prevClose)}`}>
        <span className="proj" style={{ width: w(proj.projected) }} />
        <span className="fill" style={{ width: w(proj.projected - proj.toCome) }} />
        <span className="tick" style={{ left: `calc(${w(proj.prevClose)} - 1px)` }} title={`Yesterday closed ${fmt(proj.prevClose)}`} />
      </div>
      <div className="sub">{proj.donePct.toFixed(0)}% of the projected day done · {proj.hoursLeft >= 1 ? `${Math.round(proj.hoursLeft)} hrs left` : 'under an hour left'}</div>
    </div>
  )
}

// Today / yesterday comparison bars for a KPI tile.
export function CompareBars({ cur, prev, fv, curLabel = 'Today', prevLabel = 'Yesterday', lowerIsBetter }) {
  const max = Math.max(cur, prev, 0) || 1
  const better = lowerIsBetter ? cur <= prev : cur >= prev
  return (
    <div className="cmpb tn">
      <span className="cn">{curLabel}</span><span className="t"><i style={{ width: `${cur / max * 100}%`, background: 'var(--acc,#1F6F5C)', opacity: better ? 1 : 0.75 }} /></span><span className="cv">{fv(cur)}</span>
      <span className="cn">{prevLabel}</span><span className="t"><i style={{ width: `${prev / max * 100}%`, background: 'var(--b2,#CBD8D3)' }} /></span><span className="cv muted">{fv(prev)}</span>
    </div>
  )
}

// Per-hour bars for a metric, today's hours only; the hour still filling is lighter.
export function MiniBars({ rows, valueOf }) {
  const live = rows.filter(r => r.live)
  if (live.length < 2) return null
  const vals = live.map(valueOf)
  const max = Math.max(...vals, 1)
  return <div className="mini" aria-hidden="true">{live.map((r, k) => <i key={r.hour} style={{ height: `${Math.max(6, vals[k] / max * 100)}%`, opacity: r.inProgress ? 0.35 : 0.85 }} />)}</div>
}

