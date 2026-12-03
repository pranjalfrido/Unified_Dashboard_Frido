import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { C } from '../utils.js'
import { download } from './productCostFmt.js'
import { useProgressive } from './usePcPage.js'

// Product Cost Analysis: the small shared pieces still used by the page (the laptop layout lives in pcDesk.jsx): the
// status tag, the right-side drawer and the gap list shown in it.
const muted = { fontSize: 12, color: C.t3 }
const T15 = { fontSize: 15, fontWeight: 700, color: C.t1 }

export function Tag({ tone = 'grey', children, title }) {
  const t = { grey: ['var(--hov)', C.t2], green: ['var(--G)', 'var(--Gt)'], blue: ['var(--B)', 'var(--Bt)'], amber: ['var(--A)', 'var(--At)'], red: ['var(--R)', 'var(--Rt)'] }[tone]
  return <span title={title} style={{ display: 'inline-block', fontSize: 11, fontWeight: 600, background: t[0], color: t[1], borderRadius: 5, padding: '1px 6px', whiteSpace: 'nowrap', lineHeight: 1.5 }}>{children}</span>
}

// Right-side drawer (about 40% wide). Esc or the backdrop closes it.
export function Drawer({ open, onClose, title, sub, children, width = '40%' }) {
  useEffect(() => {
    if (!open) return
    const k = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Detail'} style={{ position: 'fixed', inset: 0, zIndex: 600 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)' }} />
      <div className="pc-drawer" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width, minWidth: 520, maxWidth: '100vw', background: C.card, boxShadow: '-8px 0 32px rgba(0,0,0,.18)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '16px 20px', borderBottom: `1px solid ${C.border}` }}>
          <div style={{ minWidth: 0 }}><div style={{ ...T15, fontSize: 16 }}>{title}</div>{sub && <div style={{ ...muted, marginTop: 2 }}>{sub}</div>}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: `1px solid ${C.border}`, background: C.card, borderRadius: 8, padding: '4px 10px', cursor: 'pointer', color: C.t2, fontSize: 13 }}>✕</button>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px 32px', minWidth: 0 }}>{children}</div>
      </div>
    </div>, document.body)
}

// A gap list in the drawer: search, sort by any column, download. No pager: every row is in the list's own scroll box
// (sticky header), rendered progressively as it scrolls.
export function GapList({ list, cols, toRow, name }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ k: null, dir: 'desc' })
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    let r = s ? list.filter(x => Object.values(x).some(v => String(v ?? '').toLowerCase().includes(s))) : list
    if (sort.k) { const c = cols.find(x => x[0] === sort.k); const val = x => (c[4] ? c[4](x) : x[c[0]]); r = [...r].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1) }) }
    return r
  }, [list, q, sort, cols])
  const [shownN, onScroll] = useProgressive(rows.length, `${q}|${sort.k}|${sort.dir}|${list.length}`)
  const th = { position: 'sticky', top: 0, background: C.card, fontSize: 11.5, fontWeight: 700, color: C.t3, padding: '7px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'normal', cursor: 'pointer' }
  const td = { fontSize: 12.5, color: C.t1, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, verticalAlign: 'top', fontVariantNumeric: 'tabular-nums', whiteSpace: 'normal', overflowWrap: 'anywhere' }
  return (
    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search this list" style={{ flex: 1, fontSize: 12.5, padding: '6px 10px', border: `1px solid ${C.border2}`, borderRadius: 8, background: C.card, color: C.t1 }} />
        <button type="button" onClick={() => download(`gaps_${name}`, rows.map(toRow))} style={{ fontSize: 12.5, padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.border2}`, background: C.card, cursor: 'pointer', color: C.t1 }}>Download</button>
      </div>
      <div style={muted}>{rows.length.toLocaleString('en-IN')} rows</div>
      <div className="pc-gaplist-box" onScroll={onScroll} style={{ maxHeight: 'calc(100vh - 230px)', overflow: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{cols.map(c => <th key={c[0]} style={{ ...th, zIndex: 1, textAlign: c[3] ? 'right' : 'left' }} onClick={() => setSort(s => ({ k: c[0], dir: s.k === c[0] && s.dir === 'desc' ? 'asc' : 'desc' }))}>{c[1]}{sort.k === c[0] ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''}</th>)}</tr></thead>
        <tbody>{rows.slice(0, shownN).map((x, i) => <tr key={i}>{cols.map(c => <td key={c[0]} style={{ ...td, textAlign: c[3] ? 'right' : 'left', ...(c[3] ? { whiteSpace: 'nowrap', overflowWrap: 'normal' } : {}) }}>{c[2] ? c[2](x) : x[c[0]] ?? '—'}</td>)}</tr>)}</tbody>
      </table>
      </div>
    </div>
  )
}
