import { createPortal } from 'react-dom'
import { useViewAll } from './useViewAll.js'

// New desktop layout: a table that would otherwise scroll inside its card (or grow without limit) shows its first rows, then
// "Top N of M · View all M" opens the SAME table in a centred window with every row. Unlike ViewAllModal (flat rows) the window renders
// whatever `render(limited)` returns, so expandable child rows, sticky Total rows and column pickers keep working inside it.
//   render(true)  → the card version (first `topN` rows, no inner scroll)
//   render(false) → the window version (all rows, scrolls inside the window)
export default function CapView({ total, topN = 10, noun = 'rows', title, sub, render, footExtra, width = 1100 }) {
  const va = useViewAll()
  const more = total > topN
  return (
    <>
      {render(more)}
      {more && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 4px 0', fontSize: 12, color: '#76807b' }}>
          <span>Top {topN} of {total.toLocaleString('en-IN')} {noun}{footExtra ? ` · ${footExtra}` : ''}</span>
          <button type="button" onClick={va.show} style={{ border: 'none', background: 'none', color: '#1f5a3d', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'var(--font)', padding: '2px 0' }}>View all {total.toLocaleString('en-IN')} →</button>
        </div>
      )}
      {va.open && createPortal(
        <div onMouseDown={e => { if (e.target === e.currentTarget) va.close() }} onKeyDown={e => { if (e.key === 'Escape') va.close() }}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(24,34,29,.42)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div role="dialog" aria-modal="true" aria-label={title} style={{ background: '#fff', borderRadius: 16, boxShadow: '0 18px 60px rgba(24,34,29,.28)', width: `min(${width}px,96vw)`, height: 'min(84vh,780px)', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '16px 20px', fontFamily: 'var(--font,inherit)', color: '#18221d' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
              <div><div style={{ fontSize: 16, fontWeight: 700 }}>{title} <span style={{ color: '#76807b', fontWeight: 600, fontSize: 13 }}>· {total.toLocaleString('en-IN')}</span></div>{sub && <div style={{ fontSize: 12, color: '#76807b', marginTop: 2 }}>{sub}</div>}</div>
              <button type="button" onClick={va.close} aria-label="Close" style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid #e3e9e5', background: '#fff', cursor: 'pointer', fontSize: 15 }}>✕</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>{render(false)}</div>
          </div>
        </div>, document.body)}
    </>
  )
}
