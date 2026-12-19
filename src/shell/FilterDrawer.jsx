import { useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChipSlotCtx, InlineFlyoutCtx } from './filterKit.js'

// The ONE Filters panel of the new desktop layout (preview round 2, A8): a button in the strip, a right-hand drawer with a header,
// a scrolling body and a sticky footer ("Clear all" / "Apply"), and the applied filters as removable chips under the page tabs.
//   <FilterDrawer count chips onClear>{the page's own filter controls}</FilterDrawer>
// - chips: [{ key, label, onRemove }] (label like "Category: Footwear"). They render into the slot ScrollTabs leaves under the tab
//   strip (ChipSlotCtx); pages without ScrollTabs put <FilterChipsRow> inside a <div className="fd-chips"> themselves.
// - Dropdowns written for floating flyouts read useInlineFlyout(): inside the drawer they expand in place instead (never clipped).
// - Filters apply as they are picked (as before); "Apply" first commits any dropdown still open ([data-fd-apply]) and closes.
const FILTER_DRAWER_CSS = `
.fd-btn{height:34px;padding:0 14px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;font-size:13px;font-weight:600;color:#18221d;display:inline-flex;align-items:center;gap:7px;cursor:pointer;font-family:var(--font);white-space:nowrap}
.fd-btn:hover{background:#f3f7f5}.fd-btn.on{border-color:#1f5a3d}.fd-btn:disabled{opacity:.55;cursor:default}
.fd-btn .n{background:#1f5a3d;color:#fff;border-radius:10px;font-size:11px;font-weight:700;padding:1px 7px;min-width:18px;text-align:center}
.fd-scrim{position:fixed;inset:0;background:rgba(24,34,29,.22);z-index:1190}
.fd-panel{position:fixed;top:0;right:0;bottom:0;width:380px;max-width:94vw;background:#fff;z-index:1200;display:flex;flex-direction:column;box-shadow:-12px 0 36px rgba(24,34,29,.18);border-left:1px solid #e1e8e4;font-family:var(--font);color:#18221d}
.fd-hd{display:flex;align-items:center;gap:10px;padding:16px 18px;border-bottom:1px solid #e6ebe8;flex:none}
.fd-hd h2{margin:0;font-size:16px;font-weight:700;letter-spacing:-.01em;flex:1}
.fd-hd .c{font-size:12px;color:#76807b;font-weight:600}
.fd-x{width:32px;height:32px;border:1px solid #e1e8e4;border-radius:9px;background:#fff;color:#5d6762;cursor:pointer;font-size:16px;line-height:1;padding:0}
.fd-x:hover{background:#f3f7f5}
.fd-body{flex:1;min-height:0;overflow-y:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.fd-body>div,.fd-body>section,.fd-body>label{width:100%!important;max-width:none!important;min-width:0!important;margin:0!important;box-shadow:none!important;box-sizing:border-box}
.fd-body>div[style*="overflow"]{overflow:visible!important;height:auto!important;flex:none!important;background:transparent!important;padding:0!important;border-radius:0!important}
.fd-body>label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#18221d}
.fd-body>label select{width:100%;font:inherit;font-size:13px;font-weight:500;padding:8px 10px;border:1px solid #d6e3db;border-radius:10px;background:#fff;color:#18221d}
.fd-body .fsel{max-width:none!important;min-width:0!important;width:100%!important;box-sizing:border-box}
.fd-body .fclr,.fd-body .fd-dup{display:none!important}
.fd-cnt{display:none}.fd-body .fd-cnt{display:block;padding:6px 12px 2px;font-size:11.5px;font-weight:600;color:#76807b}
.fd-body .fd-fly{position:static!important;width:100%!important;max-width:none!important;margin-top:6px;box-shadow:none!important;border:1px solid #d6e3db!important;border-radius:10px!important}
.fd-ft{display:flex;gap:10px;padding:14px 18px;border-top:1px solid #e6ebe8;background:#fff;flex:none}
.fd-ft button{flex:1;height:38px;border-radius:10px;font:600 13px var(--font);cursor:pointer}
.fd-clr{border:1px solid #d6e3db;background:#fff;color:#18221d}.fd-clr:disabled{opacity:.45;cursor:default}
.fd-app{border:1px solid #1f5a3d;background:#1f5a3d;color:#fff}
.fd-panel [data-fd-apply]{background:#1f5a3d!important;color:#fff!important;border-radius:8px}
.fd-chips{padding:8px var(--gut,24px) 0;background:#eef2f0;flex:none}
.fd-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.fd-chips:empty{display:none}
.fd-chip{display:inline-flex;align-items:center;gap:6px;max-width:280px;height:26px;padding:0 6px 0 11px;border:1px solid #cfe0d6;border-radius:999px;background:#e6f0ea;color:#1f5a3d;font:600 12px var(--font);cursor:pointer}
.fd-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fd-chip i{font-style:normal;width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;line-height:1;color:#1f5a3d}
.fd-chip:hover i{background:#1f5a3d;color:#fff}
.fd-row .fd-all{border:0;background:none;color:#5d6762;font:600 12px var(--font);text-decoration:underline;cursor:pointer;padding:0 6px}
`

export function FilterChipsRow({ chips, onClear }) {
  if (!chips?.length) return null
  return (
    <div className="fd-row" role="group" aria-label="Applied filters">
      {chips.map(c => <button key={c.key} type="button" className="fd-chip" title={`Remove ${c.label}`} onClick={c.onRemove}><span>{c.label}</span><i aria-hidden="true">×</i></button>)}
      {onClear && chips.length > 1 && <button type="button" className="fd-all" onClick={onClear}>Clear all</button>}
    </div>
  )
}

export default function FilterDrawer({ count = 0, chips = null, onClear, onApply, title = 'Filters', children, label = 'Filters', disabled = false, hint = null, buttonTitle }) {
  const [open, setOpen] = useState(false)
  const body = useRef(null)
  const slot = useContext(ChipSlotCtx)
  useEffect(() => {
    if (!open) return undefined
    const k = e => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])
  // a dropdown that expands inside the drawer is scrolled fully into view (the body scrolls, the footer stays put)
  useEffect(() => {
    const el = body.current
    if (!open || !el || typeof MutationObserver === 'undefined') return undefined
    const mo = new MutationObserver(list => {
      for (const m of list) for (const n of m.addedNodes) {
        const fly = n.nodeType === 1 ? (n.classList?.contains('fd-fly') ? n : n.querySelector?.('.fd-fly')) : null
        if (fly) requestAnimationFrame(() => fly.scrollIntoView({ block: 'nearest' }))
      }
    })
    mo.observe(el, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [open])
  const commit = () => body.current?.querySelectorAll('[data-fd-apply]').forEach(b => b.click())
  const apply = () => { commit(); onApply?.(); setOpen(false) }
  const chipRow = chips?.length && slot ? createPortal(<FilterChipsRow chips={chips} onClear={onClear} />, slot) : null
  return (
    <>
      <style>{FILTER_DRAWER_CSS}</style>
      <button type="button" className={`fd-btn${count ? ' on' : ''}`} disabled={disabled} title={buttonTitle} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z" /></svg>
        {label}{count > 0 && <span className="n">{count}</span>}
      </button>
      {chipRow}
      {open && createPortal(
        <>
          <div className="fd-scrim" onMouseDown={() => setOpen(false)} />
          <aside className="fd-panel" role="dialog" aria-label={title}>
            <div className="fd-hd"><h2>{title}</h2>{count > 0 && <span className="c">{count} applied</span>}<button type="button" className="fd-x" aria-label="Close filters" onClick={() => setOpen(false)}>×</button></div>
            <div className="fd-body" ref={body}><InlineFlyoutCtx.Provider value>{children}</InlineFlyoutCtx.Provider>{hint}</div>
            <div className="fd-ft">
              <button type="button" className="fd-clr" disabled={!onClear || !(count || chips?.length)} onClick={() => onClear?.()}>Clear all</button>
              <button type="button" className="fd-app" onMouseDown={e => { e.stopPropagation(); commit() }} onClick={apply}>Apply</button>
            </div>
          </aside>
        </>, document.body)}
    </>
  )
}
