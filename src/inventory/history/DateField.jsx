// A date control that shows the dashboard date format ("30 Nov") instead of the browser's own
// (e.g. "30-11-2026"); clicking it opens the native date picker (min 20 Oct, max today).
import { useRef } from 'react'
import { fmtDay } from './model.js'

export default function DateField({ value, onChange, min, max, label, style, icon = true }) {
  const ref = useRef(null)
  const open = () => { const el = ref.current; if (!el) return; try { el.showPicker() } catch { el.focus(); el.click() } }
  return (
    <span style={{ position: 'relative', display: style?.width === '100%' ? 'flex' : 'inline-flex', minWidth: 0 }}>
      <button type="button" onClick={open} aria-label={`${label}: ${value ? fmtDay(value, true) : 'not set'}`}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, cursor: 'pointer', textAlign: 'left', ...style }}>
        <span>{value ? fmtDay(value) : 'Pick a date'}</span>
        {icon && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ opacity: 0.6, flexShrink: 0 }}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>}
      </button>
      <input ref={ref} type="date" tabIndex={-1} aria-hidden="true" value={value} min={min} max={max} onChange={e => e.target.value && onChange(e.target.value)}
        style={{ position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0 }} />
    </span>
  )
}
