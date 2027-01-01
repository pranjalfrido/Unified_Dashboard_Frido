import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ExportButton from './ExportButton.jsx'

// The ONE "View all / Show all N" surface for the desktop layout (Round 5 item 1). A card never grows: it keeps its top rows and a
// link that opens this centred modal with the whole list: title + count, search, sortable columns, sticky header, Export, and
// close on Esc / click outside / the x button.
//
//   <ViewAllModal title="..." sub="..." rows={rows} columns={[{ key, label, num, value(r), render(r), text(r), width }]}
//                 fileName="name" onClose={() => setOpen(false)} />
//
// column.value(r)  raw value used for sorting, searching and Export (default r[key]); a number sorts numerically.
// column.render(r) what the cell shows (default: the value, thousands-separated when it is a number).
// column.text(r)   text used for search and Export when it differs from value (default: value).
// Use `useViewAll()` from ./useViewAll.js for the open / close state (it also puts focus back on the opener).

const VIEW_ALL_CSS = `
.vam-ov{position:fixed;inset:0;z-index:1000;background:rgba(24,34,29,.42);display:flex;align-items:center;justify-content:center;padding:24px}
.vam{background:#fff;border-radius:16px;box-shadow:0 18px 60px rgba(24,34,29,.28);width:min(980px,94vw);max-height:min(82vh,760px);height:min(82vh,760px);display:flex;flex-direction:column;overflow:hidden;font-family:var(--font,inherit);color:#18221d}
.vam-h{display:flex;align-items:flex-start;gap:12px;padding:16px 20px 10px}
.vam-h h3{margin:0;font-size:16px;font-weight:700;line-height:1.3}
.vam-h .vam-n{font-weight:600;color:#76807b;font-size:13px;margin-left:6px;font-variant-numeric:tabular-nums}
.vam-h p{margin:3px 0 0;font-size:12px;color:#76807b;line-height:1.4}
.vam-x{margin-left:auto;flex:none;width:30px;height:30px;border-radius:8px;border:1px solid #e3e9e5;background:#fff;color:#4b534f;font-size:15px;line-height:1;cursor:pointer}
.vam-x:hover{background:#f1f4f2}
.vam-bar{display:flex;align-items:center;gap:10px;padding:4px 20px 12px}
.vam-bar input{flex:1;min-width:0;max-width:340px;height:30px;border:1px solid #d6e3db;border-radius:8px;padding:0 10px;font:500 12.5px var(--font,inherit);color:#18221d;background:#fff}
.vam-bar input:focus{outline:2px solid #1f5a3d;outline-offset:1px}
.vam-bar .vam-c{margin-left:auto;font-size:12px;color:#76807b;font-variant-numeric:tabular-nums}
.vam-b{flex:1;min-height:0;overflow:auto;border-top:1px solid #eef2ef}
.vam-b table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
.vam-b th{position:sticky;top:0;z-index:1;background:#f6f9f7;text-align:left;font-weight:600;font-size:11.5px;color:#4b534f;padding:0;border-bottom:1px solid #e3e9e5;white-space:nowrap}
.vam-b th button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:4px;width:100%;padding:9px 12px;cursor:pointer}
.vam-b th.r button{justify-content:flex-end}
.vam-b th button:hover{background:#eef3f0}
.vam-b th button:focus-visible{outline:2px solid #1f5a3d;outline-offset:-2px}
.vam-b th .ar{font-size:10px;color:#1f5a3d;width:8px}
.vam-b td{padding:8px 12px;border-bottom:1px solid #f0f3f1;vertical-align:middle;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vam-b td.r{text-align:right;font-variant-numeric:tabular-nums}
.vam-b tbody tr:hover td{background:#fafcfb}
.vam-b tbody tr.clk{cursor:pointer}
.vam-e{padding:36px 12px;text-align:center;color:#76807b;font-size:12.5px}
.vam-f{display:flex;align-items:center;gap:10px;padding:10px 20px;border-top:1px solid #eef2ef;font-size:12px;color:#76807b}
.vam-f .vam-sp{margin-left:auto}
`

const num = v => typeof v === 'number' && Number.isFinite(v)
const fmtCell = v => (num(v) ? v.toLocaleString('en-IN') : v == null || v === '' ? '' : String(v))
const cmp = (a, b) => {
  const ea = a == null || a === '', eb = b == null || b === ''
  if (ea && eb) return 0; if (ea) return 1; if (eb) return -1
  if (num(a) && num(b)) return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

export default function ViewAllModal({ title, sub, noun = 'items', rows, columns, fileName, sheet, onClose, defaultSort = null, rowKey, note, onRowClick, exportGet: exportGetOverride = null, exportLabel, exportOnlyFormat = null }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(defaultSort)   // { key, dir: 1 | -1 } | null = the order the rows came in
  const box = useRef(null), closeBtn = useRef(null)
  const val = (c, r) => (c.value ? c.value(r) : r[c.key])
  const txt = (c, r) => { const v = c.text ? c.text(r) : val(c, r); return v == null ? '' : String(v) }

  useEffect(() => {
    closeBtn.current?.focus({ preventScroll: true })
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      else if (e.key === 'Tab' && box.current) {   // keep Tab inside the dialog
        const f = [...box.current.querySelectorAll('button:not([disabled]),input,[href],[tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent !== null)
        if (!f.length) return
        const first = f[0], last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey, true)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey, true); document.body.style.overflow = prev }
  }, [onClose])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    let out = s ? rows.filter(r => columns.some(c => txt(c, r).toLowerCase().includes(s))) : rows
    if (sort) { const c = columns.find(x => x.key === sort.key); if (c) out = [...out].sort((a, b) => sort.dir * cmp(val(c, a), val(c, b))) }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns, q, sort])

  const clickSort = c => setSort(s => (s && s.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: c.num ? -1 : 1 }))
  const defaultExportGet = () => ({ headers: columns.map(c => c.label), rows: shown.map(r => columns.map(c => (c.text ? c.text(r) : val(c, r)) ?? '')) })
  const exportGet = exportGetOverride || defaultExportGet
  const count = rows.length
  return createPortal(
    <div className="vam-ov" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <style>{VIEW_ALL_CSS}</style>
      <div className="vam" ref={box} role="dialog" aria-modal="true" aria-label={title}>
        <div className="vam-h">
          <div><h3>{title}<span className="vam-n">{count.toLocaleString('en-IN')}</span></h3>{sub && <p>{sub}</p>}</div>
          <button type="button" className="vam-x" ref={closeBtn} aria-label="Close" title="Close (Esc)" onClick={onClose}>✕</button>
        </div>
        <div className="vam-bar">
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${noun}`} aria-label={`Search ${noun}`} />
          <span className="vam-c" aria-live="polite">{q.trim() ? `${shown.length.toLocaleString('en-IN')} of ${count.toLocaleString('en-IN')}` : `${count.toLocaleString('en-IN')} ${noun}`}</span>
          <ExportButton disabled={!shown.length} fileName={fileName || title} sheet={sheet || title} get={exportGet} label={exportLabel} onlyFormat={exportOnlyFormat} />
        </div>
        <div className="vam-b">
          <table>
            <thead><tr>{columns.map(c => {
              const on = sort && sort.key === c.key
              return <th key={c.key} className={c.num ? 'r' : ''} style={c.width ? { width: c.width } : undefined} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => clickSort(c)} title={`Sort by ${c.label}`}>{c.label}<span className="ar" aria-hidden="true">{on ? (sort.dir === 1 ? '▲' : '▼') : ''}</span></button></th>
            })}</tr></thead>
            <tbody>
              {shown.map((r, i) => <tr key={rowKey ? rowKey(r, i) : i} className={onRowClick ? 'clk' : undefined} tabIndex={onRowClick ? 0 : undefined} onClick={onRowClick ? () => onRowClick(r) : undefined} onKeyDown={onRowClick ? e => { if (e.key === 'Enter') onRowClick(r) } : undefined}>{columns.map(c => {
                const v = val(c, r); const shownCell = c.render ? c.render(r) : fmtCell(v)
                return <td key={c.key} className={c.num ? 'r' : ''} title={typeof shownCell === 'string' ? shownCell : undefined}>{shownCell}</td>
              })}</tr>)}
            </tbody>
          </table>
          {!shown.length && <div className="vam-e">{q.trim() ? `Nothing matches “${q.trim()}”.` : 'Nothing to show.'}</div>}
        </div>
        {note && <div className="vam-f"><span>{note}</span></div>}
      </div>
    </div>, document.body)
}
