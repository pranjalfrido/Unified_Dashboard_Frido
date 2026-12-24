// Suggested next questions under the latest NavAI answer (Batch B item 5): up to 3 chips from the connector's `followUps`.
// Click = send that question, exactly as if typed. Same chip style as the empty-state suggestions (.af-suggestion), on
// desktop (ChatThread) and the phone view (PulseMobile). Hidden while an answer is on its way.
export default function FollowUpChips({ items, onPick, disabled = false, className = '' }) {
  const list = Array.isArray(items) ? items.filter(s => typeof s === 'string' && s.trim()).slice(0, 3) : []
  if (!list.length || !onPick) return null
  return (
    <div className={`af-followups ${className}`.trim()} role="group" aria-label="Suggested next questions">
      {list.map(s => (
        <button key={s} type="button" className="af-suggestion af-followup" disabled={disabled} onClick={() => onPick(s)}>{s}</button>
      ))}
    </div>
  )
}
