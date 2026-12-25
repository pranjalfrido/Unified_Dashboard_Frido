import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useEffect, useRef, useState } from 'react'

import { compactCard } from './attentionText.js'

const GAP = 16, MIN_W = 172, COLS = 5
const CSS = `
.na{margin:0 0 16px}
.na-h{display:flex;align-items:baseline;gap:10px;margin:0 0 8px}
.na-h h2{margin:0;font-size:15px;font-weight:700;color:#18221d}
.na-h span{font-size:12px;color:#76807b}
.na-g{display:grid;gap:${GAP}px}
.na-c{position:relative;background:#fff;border:1px solid #e3e9e5;border-radius:10px;padding:9px 10px 9px 14px;display:flex;flex-direction:column;gap:1px;min-width:0;overflow:hidden}
.na-c::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--e)}
.na-t{font-size:12px;font-weight:700;color:#18221d;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.na-l{font-size:11px;color:#76807b;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.na-k{align-self:flex-start;font-size:11.5px;font-weight:600;color:#1f5a3d;text-decoration:none;background:none;border:0;cursor:pointer;padding:0;font-family:inherit;line-height:1.35}
.na-k:hover{text-decoration:underline}.na-k:focus-visible,.na-more:focus-visible{outline:2px solid #1f5a3d;outline-offset:2px;border-radius:4px}
.na-more{font:inherit;font-size:12px;font-weight:600;color:#1f5a3d;background:#e6f0ea;border:0;border-radius:999px;padding:3px 10px;cursor:pointer}
.na-more:hover{background:#d8e8df}
`
const EDGE = { bad: '#c0392b', warn: '#b7791f', good: '#1f8a4c' }

// Three lines per card (title, one fact line, link), one row of up to 5 equal columns across the content width. A column is never narrower than 172 px: when the row
// cannot hold every card, the rest sit behind a "+n more" chip that opens them (no second row until opened).
export default function NeedsAttention({ cards, onOpen, matchOf, onFocus }) {
  const ref = useRef(null)
  const [w, setW] = useState(1200)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [cards.length])
  if (!cards.length) return null
  const fit = Math.max(1, Math.min(COLS, Math.floor((w + GAP) / (MIN_W + GAP))))
  const hidden = Math.max(0, cards.length - fit)
  const shown = cards.slice(0, fit)   // "Show all" opens the shared modal; the strip keeps its height
  const cols = Math.max(1, Math.min(fit, shown.length)) // fewer cards than columns: the cards share the full width
  return (
    <section className="na" aria-label="Needs attention" ref={ref}>
      <style>{CSS}</style>
      <div className="na-h">
        <h2>Needs attention</h2><span>{cards.length} item{cards.length > 1 ? 's' : ''} · built from this page's numbers and targets</span>
        {hidden > 0 && <button type="button" className="na-more" onClick={() => setOpen(true)} aria-haspopup="dialog">Show all {cards.length}</button>}
      </div>
      <div className="na-g" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {shown.map(c => { const t = compactCard(c); const hit = matchOf?.(c); const go = () => (hit && onFocus ? onFocus(hit) : onOpen(c.link.page)); return (
          <div key={c.id} className="na-c" style={{ '--e': EDGE[c.severity], ...(hit ? { cursor: 'pointer' } : null) }} onClick={hit ? go : undefined}>
            <div className="na-t" title={t.fullTitle}>{t.title}</div>
            <div className="na-l" title={t.fullFact}>{t.fact}</div>
            <button type="button" className="na-k" onClick={e => { e.stopPropagation(); go() }}>{c.link.label} →</button>
          </div>
        ) })}
      </div>
      {open && <ViewAllModal title="Needs attention" sub="Built from this page's numbers and targets" noun="items" rows={cards} rowKey={c => c.id}
        columns={[{ key: 'severity', label: 'Severity', width: 90 }, { key: 'title', label: 'What', value: c => compactCard(c).fullTitle, width: 240 }, { key: 'fact', label: 'Detail', value: c => compactCard(c).fullFact },
          { key: 'link', label: 'Go to', value: c => c.link.label, render: c => <button type="button" className="na-k" onClick={() => { setOpen(false); onOpen(c.link.page) }}>{c.link.label} →</button> }]}
        fileName="overview_needs_attention" onClose={() => setOpen(false)} />}
    </section>
  )
}
