import { useRef, useState } from 'react'
import { EST, estimatedPillText } from './estimates.js'

// (a) Headline pill: "incl. 4 estimated days" with an info mark; hover / focus shows the full note. The popover stays inside the window.
export const EST_CSS = `
.estp{position:relative;display:inline-flex;vertical-align:middle}
.estp>button{display:inline-flex;align-items:center;gap:5px;border:0;border-radius:999px;background:${EST.amberSoft};color:${EST.amberText};font:600 11.5px var(--font,inherit);padding:2px 9px;line-height:18px;cursor:help}
.estp>button i{font-style:normal;font-size:10px;width:13px;height:13px;border-radius:50%;border:1px solid currentColor;display:inline-flex;align-items:center;justify-content:center;line-height:1}
.estp>button.grey{background:#eef1ef;color:#4a5550}
.estp .estpop{position:fixed;z-index:200;width:300px;max-width:calc(100vw - 24px);background:#fff;border:1px solid #d6e3db;border-radius:10px;box-shadow:0 8px 24px rgba(24,34,29,.14);padding:10px 12px;font:400 12px/1.5 var(--font,inherit);color:#2b3430;white-space:normal;text-align:left;pointer-events:none}
.cfn{font-size:11.5px;color:#76807b;margin:8px 0 0;line-height:1.4}
.cfn b{font-weight:600;color:#4a5550}
`
export function EstimatedPill({ days, note, label }) {
  if (!(days > 0)) return null
  return <NotePill label={label || estimatedPillText(days)} note={note} />
}
// Generic small pill with an info mark and a hover note (tone 'amber' = data caveat, 'grey' = neutral scope note such as "Filtered: Footwear").
export function NotePill({ label, note, tone = 'amber' }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)
  const show = () => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return
    const w = Math.min(300, window.innerWidth - 24)
    const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12))
    const below = r.bottom + 8 + 140 < window.innerHeight
    setPos({ left, top: below ? r.bottom + 8 : undefined, bottom: below ? undefined : window.innerHeight - r.top + 8 })
  }
  return (
    <span className="estp">
      <style>{EST_CSS}</style>
      <button type="button" ref={ref} className={tone === 'grey' ? 'grey' : undefined} onMouseEnter={show} onMouseLeave={() => setPos(null)} onFocus={show} onBlur={() => setPos(null)} aria-label={note ? `${label}. ${note}` : label}>
        {label}<i aria-hidden="true">i</i>
      </button>
      {pos && note && <span className="estpop" role="tooltip" style={pos}>{note}</span>}
    </span>
  )
}

// (d) Card footer line: "Reported days only: ₹67.54 L of ₹76.08 L". One quiet grey line inside the card, never a strip.
export function CardFootNote({ children, style }) {
  if (!children) return null
  return <p className="cfn" style={style}><style>{EST_CSS}</style>{children}</p>
}
