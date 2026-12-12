import HeaderFilterButton from '../../responsive/HeaderFilterButton.jsx'

// Small controls for the Logistics phone header (Ivory, index.css .mph-*): filter icon with a count,
// and the Cost month pill ("Apr – Jul 26", mint like the date pill) that opens the MonthRangePicker sheet.
export function HeaderFilterIcon({ count = 0, onClick, label = 'Filters' }) {
  return (
    <HeaderFilterButton className="log-filter-btn" count={count} onClick={onClick} label={label} />
  )
}

// size (opt-in, Product Cost → Packaging): 'compact' = smaller pill; 'icon' = calendar icon only (label kept for
// screen readers), so a long page title fits on narrow phones.
export function HeaderMonthPill({ label, onClick, size }) {
  return (
    <button type="button" className={`mrp-pill mph-pill${size ? ` mph-pill-${size}` : ''}`} aria-haspopup="dialog" aria-label={`Billing months: ${label}`} onClick={onClick}>
      {size === 'icon'
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
        : label}
      {size !== 'icon' && <svg className="drp-chev" width="9" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>}
    </button>
  )
}
