import { useEffect, useRef, useState } from 'react'
import { downloadCsv, downloadXlsx, readDomTable } from './exportTable.js'

// The one Export control for every detail / matrix table header (Round 4). Small ghost button; click opens CSV / Excel.
// Give it either get() -> { headers, rows } (built from the same data the table renders) or tableRef (a ref to the
// wrapper that holds the rendered <table>; what is on screen is what is exported). fileName: string or () => string (.csv).
export const EXPORT_CSS = `
.xp{position:relative;display:inline-flex;flex:none}
.xp>button.xpb{height:28px;padding:0 10px;border:1px solid #d6e3db;border-radius:8px;background:#fff;color:#1f5a3d;font:600 12px var(--font,inherit);cursor:pointer;display:inline-flex;align-items:center;gap:5px;line-height:1}
.xp>button.xpb:hover{background:#e6f0ea}.xp>button.xpb:disabled{opacity:.5;cursor:default}
.xp .xpm{position:fixed;z-index:300;min-width:120px;background:#fff;border:1px solid #d6e3db;border-radius:10px;box-shadow:0 6px 20px rgba(24,34,29,.12);padding:4px}
.xp .xpm button{display:block;width:100%;text-align:left;border:0;background:none;padding:6px 10px;border-radius:6px;font:500 12.5px var(--font,inherit);color:#18221d;cursor:pointer}
.xp .xpm button:hover{background:#f1f5f3}
`
export default function ExportButton({ get, tableRef, fileName, sheet = 'Export', xlsx = true, onlyFormat = null, label = 'Export', disabled = false }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const [at, setAt] = useState({ top: 0, right: 0 })
  const toggle = () => { const r = box.current?.getBoundingClientRect(); if (r) setAt({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) }); setOpen(o => !o) }
  useEffect(() => {
    if (!open) return
    const off = e => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  const grab = async () => {
    const t = get ? await get() : readDomTable(tableRef?.current?.querySelector?.('table') || tableRef?.current)
    const name = typeof fileName === 'function' ? fileName() : fileName
    return { ...t, fileName: name }
  }
  const run = async kind => {
    setOpen(false)
    const t = await grab(); if (!t.rows?.length && !t.headers?.length) return
    if (kind === 'xlsx') await downloadXlsx({ ...t, sheet }); else downloadCsv(t)
  }
  const menu = onlyFormat ? false : xlsx
  return (
    <span className="xp" ref={box}>
      <style>{EXPORT_CSS}</style>
      <button type="button" className="xpb" disabled={disabled} aria-haspopup={menu ? 'menu' : undefined} aria-expanded={menu ? open : undefined}
        title={onlyFormat === 'xlsx' ? 'Download what this table shows (Excel)' : menu ? 'Download what this table shows (CSV or Excel)' : 'Download what this table shows (CSV)'}
        onClick={() => (menu ? toggle() : run(onlyFormat || 'csv'))}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v8m0 0L5 7m3 3 3-3M3 13h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>{label}
      </button>
      {menu && open && <div className="xpm" role="menu" style={at}><button type="button" role="menuitem" onClick={() => run('csv')}>CSV</button><button type="button" role="menuitem" onClick={() => run('xlsx')}>Excel (.xlsx)</button></div>}
    </span>
  )
}
