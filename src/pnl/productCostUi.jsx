import { useState } from 'react'
import { C } from '../utils.js'
import { BASIS_COLORS, th, td, num } from './productCostFmt.js'

// Product Cost Analysis: small UI pieces shared by the Overall / Domestic and Import sub-tabs.


export function Section({ title, note, action, children, id, collapsible = false, defaultOpen = true, onOpen }) {
  const [open, setOpen] = useState(defaultOpen)
  const toggle = () => setOpen(o => { if (!o && onOpen) onOpen(); return !o })
  return (
    <section id={id} style={{ background: C.card, borderRadius: C.r.lg, boxShadow: C.sh1, padding: '16px 18px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: open ? 12 : 0 }}>
        <div style={{ minWidth: 0 }}>
          {collapsible
            ? <button type="button" onClick={toggle} aria-expanded={open} style={{ border: 'none', background: 'none', padding: 0, fontSize: 14, fontWeight: 700, color: C.t1, cursor: 'pointer', fontFamily: 'var(--font)' }}>{open ? '▾' : '▸'} {title}</button>
            : <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: C.t1 }}>{title}</h2>}
          {note && <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>{note}</div>}
        </div>
        {action}
      </div>
      {open && children}
    </section>
  )
}

export function Tile({ label, value, sub, delta, invert = false, onClick, partial }) {
  const good = delta == null ? null : invert ? delta < 0 : delta > 0
  return (
    <button type="button" onClick={onClick} disabled={!onClick} style={{ textAlign: 'left', background: C.card, border: `1px solid ${C.border}`, borderRadius: C.r.md, padding: '12px 14px', cursor: onClick ? 'pointer' : 'default', fontFamily: 'var(--font)', minWidth: 0, boxShadow: C.sh1 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: C.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
      {partial && <div style={{ fontSize: 12, fontWeight: 600, color: C.amber.tx }}>{partial}</div>}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
        <span style={{ fontSize: 20, fontWeight: 600, color: C.t1, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        {delta != null && Number.isFinite(delta) && <span style={{ fontSize: 12, fontWeight: 700, color: delta === 0 ? C.t3 : good ? C.green.tx : C.red.tx }}>{delta > 0 ? '▲' : delta < 0 ? '▼' : ''}{Math.abs(delta * 100).toFixed(1)}%</span>}
      </div>
      {sub && <div style={{ fontSize: 12, color: C.t3, marginTop: 2, whiteSpace: 'normal' }}>{sub}</div>}
    </button>
  )
}

export function Badge({ kind, children }) {
  const [bg, fg] = BASIS_COLORS[kind] || BASIS_COLORS.noBom
  return <span style={{ display: 'inline-block', fontSize: 12, fontWeight: 600, background: bg, color: fg, borderRadius: 999, padding: '1px 8px', whiteSpace: 'nowrap' }}>{children}</span>
}


export function SimpleTable({ cols, rows, max = 15, onRow }) {
  const [n, setN] = useState(max)
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{cols.map(c => <th key={c.k} style={{ ...th, cursor: 'default', textAlign: c.num ? 'right' : 'left' }}>{c.l}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, n).map((r, i) => <tr key={i} onClick={onRow ? () => onRow(r) : undefined} style={{ cursor: onRow ? 'pointer' : 'default' }}>{cols.map(c => <td key={c.k} style={c.num ? num : { ...td, whiteSpace: c.wrap ? 'normal' : 'nowrap' }}>{c.f ? c.f(r) : r[c.k]}</td>)}</tr>)}
          {!rows.length && <tr><td style={{ ...td, color: C.t3 }} colSpan={cols.length}>Nothing to show.</td></tr>}
        </tbody>
      </table>
      {rows.length > n && <button type="button" onClick={() => setN(x => x + 50)} style={{ marginTop: 8, fontSize: 12.5, border: `1px solid ${C.border}`, background: C.card, borderRadius: 8, padding: '6px 12px', cursor: 'pointer', color: C.t1 }}>Show more ({rows.length - n} left)</button>}
    </div>
  )
}

export function SortTh({ k: key, children, right, sort, setSort }) {
  return <th style={{ ...th, textAlign: right ? 'right' : 'left' }} onClick={() => setSort(s => ({ k: key, dir: s.k === key && s.dir === 'desc' ? 'asc' : 'desc' }))}>{children}{sort.k === key ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''}</th>
}

export const NotYet = ({ what }) => <div style={{ fontSize: 12.5, color: C.t3, padding: '10px 12px', border: `1px dashed ${C.border}`, borderRadius: 8 }}>{what}: not available yet.</div>

