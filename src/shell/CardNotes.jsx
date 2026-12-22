import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// "What this says" blocks live behind a small ⓘ Notes button in the card's header (preview round 2, A7). The card keeps only its chart and table.
// Hover or click the button: a popover with every point of that card. Drop <CardNotes lines={[{ kind|tone, text }]} /> where the old box was:
// it renders nothing in place, finds the card around it and puts the button in that card's header row (or, for a card with no header row,
// in a slim row at the top). The popover is position:fixed, flips above when there is no room below and never leaves the window.
const CARD = '.xgc-card, .xg-card, .card-hoverable'
const CSS = `
.cn-host{display:inline-flex;align-items:center;flex:none;margin-left:8px;vertical-align:middle}
.cn-row{display:flex;justify-content:flex-end;margin:0 0 6px}
.cn-btn{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border:1px solid #d6e3db;border-radius:999px;background:#fff;color:#1f5a3d;font:600 11.5px var(--font);cursor:pointer;white-space:nowrap}
.cn-btn:hover,.cn-btn[aria-expanded=true]{background:#e6f0ea}
.cn-pop{position:fixed;z-index:1100;width:360px;max-width:calc(100vw - 16px);max-height:min(60vh,420px);overflow-y:auto;background:#fff;border:1px solid #d6e3db;border-radius:12px;box-shadow:0 14px 40px rgba(15,42,29,.18);padding:12px 14px;font-family:var(--font);color:#2b3631}
.cn-pop .t{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#76807b;margin-bottom:8px}
.cn-pop .l{display:flex;gap:9px;align-items:flex-start;font-size:12.5px;line-height:1.5;margin-top:6px}
.cn-pop .l i{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px;background:#9aa5a0}
.cn-pop .l i.good{background:#2f7a55}.cn-pop .l i.bad{background:#b5483b}.cn-pop .l i.watch{background:#b8862b}
`

export default function CardNotes({ lines, title = 'Notes', heading = 'What this says', renderText }) {
  const mk = useRef(null)
  const [host, setHost] = useState(null)
  useLayoutEffect(() => {
    const card = mk.current?.closest(CARD)
    if (!card) return undefined
    const el = document.createElement('span')
    el.className = 'cn-host'
    let row = null
    const first = [...card.children].find(c => c !== mk.current && !c.classList.contains('cn-row'))
    const hdr = card.querySelector(':scope > .xgc-pth, :scope > .xg-ch') || (first && first.style && first.style.justifyContent === 'space-between' ? first : null)
    if (hdr) { (hdr.classList.contains('xg-ch') ? (hdr.firstElementChild || hdr) : (hdr.style && hdr.style.justifyContent === 'space-between' ? (hdr.firstElementChild || hdr) : hdr)).appendChild(el) }
    else { row = document.createElement('div'); row.className = 'cn-row'; row.appendChild(el); card.insertBefore(row, card.firstChild) }
    setHost(el)
    return () => { el.remove(); row?.remove(); setHost(null) }
  }, [])
  const L = lines || []
  return (
    <>
      <span ref={mk} hidden />
      {host && L.length > 0 && createPortal(<NotesButton lines={L} title={title} heading={heading} renderText={renderText} />, host)}
    </>
  )
}

function NotesButton({ lines, title, heading, renderText }) {
  const btn = useRef(null), pop = useRef(null), timer = useRef(0)
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState(null)
  const show = () => { clearTimeout(timer.current); setOpen(true) }
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => { if (!pinned) setOpen(false) }, 180) }
  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect(), w = Math.min(360, window.innerWidth - 16)
    const h = pop.current?.offsetHeight || 160
    const below = window.innerHeight - r.bottom - 8
    const top = below >= h || below >= r.top ? r.bottom + 6 : Math.max(8, r.top - h - 6)
    setPos({ top, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) })
  }, [open, lines])
  useEffect(() => {
    if (!open) return undefined
    const down = e => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) { setOpen(false); setPinned(false) } }
    const key = e => { if (e.key === 'Escape') { setOpen(false); setPinned(false) } }
    const move = () => { setOpen(false); setPinned(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key); window.addEventListener('resize', move)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('resize', move) }
  }, [open])
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <>
      <style>{CSS}</style>
      <button ref={btn} type="button" className="cn-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={`${title}: ${lines.length} point${lines.length === 1 ? '' : 's'}`}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
        onClick={() => { if (open && pinned) { setOpen(false); setPinned(false) } else { setOpen(true); setPinned(true) } }}>
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.4" /><path d="M8 7.2v3.6M8 5.1v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>{title}
      </button>
      {open && createPortal(
        <div ref={pop} className="cn-pop" role="dialog" aria-label={heading} style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: 0 }} onMouseEnter={show} onMouseLeave={hide}>
          <div className="t">{heading}</div>
          {lines.map((l, i) => <div key={i} className="l"><i className={l.kind || l.tone || ''} /><span>{renderText ? renderText(l.text) : l.text}</span></div>)}
        </div>, document.body)}
    </>
  )
}
