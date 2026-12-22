// Group-header row for the courier-wise breakdown (Volume / Outcome % / Avg days), built from the columns the table already has.
const GROUP = k => (k === '_volPct' || k === 'total' ? 'Volume' : /^_(del|rto|canc|fasr|rasr|eddBreach|sameDay|nextDay)Pct$/.test(k) ? 'Outcome %' : /^avg_/.test(k) ? 'Avg days' : null)
export default function ColGroupRow({ cols }) {
  const spans = []
  cols.forEach(c => {
    const g = GROUP(c.key), last = spans[spans.length - 1]
    if (last && last.g === g) last.n++
    else spans.push({ g, n: 1 })
  })
  return (
    <tr className="xg-gh2">{spans.map((s, i) => <th key={i} colSpan={s.n}>{s.g}</th>)}</tr>
  )
}
