import { C } from '../utils.js'
import DeltaBadge from './DeltaBadge.jsx'
import { BAR_ONE } from '../shell/seriesPalette.js'

// One line per item for simple breakdowns (channels, categories, regions, tiers, states):
// name · value · % on one line, a thin Frido-green bar under it. Tappable when onClick is given.
// delta (optional): a ▲/▼ % after the value (e.g. a state's change vs the previous period).
// valueColor (optional): the page's existing colour rule for the value (e.g. a desktop red threshold).
// lines (optional, default 1): a long name wraps to at most this many lines (clamped, no third line); 1 = one line with "…" as before.
// noBar (optional): leave out the bar (lists where the divider alone is enough).
// sub (optional): one muted line under the name / value row (e.g. Ads: breakeven ROAS), subColor tints it.
export default function CompactRankRow({ name, value, pct, barPct, onClick, last = false, delta, valueColor, sub, subColor, lines = 1, barColor, noBar = false }) {
  const M = C.m
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      style={{ display: 'grid', gridTemplateColumns: delta !== undefined ? 'minmax(0,1fr) auto auto auto' : 'minmax(0,1fr) auto auto', alignItems: 'baseline', gap: '3px 8px', width: '100%', padding: '7px 0', border: 'none',
        borderBottom: last ? 'none' : `1px solid ${M.line}`, background: 'transparent', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: onClick ? 'pointer' : 'default' }}>
      <span style={lines > 1
        ? { fontSize: M.type.listValue, fontWeight: 600, overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflowWrap: 'anywhere' }
        : { fontSize: M.type.listValue, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
      <span style={{ fontSize: M.type.listValue, fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: valueColor || undefined }}>{value}</span>
      <span style={{ fontSize: 12, color: M.muted, minWidth: 40, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct}</span>
      {delta !== undefined && <span style={{ minWidth: 52, textAlign: 'right' }}><DeltaBadge delta={delta} size={12} /></span>}
      {sub && <span style={{ gridColumn: '1 / -1', fontSize: 12, color: subColor || M.muted, lineHeight: 1.35, fontVariantNumeric: 'tabular-nums' }}>{sub}</span>}
      {!noBar && <span aria-hidden="true" style={{ gridColumn: '1 / -1', height: 3, background: M.line, borderRadius: 2, overflow: 'hidden', marginTop: 1 }}>
        <i className="rk-bar" style={{ display: 'block', height: '100%', width: `${Math.max(1, Math.min(100, barPct || 0))}%`, background: barColor || BAR_ONE, borderRadius: 2 }} />
      </span>}
    </Tag>
  )
}
