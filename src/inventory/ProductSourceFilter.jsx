// Product source filter UI shared by the Inventory sidebars: a PRODUCT SOURCE section (4 tiles: All · Import · Domestic · In-house)
// and the "Import ✕" chip. The mapping and the URL / filter-object helpers live in src/productSource.js (one copy for the whole app).
import { IC } from './theme.jsx'
import { SOURCES, NOT_MAPPED, sourceOfFilters, withSource } from '../productSource.js'

const tile = active => ({
  padding: '7px 4px', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: active ? 700 : 500,
  background: active ? IC.accDim : IC.surface, color: active ? IC.t1 : IC.t2,
  border: `1.5px solid ${active ? IC.accBorder : IC.border}`, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
})

export function ProductSourceSection({ filters, setFilters, notMapped = 0 }) {
  const sel = sourceOfFilters(filters)
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0 4px' }}>
        <div style={{ width: 3, height: 12, borderRadius: 2, background: IC.accBorder, flexShrink: 0 }} />
        <span style={{ fontSize: 10, fontWeight: 800, color: IC.t2, letterSpacing: '.05em', textTransform: 'uppercase' }}>Product Source</span>
      </div>
      <div role="group" aria-label="Product source" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
        {SOURCES.map(s => <button key={s} type="button" aria-pressed={sel === s} onClick={() => setFilters(f => withSource(f, s))} style={tile(sel === s)}>{s}</button>)}
      </div>
      {sel === 'All' && notMapped > 0 && <div style={{ fontSize: 11, color: IC.t3 }}>{notMapped} SKUs have no source ({NOT_MAPPED}): shown only under All</div>}
    </>
  )
}

// "Import ✕" chip shown beside the page status while a source is chosen (desktop). Clicking it goes back to All.
export function ProductSourceChip({ filters, setFilters }) {
  const sel = sourceOfFilters(filters)
  if (sel === 'All') return null
  return (
    <button type="button" onClick={() => setFilters(f => withSource(f, 'All'))} aria-label={`Product source ${sel}, click to clear`} title="Product source filter: click to clear"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, padding: '2px 4px 2px 9px', borderRadius: 999, border: `1px solid ${IC.accBorder}`, background: IC.accDim, color: IC.t1, cursor: 'pointer', fontFamily: 'inherit' }}>
      {sel}<span aria-hidden="true" style={{ fontSize: 13, lineHeight: 1, padding: '0 5px', borderRadius: 999 }}>✕</span>
    </button>
  )
}
