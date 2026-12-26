import { Wrap } from './ui.jsx'
import { n0 } from './format.js'

export default function StockPlan({ plan, compact, onOpenPage, bare }) {
  const s = plan?.stock
  if (!s) return null
  const rows = s.rows.slice(0, 6)
  if (!rows.length && !(s.notForSaleUnits > 0)) return null
  const body = (
    <>
      {rows.map(r => {
        const cover = r.cover == null ? 0 : r.cover, w = Math.min(100, cover / 1.1 * 100)
        const tone = r.short > 0 ? (cover >= 0.85 ? '#d9a21b' : '#c0392b') : r.excess > 0 && cover > 1.5 ? '#8a958f' : '#2f7a55'
        const label = r.short > 0 ? `Short ${n0(r.short)}` : r.excess > 0 && cover > 1.5 ? `Excess: push` : 'Covered'
        return (
          <div className="tp-sr" key={r.category} style={compact ? { gridTemplateColumns: '88px 1fr 84px' } : null}>
            <div className="tp-sn">{r.category}</div>
            <div className="tp-track" role="img" aria-label={`${r.category}: stock covers ${Math.round(cover * 100)}% of need`}><div className="tp-fill" style={{ width: `${w}%`, background: tone }} /><div className="tp-hund" style={{ left: `${100 / 1.1}%` }} /></div>
            <div className="tp-sl" style={{ color: tone }}>{label}</div>
          </div>
        )
      })}
      {s.notForSaleUnits > 0 && <div className="tp-nfs">Not for sale, not counted: <b>Spare covers</b> · <b>Raw materials</b> ({n0(s.notForSaleUnits)} units). Never suggested for push.</div>}
    </>
  )
  if (bare) return <Wrap compact={compact}>{body}</Wrap>
  return (
    <Wrap compact={compact}>
      <div className={`tp-card ${compact ? 'cp' : ''}`}>
        <div className="tp-h"><h3>Stock to hit the next {s.days} days</h3>{onOpenPage && <button type="button" className="tp-link" onClick={() => onOpenPage('inventory', 'inventory_health')}>Inventory ›</button>}</div>
        <div className="tp-muted" style={{ marginBottom: 6 }}>stock + inbound vs units the plan needs (line = 100%)</div>
        {body}
      </div>
    </Wrap>
  )
}
