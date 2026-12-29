// Frame pieces of the new P&L desktop layout: the right-hand controls of the channel strip (Filters — disabled in P1 — and Export),
// and the sub-view row (channel sub-views on the left, Planning tools on the right). Presentational only.
import { useEffect, useRef, useState } from 'react'

export const PNL_V2_CSS = `
.pv2-ctl{display:flex;align-items:center;gap:10px}
.pv2-ctl .pv2-btn{height:34px;padding:0 14px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;font-size:13px;font-weight:600;color:#18221d;display:inline-flex;align-items:center;gap:7px;cursor:pointer;font-family:var(--font)}
.pv2-ctl .pv2-btn:hover:not(:disabled){background:#f6f9f7}
.pv2-ctl .pv2-btn:disabled{opacity:.45;cursor:not-allowed}
.pv2-menu{position:absolute;top:40px;right:0;background:#fff;border:1px solid #e3e9e5;border-radius:12px;box-shadow:0 8px 24px rgba(24,34,29,.12);min-width:210px;padding:6px;z-index:60}
.pv2-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;padding:8px 10px;border-radius:8px;font-size:13px;font-weight:600;color:#18221d;cursor:pointer;font-family:var(--font)}
.pv2-menu button:hover{background:#f1f5f3}
.pv2-sr{display:flex;align-items:center;gap:6px;box-sizing:content-box;padding:8px var(--gut,24px) 0;min-height:40px;background:#eef2f0;border-bottom:1px solid #e3e9e5;flex:none}
.pv2-sr .tb{height:34px;padding:0 12px;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;font-size:13px;font-weight:600;color:#76807b;cursor:pointer;font-family:var(--font)}
.pv2-sr .tb:hover{color:#18221d}
.pv2-sr .tb[aria-pressed=true]{color:#1f5a3d;border-bottom-color:#1f5a3d;font-weight:700}
.pv2-sr .sp{flex:1 1 auto}
.pv2-sr .tl{height:30px;padding:0 12px;border:1px solid #cfd9d3;border-radius:999px;background:#fff;font-size:12.5px;font-weight:600;color:#1f5a3d;display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-family:var(--font)}
.pv2-sr .tl[aria-pressed=true]{background:#1f5a3d;color:#fff;border-color:#1f5a3d}
.pv2-ts{display:flex;align-items:center;gap:8px;padding:8px var(--gut,24px) 0}
.pv2-ts .bk{border:0;background:transparent;color:#1f5a3d;font-weight:700;font-size:13px;cursor:pointer;font-family:var(--font);padding:6px 0}
.pv2-ts .bk:hover{text-decoration:underline}.pv2-ts .sp{flex:1}
.pv2-ts .tt{height:32px;padding:0 14px;border:1px solid #e1e8e4;border-radius:999px;background:#fff;font-size:13px;font-weight:600;color:#18221d;cursor:pointer;font-family:var(--font)}
.pv2-ts .tt[aria-selected=true]{background:#1f5a3d;border-color:#1f5a3d;color:#fff}
.pv2-sr .tlh{font-size:11px;font-weight:700;color:#76807b;letter-spacing:.04em;text-transform:uppercase;margin-right:4px}
.pv2-sr .pb{height:26px;padding:0 10px;border:1px solid #cfd9d3;border-radius:999px;background:#fff;font-size:11.5px;font-weight:600;color:#18221d;cursor:pointer;font-family:var(--font)}
.pv2-sr .pb[aria-pressed=true]{background:#1f5a3d;color:#fff;border-color:#1f5a3d}
.pv2-sr .pdiv{width:1px;height:16px;background:#cfd9d3;margin:0 2px}
`

export function PnLStripControls({ exportItems, filtersNode = null }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [open])
  return (
    <div className="pv2-ctl">
      {filtersNode || (
        <button type="button" className="pv2-btn" disabled title="Filters for P&L come in the next step" aria-label="Filters (coming in the next step)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 5h18l-7 8v6l-4 2v-8z" /></svg>Filters
        </button>
      )}
      <div ref={ref} style={{ position: 'relative' }}>
        <button type="button" className="pv2-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>Export ▾</button>
        {open && (
          <div className="pv2-menu" role="menu">
            {exportItems.length === 0 && <div style={{ padding: '8px 10px', fontSize: 12.5, color: '#76807b' }}>Nothing to export on this tab</div>}
            {exportItems.map(it => <button key={it.label} type="button" role="menuitem" onClick={() => { setOpen(false); it.onClick() }}>{it.label}</button>)}
          </div>
        )}
      </div>
    </div>
  )
}

// opts: [{id,label,active,onPick}]; tools: [{id,label,active,onPick}]; extra (optional): [{id,label,active,onPick}]
// — a small pill-group rendered right after opts, for a drilldown within one opt (e.g. Stockist's
// Sayball / Ravi Shetty person toggle).
export function PnLSubRow({ opts, tools, extra }) {
  if (!opts?.length && !tools?.length) return null
  return (
    <div className="pv2-sr" role="tablist" aria-label="Sub-view">
      {opts?.map(o => <button key={o.id} type="button" role="tab" className="tb" aria-pressed={!!o.active} aria-selected={!!o.active} onClick={o.onPick}>{o.label}</button>)}
      <span className="sp" />
      {extra?.map(e => <button key={e.id} type="button" className="pb" aria-pressed={!!e.active} onClick={e.onPick}>{e.label}</button>)}
      {extra?.length > 0 && <span className="pdiv" />}
      {tools?.length > 0 && <span className="tlh">Planning tools</span>}
      {tools?.map(t => <button key={t.id} type="button" className="tl" aria-pressed={!!t.active} onClick={t.onPick}>{t.label}</button>)}
    </div>
  )
}
