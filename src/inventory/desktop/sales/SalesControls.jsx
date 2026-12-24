// Tab-bar controls for Sales & allocation (new layout): date range + compare, and the Filters popover.
import { useEffect, useRef, useState } from 'react'
import { rangeLabel } from './salesModel.js'

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function presets(today = new Date()) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const back = n => { const d = new Date(t); d.setDate(d.getDate() - n); return d }
  const mtdEnd = back(1)
  return [
    { label: 'Today', r: { start: iso(t), end: iso(t) } },
    { label: 'Yesterday', r: { start: iso(back(1)), end: iso(back(1)) } },
    { label: 'Last 7 days', r: { start: iso(back(6)), end: iso(t) } },
    { label: 'Last 15 days', r: { start: iso(back(14)), end: iso(t) } },
    { label: 'Last 30 days', r: { start: iso(back(29)), end: iso(t) } },
    ...(t.getDate() > 1 ? [{ label: 'MTD', r: { start: iso(new Date(t.getFullYear(), t.getMonth(), 1)), end: iso(mtdEnd) } }] : []),
    { label: 'Last month', r: { start: iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), end: iso(new Date(t.getFullYear(), t.getMonth(), 0)) } },
    { label: 'Last 90 days', r: { start: iso(back(89)), end: iso(t) } },
  ]
}

function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [open])
  return [open, setOpen, ref]
}

// "5 – 11 Dec vs 28 Nov – 4 Dec" button; the popover has the presets, a custom range and "Compare to the previous period".
export function SalesRangeControl({ dates, setDates, compare, setCompare, prevRange, hideCompare = false }) {
  const [open, setOpen, ref] = usePopover()
  const list = presets()
  const active = list.find(p => p.r.start === dates?.start && p.r.end === dates?.end)
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="iv-dp" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        {rangeLabel(dates?.start, dates?.end)}{compare && prevRange ? <em>vs {rangeLabel(prevRange.start, prevRange.end)}</em> : null}
      </button>
      {open && (
        <div className="iv-pop" role="dialog" aria-label="Date range">
          <b>Date range</b>
          <div className="iv-pre">{list.map(p => <button key={p.label} type="button" className={active?.label === p.label ? 'on' : ''} onClick={() => { setDates(f => ({ ...f, ...p.r })); setOpen(false) }}>{p.label}</button>)}</div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" aria-label="From" value={dates?.start || ''} onChange={e => e.target.value && setDates(f => ({ ...f, start: e.target.value }))} />
            <span className="iv-mu">→</span>
            <input type="date" aria-label="To" value={dates?.end || ''} onChange={e => e.target.value && setDates(f => ({ ...f, end: e.target.value }))} />
          </div>
          {!hideCompare && <label className="ck"><input type="checkbox" checked={!!compare} onChange={e => setCompare(e.target.checked)} />Compare to the previous period of the same length</label>}
        </div>
      )}
    </div>
  )
}

// Filters button + popover. `children` is the existing filter panel (the same one the phone view uses).
export function FiltersButton({ count = 0, children }) {
  const [open, setOpen, ref] = usePopover()
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="iv-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>Filters{count > 0 && <span className="iv-fcount">{count}</span>}
      </button>
      {open && <div className="iv-pop iv-fpop" role="dialog" aria-label="Filters">{children}</div>}
    </div>
  )
}
