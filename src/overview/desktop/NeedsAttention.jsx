const CSS = `
.na{margin:0 0 20px}
.na-h{display:flex;align-items:baseline;gap:10px;margin:0 0 10px}
.na-h h2{margin:0;font-size:15px;font-weight:700;color:#18221d}
.na-h span{font-size:12px;color:#76807b}
.na-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(212px,1fr));gap:12px}
.na-c{position:relative;background:#fff;border:1px solid #e1e8e4;border-radius:12px;padding:14px 16px 12px 18px;display:flex;flex-direction:column;gap:6px;min-height:118px;overflow:hidden}
.na-c::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--e)}
.na-t{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;font-weight:700;color:#18221d;line-height:1.3}
.na-t i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--e);margin-top:5px}
.na-l{font-size:12.5px;color:#5d6762;line-height:1.4}
.na-k{margin-top:auto;align-self:flex-end;font-size:12.5px;font-weight:600;color:#1f5a3d;text-decoration:none;background:none;border:0;cursor:pointer;padding:2px 0;font-family:inherit}
.na-k:hover{text-decoration:underline}.na-k:focus-visible{outline:2px solid #1f5a3d;outline-offset:2px;border-radius:4px}
`
const EDGE = { bad: '#c0392b', warn: '#b7791f', good: '#1f8a4c' }

export default function NeedsAttention({ cards, onOpen }) {
  if (!cards.length) return null
  return (
    <section className="na" aria-label="Needs attention">
      <style>{CSS}</style>
      <div className="na-h"><h2>Needs attention</h2><span>{cards.length} item{cards.length > 1 ? 's' : ''} · built from this page's numbers and targets</span></div>
      <div className="na-g">
        {cards.map(c => (
          <div key={c.id} className="na-c" style={{ '--e': EDGE[c.severity] }}>
            <div className="na-t"><i />{c.title}</div>
            {c.lines.map((l, i) => <div key={i} className="na-l">{l}</div>)}
            <button type="button" className="na-k" onClick={() => onOpen(c.link.page)}>{c.link.label} →</button>
          </div>
        ))}
      </div>
    </section>
  )
}
