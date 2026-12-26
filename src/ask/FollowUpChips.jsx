// Suggested next questions under the latest NavAI answer: up to 3 chips from the connector's `followUps` ([{ label, q }], or
// plain strings from an older connector). The chip shows the short label; a click sends the full question, exactly as if
// typed. Same chip style as the empty-state suggestions (.af-suggestion), on desktop (ChatThread) and the phone view
// (PulseMobile). Hidden while an answer is on its way. The connector only sends clearly useful, non-obvious next steps.
const asItem = x => (typeof x === 'string' ? { label: x, q: x } : x && typeof x.q === 'string' ? { label: String(x.label || x.q), q: x.q } : null)
export default function FollowUpChips({ items, onPick, disabled = false, className = '' }) {
  const list = Array.isArray(items) ? items.map(asItem).filter(s => s && s.q.trim()).slice(0, 3) : []
  if (!list.length || !onPick) return null
  return (
    <div className={`af-followups ${className}`.trim()} role="group" aria-label="Suggested next questions">
      {list.map(s => (
        <button key={s.q} type="button" className="af-suggestion af-followup" title={s.q !== s.label ? s.q : undefined} disabled={disabled} onClick={() => onPick(s.q)}>{s.label}</button>
      ))}
    </div>
  )
}
