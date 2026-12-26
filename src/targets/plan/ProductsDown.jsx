import { Wrap } from './ui.jsx'
import { rs } from './format.js'

export default function ProductsDown({ plan, compact, limit = 5, onAll, title = 'Products pulling us down' }) {
  const all = plan?.products || []
  if (!all.length) return null
  const rows = all.slice(0, limit), max = Math.max(...all.map(p => p.rateThen), 1)
  return (
    <Wrap compact={compact}>
      <div className={`tp-card ${compact ? 'cp' : ''}`}>
        <div className="tp-h"><h3>{title}</h3>{onAll && all.length > rows.length && <button type="button" className="tp-link" onClick={onAll}>All products ›</button>}</div>
        {rows.map(p => (
          <div className="tp-pr" key={p.sku}>
            <div style={{ minWidth: 0 }}>
              <div className="tp-pn">{p.subCategory || p.category || p.sku}</div>
              <div className="tp-muted">{p.sku} · {p.rateNow.toFixed(1)}/day now vs {p.rateThen.toFixed(1)}/day last month</div>
              <div className="tp-mini"><i style={{ width: `${Math.min(100, p.rateNow / max * 100)}%` }} /><b style={{ left: `${Math.min(100, p.rateThen / max * 100)}%` }} /></div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="tp-neg" style={{ fontWeight: 700, fontSize: 13, marginBottom: 3 }}>-{rs(p.value)}</div>
              {p.chips.map(c => <span key={c.id} className={`tp-chip ${c.tone === 'bad' ? 'tp-bad' : 'tp-warn'}`} style={{ marginLeft: 3 }}>{c.text}</span>)}
            </div>
          </div>
        ))}
        <div className="tp-muted" style={{ marginTop: 6 }}>Net per month if the drop in daily units vs last month stays.</div>
      </div>
    </Wrap>
  )
}
