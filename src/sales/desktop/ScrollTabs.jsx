import { useEffect, useRef, useState } from 'react'
import { ChipSlotCtx } from '../../shell/filterKit.js'

// Sales channel strip for the new desktop layout (DESKTOP_DESIGN_SYSTEM.md §1c): rounded pills with logo + name only (no numbers),
// the selected pill filled green, Filters and Export at the right end of the same row. The pills scroll sideways with a soft fade
// when they do not fit (1024–1366 px), and the active pill is kept in view.
const CSS = `
.st2-strip{display:flex;align-items:center;gap:12px;box-sizing:content-box;height:40px;padding:8px var(--gut,24px) 0;background:#eef2f0;flex:none;position:relative;z-index:20}
.st2-wrap{position:relative;flex:1 1 auto;min-width:0}
.st2-wrap::before,.st2-wrap::after{content:'';position:absolute;top:0;bottom:0;width:30px;pointer-events:none;z-index:2;opacity:0;transition:opacity .15s}
.st2-wrap::before{left:0;background:linear-gradient(90deg,#eef2f0,rgba(238,242,240,0))}
.st2-wrap::after{right:0;background:linear-gradient(270deg,#eef2f0,rgba(238,242,240,0))}
.st2-wrap.more-l::before,.st2-wrap.more-r::after{opacity:1}
.st2-wrap .sales-tabs.st2{height:auto;background:transparent;border:0;padding:2px 0;gap:8px;overflow-x:auto;scrollbar-width:none;position:static;display:flex;align-items:center}
.st2-wrap .sales-tabs.st2::-webkit-scrollbar{display:none}
.st2 .stab{flex:0 0 auto;height:34px;padding:0 14px;gap:7px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;font-size:13px;font-weight:600;color:#18221d;display:inline-flex;align-items:center}
.st2 .stab+.stab::before{display:none}.st2 .stab.active::after{display:none}
.st2 .stab:hover{background:#f6f9f7}
.st2 .stab.active{background:#1f5a3d;border-color:#1f5a3d;color:#fff;font-weight:700}
.st2-ctl{display:flex;align-items:center;gap:10px;flex:none}.st2-ctl .rc2{flex-direction:row-reverse}
.st2-ctl .tool-btn,.st2-ctl button{font-family:var(--font)}
`

export { CSS as SCROLLTABS_CSS }

export default function ScrollTabs({ children, activeKey, right }) {
  const ref = useRef(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  const [chipSlot, setChipSlot] = useState(null)   // applied-filter chips (FilterDrawer) render here, under the tabs
  const measure = () => {
    const el = ref.current; if (!el) return
    setEdge({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 })
  }
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  useEffect(() => {
    const el = ref.current; if (!el) return
    const a = el.querySelector('.stab.active')
    if (a) { const l = a.offsetLeft, r = l + a.offsetWidth; if (l < el.scrollLeft + 40) el.scrollLeft = Math.max(0, l - 40); else if (r > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = r - el.clientWidth + 40 }
    measure()
  }, [activeKey])
  return (
    <>
    <div className="st2-strip">
      <style>{CSS}</style>
      <div className={`st2-wrap${edge.l ? ' more-l' : ''}${edge.r ? ' more-r' : ''}`}>
        <div className="sales-tabs st2" ref={ref} onScroll={measure} role="tablist">{children}</div>
      </div>
      {right && <div className="st2-ctl"><ChipSlotCtx.Provider value={chipSlot}>{right}</ChipSlotCtx.Provider></div>}
    </div>
    <div className="fd-chips" ref={setChipSlot} />
    </>
  )
}
