/* eslint-disable react-refresh/only-export-components */
// Phone-only building blocks shared by Summary / Order planner / Critical / Supply vs demand / Slow & dead (r8 round).
// Product CARDS (name, meta line, status chip, 3 key numbers) instead of tables; option sheets; "Show more" lists. Laptop never renders these.
import { useEffect, useRef, useState } from 'react'
import { Sheet, StatusPill } from './kit.jsx'

// 3 key numbers in tinted boxes. boxes = [[label, value, tone?], ...]; tone 'bad' colours the value red.
export function KeyBoxes({ boxes }) {
  return (
    <div className="dp-kb">
      {boxes.map(([l, v, tone]) => <div key={l} className="dp-kbx"><span className="l">{l}</span><b className={tone === 'bad' ? 'dp-bad' : ''}>{v}</b></div>)}
    </div>
  )
}

// One product / SKU card. Tap anywhere opens the product page (onOpen). `chip` = status node, `meta` = one line under the name, `extra` = optional node.
export function ProductCard({ name, meta, chip, boxes, onOpen, extra, label }) {
  return (
    <div className="dp-pc" role="button" tabIndex={0} aria-label={label || `Open ${name}`} onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter') onOpen?.() }}>
      <div className="dp-pc-h">
        <div style={{ minWidth: 0 }}><div className="dp-pc-n">{name}</div>{meta && <div className="dp-pc-m">{meta}</div>}</div>
        <span className="dp-pc-c">{chip}<span className="dp-pc-go" aria-hidden>›</span></span>
      </div>
      {boxes && <KeyBoxes boxes={boxes} />}
      {extra}
    </div>
  )
}

export const StatusChip = ({ status }) => <StatusPill status={status} />

// List of cards, first `limit` shown, then "Show more (N)". `empty` text when nothing.
export function CardList({ rows, render, limit = 30, empty = 'Nothing here.', keyOf }) {
  const [more, setMore] = useState(limit)
  if (!rows.length) return <div className="dp-mut" style={{ padding: '14px 0' }}>{empty}</div>
  return (
    <div className="dp-pcs">
      {rows.slice(0, more).map((r, i) => <div key={keyOf ? keyOf(r, i) : i}>{render(r, i)}</div>)}
      {rows.length > more && <button type="button" className="dp-btn dp-more" onClick={() => setMore(m => m + limit)}>Show more ({rows.length - more})</button>}
    </div>
  )
}

// Bottom sheet with a radio-style option list. options = [[value, label], ...]. Picking one calls onPick(value) and closes.
// stayOpen(v) = true keeps the sheet open after that pick (r29: 'Custom' needs its rate typed in the same sheet)
export function OptionSheet({ open, onClose, title, value, options, onPick, children, stayOpen = null }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="dp-opts" role="radiogroup" aria-label={title}>
        {options.map(([v, l]) => (
          <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={`dp-opt${value === v ? ' on' : ''}`} onClick={() => { onPick(v); if (!stayOpen || !stayOpen(v)) onClose() }}>
            <span>{l}</span><i aria-hidden />
          </button>
        ))}
      </div>
      {children}
    </Sheet>
  )
}

// Settings field: label above value, ▾ at the right; tapping opens its sheet (the caller owns that).
export function Field({ label, value, onClick, info }) {
  return (
    <button type="button" className="dp-fld" onClick={onClick} aria-haspopup="dialog" aria-label={`${label}: ${value}`}>
      <span className="l">{label}{info && <span className="dp-fi" aria-hidden>ⓘ</span>}</span><b>{value}</b><i aria-hidden>▾</i>
    </button>
  )
}

// Registers a tab's CSV export for the phone "⋯ > Export this tab (CSV)" item. Latest fn is always used; registers once per mount.
export function useRegisterExport(d, phone, tabId, fn) {
  const fnRef = useRef(fn)
  const dRef = useRef(d)
  useEffect(() => { fnRef.current = fn; dRef.current = d })
  useEffect(() => {
    if (!phone) return undefined
    const off = dRef.current?.registerExport?.(tabId, () => fnRef.current?.())
    return typeof off === 'function' ? off : undefined
  }, [phone, tabId])
}

// Key numbers shared by product-level cards. Critical / Overdue products show the gap; the rest show when to order and cover.
export const GAPPED = new Set(['Critical', 'Overdue'])

// r11: admin-only "Check" chip (reason in title; tap/hover) and small muted tags. Used on laptop and phone.
export function CheckChip({ chip }) {
  if (!chip) return null
  return <span className="dp-check" data-testid="check-chip" title={chip.title} aria-label={chip.title} style={{ display: 'inline-block', marginLeft: 6, padding: '0 6px', borderRadius: 6, fontSize: 10.5, fontWeight: 700, color: '#8a5a00', background: '#fdf1d6', whiteSpace: 'nowrap', cursor: 'help' }}>{chip.text}</span>
}
// r14: 'Investigate' chip (admins + buyers; never marketing-only). chip = investigateChip(...) from src/demand/investigate.js.
export function InvestigateChip({ chip }) {
  if (!chip) return null
  return <span className="dp-investigate" data-testid="investigate-chip" title={chip.title} aria-label={chip.title} style={{ display: 'inline-block', marginLeft: 6, padding: '0 6px', borderRadius: 6, fontSize: 10.5, fontWeight: 700, color: '#7a5d1e', background: '#f5ecd9', whiteSpace: 'nowrap', cursor: 'help' }}>{chip.text} ⓘ</span>
}
export const MutedTag = ({ children, testid }) => <span className="dp-mut" data-testid={testid} style={{ display: 'inline-block', marginLeft: 6, fontSize: 10.5, whiteSpace: 'nowrap' }}>{children}</span>
