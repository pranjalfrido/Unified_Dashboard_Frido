import { useState } from 'react'

export const INFO_CSS = `
.rc-info{display:inline-flex;flex:none}
.rc-info>button{width:15px;height:15px;border-radius:50%;border:1px solid #b9c2bd;background:#fff;color:#76807b;font:inherit;font-size:10px;font-weight:700;line-height:1;cursor:help;padding:0;display:flex;align-items:center;justify-content:center}
.rc-tip{position:fixed;width:250px;background:#17211c;color:#fff;font-size:11.5px;font-weight:400;line-height:1.45;border-radius:10px;padding:9px 11px;z-index:2000;box-shadow:0 8px 20px rgba(0,0,0,.2);pointer-events:none;text-transform:none;letter-spacing:0;text-align:left}
`

// ⓘ with a definition. The tip is position:fixed (placed from the icon), so a card's overflow cannot clip it.
export default function Info({ text, label }) {
  const [pos, setPos] = useState(null)
  const show = e => { const r = e.currentTarget.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left - 8, window.innerWidth - 262)), bottom: window.innerHeight - r.top + 8 }) }
  return (
    <span className="rc-info">
      <button type="button" aria-label={label} onMouseEnter={show} onFocus={show} onMouseLeave={() => setPos(null)} onBlur={() => setPos(null)}>i</button>
      {pos && <span className="rc-tip" role="tooltip" style={{ left: pos.left, bottom: pos.bottom }}>{text}</span>}
    </span>
  )
}
