// Small "Marketing push" pill with an i for the planner, critical list and product deep-dive.
import { Info } from './kit.jsx'
import { marketingTag, marketingTagForRows } from './marketingLink.js'

const STYLE = { display: 'inline-flex', alignItems: 'center', gap: 3, background: '#efe9fb', color: '#5b3ea6', borderRadius: 999, padding: '1px 8px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }

// Give it one plan row (`row`) or a list of variants (`rows`).
export default function MarketingTag({ row, rows, month, compact = false }) {
  const t = rows ? marketingTagForRows(rows, month) : marketingTag(row, month)
  if (!t) return null
  const label = compact ? (t.short || t.text) : t.text
  return (
    <span className="dp-mktag" style={STYLE} data-testid="mk-tag">
      {label}{t.count ? ` · ${t.count}` : ''}{t.uplift ? ` ${t.uplift}` : ''}
      <Info text={t.info} label="About Marketing push" />
    </span>
  )
}
