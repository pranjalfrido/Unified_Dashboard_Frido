import { useEffect, useRef, useState } from 'react'

// Sales channel tab bar for the new desktop layout: one row that scrolls sideways when the tabs do not
// fit (1280 / 1366 px), with a soft fade on the edge that has more tabs and the active tab kept in view.
const CSS = `
.sales-tabs.st2{overflow-x:auto;scrollbar-width:none;padding:0 24px;position:relative;gap:2px;background:#fff;border-bottom:1px solid #e1e8e4}
.sales-tabs.st2::-webkit-scrollbar{display:none}
.sales-tabs.st2 .stab{flex:0 0 auto;padding:0 14px;font-size:12.5px}
.sales-tabs.st2 .stab.active::after{left:14px;right:14px}
.st2-wrap{position:relative;flex:none}
.st2-wrap::before,.st2-wrap::after{content:'';position:absolute;top:0;bottom:0;width:36px;pointer-events:none;z-index:25;opacity:0;transition:opacity .15s}
.st2-wrap::before{left:0;background:linear-gradient(90deg,#fff,rgba(255,255,255,0))}
.st2-wrap::after{right:0;background:linear-gradient(270deg,#fff,rgba(255,255,255,0))}
.st2-wrap.more-l::before,.st2-wrap.more-r::after{opacity:1}
`

export default function ScrollTabs({ children, activeKey }) {
  const ref = useRef(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  const measure = () => {
    const el = ref.current; if (!el) return
    setEdge({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 })
  }
  useEffect(() => {
    measure()
    const on = () => measure()
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  useEffect(() => {
    const el = ref.current; if (!el) return
    const a = el.querySelector('.stab.active')
    if (a) { const l = a.offsetLeft, r = l + a.offsetWidth; if (l < el.scrollLeft + 40) el.scrollLeft = Math.max(0, l - 40); else if (r > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = r - el.clientWidth + 40 }
    measure()
  }, [activeKey])
  return (
    <div className={`st2-wrap${edge.l ? ' more-l' : ''}${edge.r ? ' more-r' : ''}`}>
      <style>{CSS}</style>
      <div className="sales-tabs st2" ref={ref} onScroll={measure} role="tablist">{children}</div>
    </div>
  )
}
