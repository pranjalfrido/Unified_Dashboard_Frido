import { useState } from 'react'
import { CT2_CSS } from './ChannelsTable.jsx'

const CSS = `
.ds2{display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;font-size:12px;color:#5d6762;padding:12px 18px;margin:0 0 24px}
.ds2 .s{display:inline-flex;align-items:center;gap:7px}.ds2 .d{width:8px;height:8px;border-radius:50%;background:#1f8a4c}.ds2 .d.old{background:#d99a1c}.ds2 .d.none{background:#c9d1cc}
.ds2 b{color:#18221d;font-weight:600}.ds2 .n{flex-basis:100%;color:#76807b;font-size:11.5px}
`
const STALE_MS = 7 * 60 * 60 * 1000 // the same 7 h rule the data files use
function age(asOf, now) {
  if (!asOf) return { text: 'not loaded', cls: 'none' }
  const ms = now - new Date(asOf).getTime()
  const h = ms / 3600000
  const text = h < 1 ? `${Math.max(1, Math.round(ms / 60000))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`
  return { text, cls: ms > STALE_MS ? 'old' : '' }
}
export default function DataStatus({ sources }) {
  const [now] = useState(() => Date.now())
  return (
    <>
      <style>{CT2_CSS}{CSS}</style>
      <section className="ct2 ds2" aria-label="Data status">
        {sources.map(s => { const a = age(s.asOf, now); return <span className="s" key={s.label}><i className={`d ${a.cls}`} /><b>{s.label}</b> updated {a.text}{s.asOf ? ` (${new Date(s.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })})` : ''}</span> })}
        <span className="n">Amber means older than 7 hours. Targets come from the approved metric targets (the last matured months), and change in one config file. Hover the ⓘ on a tile for its definition.</span>
      </section>
    </>
  )
}
