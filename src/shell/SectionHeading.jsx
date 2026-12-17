// One section heading for every tab of the new (desktop) layout (laptop polish G8).
// Title 17 px / 700 + an optional short muted note on the same line. No rule line, no "?" and no "&" in titles.
// Spacing (20 px above, 10 px below) comes from the `.nl-sh` rule in index.css, scoped to `.app-shell.nl`, min-width 1024 px.
// `onToggle` keeps a collapsible section collapsible (Logistics "Courier performance").
// Plain wording for headings that arrive from shared (phone + desktop) components: no "&", no "?", sentence case
// (words that are already capitals or hold a digit, such as FTL/PTL, B2C, 3PL, SLA, stay as they are).
export function plainTitle(t) {
  return String(t ?? '').replace(/\s*&\s*/g, ' and ').replace(/\?/g, '').split(' ')
    .map((w, i) => (/^[A-Z0-9/]{2,}$/.test(w) || /\d/.test(w) ? w : (i ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))).join(' ').trim()
}

export default function SectionHeading({ title, note, id, as: Tag = 'h2', collapsed, onToggle, className = '', style }) {
  const clickable = typeof onToggle === 'function'
  return (
    <div id={id} className={`nl-sh${clickable ? ' nl-sh-tg' : ''}${className ? ' ' + className : ''}`} style={style}
      onClick={clickable ? onToggle : undefined} role={clickable ? 'button' : undefined} tabIndex={clickable ? 0 : undefined}
      aria-expanded={clickable ? !collapsed : undefined}
      onKeyDown={clickable ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle() } } : undefined}>
      {clickable && <span className="nl-sh-car" aria-hidden="true" style={{ transform: collapsed ? 'rotate(-90deg)' : 'none' }}>▼</span>}
      <Tag>{title}</Tag>
      {note ? <span className="nl-sh-n">{note}</span> : null}
    </div>
  )
}
