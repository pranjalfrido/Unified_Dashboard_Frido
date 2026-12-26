import { Wrap } from './ui.jsx'
import { rs, rsSigned } from './format.js'
import { barTone } from './geometry.js'

const chipOf = pct => (pct == null ? 'tp-ok' : pct >= 100 ? 'tp-ok' : pct >= 95 ? 'tp-warn' : 'tp-bad')

export default function ChannelBars({ plan, compact, title = 'Where the gap is · channels', bare }) {
  const rows = (plan?.channels || []).filter(c => c.target != null)
  if (!rows.length) return null
  const body = (
    <>
      {rows.map(c => {
        const pct = c.pct, w = Math.min(100, (pct || 0) / 110 * 100), mark = 100 / 110 * 100
        const gap = c.gap
        return (
          <div className="tp-cr" key={c.id}>
            <div className="tp-cn">{c.label}<div className="tp-muted" style={{ fontWeight: 400 }}>target {rs(c.target)}</div></div>
            <div className="tp-track" role="img" aria-label={`${c.label}: ${Math.round(pct)}% of its target`}><div className="tp-fill" style={{ width: `${w}%`, background: barTone(pct) }} /><div className="tp-hund" style={{ left: `${mark}%` }} /></div>
            <div className="tp-cp"><span className={`tp-chip ${chipOf(pct)}`}>{Math.round(pct)}%</span></div>
            <div className={`tp-cg ${gap > 0 ? 'tp-neg' : 'tp-pos'}`}>{rsSigned(-gap)}</div>
          </div>
        )
      })}
      {!compact && <div className="tp-muted" style={{ marginTop: 10 }}>Channel targets split from the monthly target by each channel's last-90-days share. The line marks 100%.</div>}
      {compact && <div className="tp-muted" style={{ marginTop: 8 }}>Split from the monthly target by last-90-days share.</div>}
    </>
  )
  if (bare) return <Wrap compact={compact}>{body}</Wrap>
  return (
    <Wrap compact={compact}>
      <div className={`tp-card ${compact ? 'cp' : ''}`}>
        <div className="tp-h"><h3>{title}</h3>{!compact && <span className="tp-muted">{plan.closed ? 'final as % of channel target' : 'projected as % of channel target'}</span>}</div>
        {body}
      </div>
    </Wrap>
  )
}
