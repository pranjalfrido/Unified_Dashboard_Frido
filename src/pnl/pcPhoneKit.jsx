import { pctTxt } from './productCostFmt.js'
import { M, AMBER, AMBER_BG, GOOD, GOOD_BG, BAD, BAD_BG, NUMS, rupee } from './pcPhoneData.js'

// Product Cost phone view (< 1024 px): small building blocks laid out like Inventory → Inventory cost on a phone
// (docs/product-cost/mockup/mobile-*.dc.html; MOBILE_DESIGN_SYSTEM.md §1 tokens via C.m). Display only: every figure is
// one the laptop page shows (same helpers from productCostViews.js).
const CODE = /([A-Z][A-Z0-9]*-[A-Z0-9][A-Z0-9-]*)/

// Text with every SKU code kept on one line ("FR-ULMT75X60X2" never breaks after "FR-").
export function Codes({ children }) {
  if (typeof children !== 'string') return children ?? null
  const parts = children.split(CODE)
  if (parts.length === 1) return children
  return parts.map((x, i) => (i % 2 ? <span key={i} style={{ whiteSpace: 'nowrap' }}>{x}</span> : x))
}

// COGS % of price pill: green below 40 %, amber 40–50 %, red above 50 % (the laptop's "> 50 %" rule).
export function CogsPill({ pct, label = 'COGS ', style }) {
  if (pct == null) return <span style={{ display: 'inline-block', marginTop: 5, fontSize: 12, color: M.muted, ...style }}>no ASP</span>
  const [fg, bg] = pct > 0.5 ? [BAD, BAD_BG] : pct >= 0.4 ? [AMBER, AMBER_BG] : [GOOD, GOOD_BG]
  return <span style={{ display: 'inline-block', marginTop: 5, padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 600, lineHeight: '16px', whiteSpace: 'nowrap', color: fg, background: bg, ...NUMS, ...style }}>{label}{pctTxt(pct)}</span>
}

// A filter chip: looks 32 px tall; the button around it is 44 px so it is easy to hit (as Inventory cost).
export function Chip({ on, children, onClick, label }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} onClick={onClick}
      style={{ flex: '0 0 auto', minHeight: 44, padding: '0 3px', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font)' }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', height: 32, padding: '0 12px', borderRadius: 999, whiteSpace: 'nowrap', fontSize: 12.5, fontWeight: on ? 700 : 500,
        border: `1px solid ${on ? M.green : M.line}`, background: on ? M.green : '#fff', color: on ? '#fff' : M.ink }}>{children}</span>
    </button>
  )
}

// One list row: bold name (max 2 lines), up to two grey lines (one line each), value + small grey caption + chip on the
// right (fixed 96 px column). Fixed padding; tapping never changes its size.
export function Row({ name, line1, line2, value, valueSub, chip, valueColor, onClick, last = false }) {
  const one = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12, lineHeight: '16px', color: M.muted, marginTop: 2 }
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className="pcm-row"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, alignItems: 'start', width: '100%', minHeight: 64, padding: '11px 0', border: 'none', borderBottom: last ? 'none' : `1px solid ${M.line}`,
        background: 'transparent', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: onClick ? 'pointer' : 'default' }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'break-word', fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px' }}><Codes>{name}</Codes></span>
        {line1 != null && line1 !== '' && <span style={one}><Codes>{line1}</Codes></span>}
        {line2 != null && line2 !== '' && <span style={{ ...one, ...NUMS }}>{line2}</span>}
      </span>
      <span style={{ textAlign: 'right', minWidth: 0, maxWidth: 132 }}>
        <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px', whiteSpace: 'nowrap', color: valueColor || M.ink, ...NUMS }}>{value}</span>
        {valueSub && <span style={{ display: 'block', fontSize: 12, lineHeight: '16px', color: M.muted, whiteSpace: 'nowrap' }}>{valueSub}</span>}
        {chip}
      </span>
    </Tag>
  )
}

// Grey summary / stat tile (label, value, optional caption).
export function Tile({ label, value, sub, color, onClick }) {
  const body = (
    <>
      <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: M.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: color || M.ink, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...NUMS }}>{value}</span>
      {sub && <span style={{ display: 'block', fontSize: 12, color: M.muted, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>}
    </>
  )
  const box = { display: 'block', minWidth: 0, background: M.soft, borderRadius: M.radius.tile, padding: '8px 8px', border: 'none', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink }
  return onClick ? <button type="button" onClick={onClick} style={{ ...box, cursor: 'pointer' }}>{body}</button> : <div style={box}>{body}</div>
}

export function SectionHead({ children, right }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: '.03em', textTransform: 'uppercase', color: M.muted, margin: '14px 0 2px' }}>
      <span>{children}</span>{right && <span style={{ fontWeight: 500, letterSpacing: 0, textTransform: 'none' }}>{right}</span>}
    </div>
  )
}

export function ShowAll({ children, onClick }) {
  return (
    <button type="button" onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', width: '100%', minHeight: 44, padding: 0, border: 'none', background: 'none', color: M.green, fontSize: 13, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer', textAlign: 'left' }}>{children} ›</button>
  )
}

// COGS build-up per unit: one stacked bar + a 2-column legend (whole rupees). parts: [[label, ₹/unit, colour]].
export function BuildUp({ parts }) {
  const list = parts.filter(p => p[1] > 0)
  const sum = list.reduce((a, p) => a + p[1], 0)
  if (!sum) return <div style={{ fontSize: 12.5, color: M.muted }}>No cost for this month.</div>
  return (
    <div>
      <div role="img" aria-label={list.map(p => `${p[0]} ${rupee(p[1])}`).join(', ')} style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', background: M.line }}>
        {list.map(p => <div key={p[0]} style={{ width: `${(p[1] / sum) * 100}%`, background: p[2] }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '3px 12px', fontSize: 12.5, color: '#3d4642', margin: '8px 0 0', ...NUMS }}>
        {list.map(p => <span key={p[0]} style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><b style={{ color: p[2] }} aria-hidden="true">■</b> {p[0]} {rupee(p[1])}</span>)}
      </div>
    </div>
  )
}
