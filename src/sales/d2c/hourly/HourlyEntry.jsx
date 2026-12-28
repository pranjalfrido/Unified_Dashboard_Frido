// Entry to Sales › D2C › Hourly from Sales › Overall.
//   variant 'pill' (desktop, in the tab strip's right-hand controls): the same live pill as the D2C tab's "Hourly sales".
//   variant 'row'  (phone, above the headline card): a slim full-width tappable row.
// A real <a> (open in new tab works), routed in-app on a plain click, like HourlyLink.
import { navigateAction } from '../../../actions/actionNav.js'
import { C } from '../../../utils.js'
import { HOURLY_PATH, HOURLY_NAV } from './hourlyModel.js'

const CSS = `
.hre-p{display:inline-flex;align-items:center;gap:7px;font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;text-decoration:none;white-space:nowrap;
  border:1px solid #9fd8bd;border-radius:999px;padding:5px 13px;background:linear-gradient(180deg,#fff,#f1faf5);animation:hreGlow 2.2s ease-out infinite}
.hre-p:hover{background:#e9f6ef;animation-play-state:paused}
.hre-d{width:7px;height:7px;border-radius:50%;background:#0D9E68;flex:none;animation:hreDot 1.4s ease-in-out infinite}
.hre-r{display:flex;align-items:center;gap:10px;text-decoration:none;-webkit-tap-highlight-color:transparent}
.hre-r:active{opacity:.85}
@keyframes hreGlow{0%{box-shadow:0 0 0 0 rgba(13,158,104,.38)}70%{box-shadow:0 0 0 7px rgba(13,158,104,0)}100%{box-shadow:0 0 0 0 rgba(13,158,104,0)}}
@keyframes hreDot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.75)}}
@media (prefers-reduced-motion:reduce){.hre-p,.hre-d{animation:none}}
`

export default function HourlyEntry({ variant = 'pill' }) {
  const onClick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigateAction(HOURLY_NAV)
  }
  if (variant === 'row') {
    const M = C.m
    return (
      <a href={HOURLY_PATH} onClick={onClick} className="hre-r" data-testid="overall-hourly-entry"
        style={{ background: M.card, borderRadius: M.radius.card, boxShadow: M.cardShadow, padding: '12px 16px', minHeight: 44 }}>
        <style>{CSS}</style>
        <i className="hre-d" aria-hidden="true" />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: M.ink }}>D2C hourly sales</span>
          <span style={{ display: 'block', fontSize: 12, color: M.muted }}>Today, hour by hour · MyFrido and Mobility</span>
        </span>
        <span aria-hidden="true" style={{ fontSize: 18, color: M.muted, lineHeight: 1 }}>›</span>
      </a>
    )
  }
  return (
    <a href={HOURLY_PATH} onClick={onClick} className="hre-p" title="Check today's hourly D2C sales" data-testid="overall-hourly-entry">
      <style>{CSS}</style>
      <i className="hre-d" aria-hidden="true" />D2C hourly sales →
    </a>
  )
}
