import { useEffect, useRef, useState } from 'react'
import { SB_MIN, SB_MAX, SB_DEFAULT } from './layoutPrefs.js'
import FridoNavigatorLogo from './FridoNavigatorLogo.jsx'

// Desktop sidebar (>= 1024 px): white, grouped, resizable 200–300 px, collapsible to a 72 px icon rail.
// Items are real links (Ctrl/⌘+click opens a new tab; Tab focuses them). Nothing here decides access: it only
// draws the model that navModel.js built from the same rules the old sidebar used.
const CSS = `
.dsb{position:relative;flex:none;height:100%;background:#fff;border-right:1px solid #e6ebe8;display:flex;flex-direction:column;min-width:0;z-index:400;font-family:var(--font,'Inter',sans-serif);font-variant-numeric:tabular-nums;overflow:visible}
.dsb-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:0 12px}
.dsb-scroll::-webkit-scrollbar{width:0}
.dsb-brand{display:flex;align-items:center;gap:10px;padding:16px 12px 12px 24px;min-height:68px}
.dsb-bm{flex:none;display:flex}
.dsb-home{flex:1;min-width:0;display:flex;align-items:center;padding:0;border:0;background:transparent;font:inherit;border-radius:8px;cursor:default}.dsb-home.go{cursor:pointer}
.dsb-home:focus-visible{outline:2px solid #1f5a3d;outline-offset:3px}
.dsb-bm{display:none}.dsb.rail .dsb-bm{display:flex}.dsb.rail .dsb-home{display:none}.dsb-bm.go{cursor:pointer}
.dsb-col{flex:none;width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:#76807b;cursor:pointer;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .12s,background .12s}
.dsb:hover .dsb-col,.dsb-col:focus-visible{opacity:1}.dsb-col:hover{background:#f1f4f2;color:#18221d}
.dsb-gl{font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#76807b;padding:14px 12px 6px}
.dsb-scroll>div+div>.dsb-gl{padding-top:24px}
.dsb-gd{height:1px;background:#e6ebe8;margin:10px 10px}
.dsb-it{display:flex;align-items:center;gap:12px;height:40px;padding:0 12px;border-radius:10px;color:#42504a;font-size:13.5px;font-weight:550;text-decoration:none;position:relative;white-space:nowrap;cursor:pointer;transition:background .12s,color .12s}
.dsb-it:hover{background:#f4f7f5;color:#18221d}
.dsb-it:focus-visible,.dsb-sub:focus-visible,.dsb-ft:focus-visible,.dsb-uc:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.dsb-it.on{background:#e4efe8;color:#1f5a3d;font-weight:700}
.dsb-it.on:hover{background:#dcebe2}
.dsb-it.on::before{content:'';position:absolute;left:0;top:7px;bottom:7px;width:3px;border-radius:0 3px 3px 0;background:#1f5a3d}
.dsb-ic{flex:none;width:20px;height:20px;display:flex;align-items:center;justify-content:center;position:relative}
.dsb-lb{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis}
.dsb-bd{flex:none;align-self:center;display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;box-sizing:border-box;font-size:11px;font-weight:700;border-radius:999px;padding:0 7px;line-height:1;background:#fbe5e2;color:#c0392b}
.dsb-bd.solid{background:#c0392b;color:#fff}
.dsb-sublist{display:flex;flex-direction:column;gap:1px;margin:2px 0 4px 32px;padding-left:10px;border-left:1px solid #e6ebe8}
.dsb-sub{display:block;padding:7px 10px;border-radius:8px;font-size:12.5px;color:#5d6762;text-decoration:none;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsb-sub:hover{background:#f4f7f5;color:#18221d}.dsb-sub.on{color:#1f5a3d;font-weight:650;background:#f0f6f2}
.dsb-bot{flex:none;padding:8px 12px 12px;border-top:1px solid #e6ebe8}
.dsb-ft{display:flex;align-items:center;gap:12px;height:38px;padding:0 12px;border:0;background:transparent;border-radius:10px;color:#42504a;font:inherit;font-size:13px;font-weight:550;cursor:pointer;width:100%;text-align:left}
.dsb-ft:hover{background:#f4f7f5}
.dsb-ft+div{margin-top:8px;padding-top:8px;border-top:1px solid #eef1ef}
.dsb-uc{display:flex;align-items:center;gap:10px;margin-top:0;padding:8px 10px;border-radius:12px;background:#f4f7f5;width:100%;border:0;font:inherit;cursor:pointer;text-align:left;position:relative}
.dsb-av{flex:none;width:32px;height:32px;border-radius:50%;background:#1f5a3d;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;overflow:hidden}.dsb-av img{width:100%;height:100%;object-fit:cover}
.dsb-un{min-width:0;flex:1}.dsb-un b{display:block;font-size:13px;color:#18221d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dsb-un span{display:block;font-size:11px;color:#76807b}
.dsb-dots{flex:none;color:#76807b;font-size:16px;line-height:1}
.dsb-menu{position:absolute;left:12px;right:12px;bottom:calc(100% + 6px);background:#fff;border:1px solid #e6ebe8;border-radius:12px;box-shadow:0 10px 28px rgba(15,42,29,.14);padding:6px;z-index:600}
.dsb-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;font:inherit;font-size:13px;padding:8px 10px;border-radius:8px;cursor:pointer;color:#18221d}.dsb-menu button:hover{background:#f4f7f5}
.dsb-rz{position:absolute;top:0;right:-3px;width:6px;height:100%;cursor:col-resize;z-index:5;background:transparent}
.dsb-rz:hover,.dsb-rz:focus-visible,.dsb-rz.drag{background:linear-gradient(90deg,transparent 2px,rgba(31,90,61,.35) 2px,rgba(31,90,61,.35) 4px,transparent 4px);outline:none}
.dsb.rail .dsb-scroll{padding:0 10px}
.dsb.rail .dsb-brand{flex-direction:column;align-items:center;gap:8px;padding:14px 0 10px}
.dsb.rail .dsb-lb,.dsb.rail .dsb-un,.dsb.rail .dsb-dots,.dsb.rail .dsb-ftl{display:none}
.dsb.rail .dsb-it,.dsb.rail .dsb-ft{justify-content:center;padding:0}
.dsb.rail .dsb-it.on::before{left:-10px;top:8px;bottom:8px}
.dsb.rail .dsb-bd{align-self:auto}
.dsb.rail .dsb-gl{height:1px;padding:0;margin:10px 12px;background:#e6ebe8;font-size:0}
.dsb.rail .dsb-bd{min-width:0;display:block;position:absolute;top:-3px;right:-4px;width:9px;height:9px;padding:0;font-size:0;line-height:0;background:#c0392b;border:2px solid #fff;box-sizing:content-box}
.dsb.rail .dsb-uc{justify-content:center;padding:6px 0;background:transparent}
.dsb.rail .dsb-col{opacity:1}
.dsb-fly{position:fixed;z-index:700;background:#fff;border:1px solid #e6ebe8;border-radius:12px;box-shadow:0 10px 28px rgba(15,42,29,.16);padding:6px;min-width:190px}
.dsb-fly .t{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#76807b;padding:6px 10px}
.dsb-tip{position:fixed;z-index:700;background:#18221d;color:#fff;font-size:12px;font-weight:600;padding:5px 9px;border-radius:7px;pointer-events:none;white-space:nowrap}
`

const Chevron = ({ rail }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ transform: rail ? 'rotate(180deg)' : 'none' }}>
    <path d="M9.5 3.5 5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export default function DesktopSidebar({ groups, icons, width, rail, setWidth, resetWidth, toggleRail, brand, profile, onProfile, onFeedback, onSignOut, onUseOldLayout }) {
  const [fly, setFly] = useState(null) // { id, top } rail flyout or tooltip
  const [drag, setDrag] = useState(false)
  const [menu, setMenu] = useState(false)
  const flyTimer = useRef(null)
  const menuRef = useRef(null)

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { setFly(null); setMenu(false) } }
    const onDown = e => { if (menu && menuRef.current && !menuRef.current.contains(e.target)) setMenu(false) }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [menu])

  // The sidebar's width is also a CSS variable (--sb) that other fixed elements read.
  useEffect(() => {
    const root = document.documentElement
    const prev = root.style.getPropertyValue('--sb')
    root.style.setProperty('--sb', `${width}px`)
    return () => { if (prev) root.style.setProperty('--sb', prev); else root.style.removeProperty('--sb') }
  }, [width])

  const startDrag = e => {
    if (rail) return
    e.preventDefault()
    setDrag(true)
    const left = e.currentTarget.parentElement.getBoundingClientRect().left
    const move = ev => setWidth(ev.clientX - left)
    const up = () => { setDrag(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const onRzKey = e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); setWidth(width - 10) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setWidth(width + 10) }
    else if (e.key === 'Home' || e.key === 'Enter') { e.preventDefault(); resetWidth() }
  }

  // A plain click goes through the app's router; Ctrl/⌘/Shift/middle click is left to the browser (new tab).
  const click = (e, fn) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    setFly(null)
    fn()
  }
  const showFly = (e, it) => {
    if (!rail) return
    clearTimeout(flyTimer.current)
    setFly({ id: it.id, top: e.currentTarget.getBoundingClientRect().top })
  }
  const hideFly = () => { clearTimeout(flyTimer.current); flyTimer.current = setTimeout(() => setFly(null), 160) }
  const keepFly = () => clearTimeout(flyTimer.current)

  const all = groups.flatMap(g => g.items)
  const home = all.find(i => i.id === 'overview') // present only when the person may open Overview (navModel applies the access rules)
  const flyItem = fly && all.find(i => i.id === fly.id)
  const initials = (profile?.name || profile?.email || '?').trim().charAt(0).toUpperCase()

  return (
    <nav className={`dsb${rail ? ' rail' : ''}`} style={{ width }} aria-label="Main">
      <style>{CSS}</style>
      <div className="dsb-brand">
        <span className={`dsb-bm${home ? ' go' : ''}`} onClick={() => home && home.onSelect()} title={home ? 'Go to Overview' : undefined}>{brand}</span>
        <button type="button" className={`dsb-home${home ? ' go' : ''}`} onClick={() => home && home.onSelect()} title={home ? 'Go to Overview' : undefined} aria-label="Frido Navigator" tabIndex={home ? 0 : -1}>
          <FridoNavigatorLogo height={40} />
        </button>
        <button type="button" className="dsb-col" onClick={toggleRail} aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'} title={rail ? 'Expand sidebar (Ctrl/⌘ B)' : 'Collapse sidebar (Ctrl/⌘ B)'}><Chevron rail={rail} /></button>
      </div>
      <div className="dsb-scroll">
        {groups.map((g, gi) => (
          <div key={g.label}>
            <div className="dsb-gl">{g.label}</div>
            {g.items.map(it => {
              const Icon = icons[it.id]
              const showSubs = !rail && it.active && it.subs.length > 1
              return (
                <div key={it.id}>
                  <a href={it.href} className={`dsb-it${it.active ? ' on' : ''}`} aria-current={it.active ? 'page' : undefined}
                    onClick={e => click(e, it.onSelect)}
                    onMouseEnter={e => showFly(e, it)} onMouseLeave={hideFly}
                    onFocus={e => showFly(e, it)} onBlur={hideFly}>
                    <span className="dsb-ic">{Icon && <Icon size={20} weight={it.active ? 'fill' : 'regular'} />}{rail && it.badge && <span className="dsb-bd">{it.badge.text}</span>}</span>
                    <span className="dsb-lb">{it.label}</span>
                    {!rail && it.badge && <span className={`dsb-bd${it.badge.solid ? ' solid' : ''}`}>{it.badge.text}</span>}
                  </a>
                  {showSubs && (
                    <div className="dsb-sublist">
                      {it.subs.map(s => <a key={s.id} href={s.href} className={`dsb-sub${s.active ? ' on' : ''}`} onClick={e => click(e, s.onSelect)}>{s.label}</a>)}
                    </div>
                  )}
                </div>
              )
            })}
            {gi < groups.length - 1 && rail && <div className="dsb-gd" style={{ display: 'none' }} />}
          </div>
        ))}
      </div>
      <div className="dsb-bot">
        <button type="button" className="dsb-ft" onClick={onFeedback} title={rail ? 'Give feedback' : undefined}>
          <span className="dsb-ic"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h11A1.5 1.5 0 0 1 17 4.5v8a1.5 1.5 0 0 1-1.5 1.5H8l-3.5 3v-3H4.5A1.5 1.5 0 0 1 3 12.5v-8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg></span>
          <span className="dsb-ftl">Give feedback</span>
        </button>
        <div style={{ position: 'relative' }} ref={menuRef}>
          {menu && (
            <div className="dsb-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setMenu(false); onProfile() }}>Profile</button>
              {onUseOldLayout && <button type="button" role="menuitem" onClick={() => { setMenu(false); onUseOldLayout() }}>Use old layout</button>}
              {onSignOut && <button type="button" role="menuitem" onClick={() => { setMenu(false); onSignOut() }}>Sign out</button>}
            </div>
          )}
          <button type="button" className="dsb-uc" onClick={() => setMenu(m => !m)} aria-haspopup="menu" aria-expanded={menu} title={rail ? (profile?.name || 'Account') : undefined}>
            <span className="dsb-av">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials}</span>
            <span className="dsb-un"><b>{profile?.name || 'You'}</b><span>{profile?.is_admin ? 'Admin' : 'Member'}</span></span>
            <span className="dsb-dots" aria-hidden="true">⋯</span>
          </button>
        </div>
      </div>
      {!rail && <div className={`dsb-rz${drag ? ' drag' : ''}`} role="separator" aria-orientation="vertical" aria-label="Resize sidebar" aria-valuemin={SB_MIN} aria-valuemax={SB_MAX} aria-valuenow={width} tabIndex={0}
        onPointerDown={startDrag} onDoubleClick={resetWidth} onKeyDown={onRzKey} title={`Drag to resize · double-click resets to ${SB_DEFAULT}px`} />}
      {rail && flyItem && (
        flyItem.subs.length > 1
          ? <div className="dsb-fly" style={{ left: width + 6, top: fly.top }} onMouseEnter={keepFly} onMouseLeave={hideFly} role="menu">
              <div className="t">{flyItem.label}</div>
              {flyItem.subs.map(s => <a key={s.id} href={s.href} className={`dsb-sub${s.active ? ' on' : ''}`} role="menuitem" onClick={e => click(e, s.onSelect)}>{s.label}</a>)}
            </div>
          : <div className="dsb-tip" style={{ left: width + 8, top: fly.top + 8 }}>{flyItem.label}</div>
      )}
    </nav>
  )
}
