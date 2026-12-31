import { Wrap, Tip } from './ui.jsx'
import { rs, leverLine, leverAction } from './format.js'

export default function LeverCards({ plan, compact, onOpenPage }) {
  const levers = plan?.levers || []
  if (!levers.length) return null
  return (
    <Wrap compact={compact}>
      <div className="tp-h" style={{ margin: '0 2px 8px' }}><h3>The four levers</h3><span className="tp-muted">each one names what to do, and who does it</span></div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: compact ? '1fr' : `repeat(${Math.min(4, levers.length)},minmax(0,1fr))` }}>
        {levers.map(l => {
          const a = leverAction(l)
          return (
            <div className="tp-lv" key={l.id}>
              <div className="tp-lvh"><span className="tp-own">{l.owner}</span><span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="tp-lvv">+{rs(l.value)}</span><Tip text={l.method} /></span></div>
              <div className="tp-lvt">{l.label}</div>
              <div className="tp-lvd">{leverLine(l)}</div>
              {onOpenPage && <button type="button" className="tp-btn" onClick={() => onOpenPage(...a.args)}>{a.label}</button>}
            </div>
          )
        })}
      </div>
    </Wrap>
  )
}
