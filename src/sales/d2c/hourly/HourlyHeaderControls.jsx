// Pieces of the app's desktop header on /sales/shopify/hourly (DesktopHeaderV2 slots):
//   HourlyDatePill  → datePicker slot: "Today · 26 Dec" (opens a date picker; past dates allowed)
//   HourlyVs        → right slot: "vs yesterday, same time" / "vs 23 Dec, full day"
//   HourlyStatus    → badge slot: "Live · 12:59 PM" (green) · "Not refreshed" (amber, last load failed) · "Day total" (past date)
// Date and store live in the URL (useHourlyParams), the sync status in a tiny store the page publishes to.
import { useRef } from 'react'
import { useHourlyParams, useHourlyStatus, istClock, shortDate } from './hourlyModel.js'

const CSS = `
.hrh-date{position:relative;display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 14px;font:inherit;font-size:13px;font-weight:600;color:#18221d;background:none;border:0;cursor:pointer;white-space:nowrap}
.hrh-date input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.hrh-date svg{width:14px;height:14px;stroke:#5d6762}
.hrh-st{display:inline-flex;align-items:center;gap:7px;margin-left:0;font-size:12px;font-weight:600;line-height:16px;border-radius:999px;padding:4px 10px;white-space:nowrap}
.hrh-st i{width:7px;height:7px;border-radius:50%;display:inline-block}
.hrh-st.live{background:#E3F5EC;color:#0B7A51}.hrh-st.live i{background:#0D9E68;animation:hrhP 2s infinite}
.hrh-st.warn{background:#FDF1DC;color:#A85F00}.hrh-st.warn i{background:#D97706}
.hrh-st.past{background:#EEF1EF;color:#5d6762}.hrh-st.past i{background:#9aa5a0}
@keyframes hrhP{0%{box-shadow:0 0 0 0 rgba(13,158,104,.45)}70%{box-shadow:0 0 0 6px rgba(13,158,104,0)}100%{box-shadow:0 0 0 0 rgba(13,158,104,0)}}
@media (prefers-reduced-motion:reduce){.hrh-st.live i{animation:none}}
`

export function HourlyDatePill() {
  const { date, today, isToday, setDate } = useHourlyParams()
  const ref = useRef(null)
  return (
    <label className="hrh-date" title="Pick a day">
      <style>{CSS}</style>
      <svg viewBox="0 0 16 16" fill="none" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2" /><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" /></svg>
      {isToday ? `Today · ${shortDate(date)}` : shortDate(date)}
      <input ref={ref} type="date" aria-label="Day" value={date} max={today} min="2024-01-01"
        onClick={() => { try { ref.current?.showPicker?.() } catch { /* older browsers open on focus */ } }}
        onChange={e => e.target.value && setDate(e.target.value)} />
    </label>
  )
}

export function HourlyVs() {
  const { date, isToday } = useHourlyParams()
  const prev = new Date(`${date}T00:00:00Z`); prev.setUTCDate(prev.getUTCDate() - 1)
  return <div className="r" title="What every change on this page compares with">vs <b>{isToday ? 'yesterday, same time' : `${shortDate(prev.toISOString().slice(0, 10))}, full day`}</b></div>
}

export function HourlyStatus() {
  const s = useHourlyStatus()
  const { isToday } = useHourlyParams()
  if (!isToday) return <span className="hrh-st past"><style>{CSS}</style><i />Day total</span>
  if (s.error && s.cutoff) return <span className="hrh-st warn" title={s.error}><style>{CSS}</style><i />Not refreshed · data till {istClock(s.cutoff)}</span>
  if (s.error) return <span className="hrh-st warn" title={s.error}><style>{CSS}</style><i />Not refreshed</span>
  if (!s.cutoff) return null
  return <span className="hrh-st live" title="Shopify syncs every 30–40 minutes; this page refreshes every 5 minutes"><style>{CSS}</style><i />Live · {istClock(s.cutoff)}</span>
}

// ── Phone header (MobilePageHeader via the app's H()), same as Sales › D2C on a phone: "Sales · D2C", the date pill,
// ⋯ (Refresh / Export / Ask NavAI), channel chips with D2C active and the Overall / MyFrido / Mobility sub-tabs (the store).
export function HourlyPhoneDatePill() {
  const { date, today, isToday, setDate } = useHourlyParams()
  const ref = useRef(null)
  return (
    <label className="mph-pill" title="Pick a day" style={{ position: 'relative', cursor: 'pointer' }}>
      {isToday ? `Today · ${shortDate(date)}` : shortDate(date)}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      <input ref={ref} type="date" aria-label="Day" value={date} max={today} min="2024-01-01"
        onClick={() => { try { ref.current?.showPicker?.() } catch { /* older browsers open on focus */ } }}
        onChange={e => e.target.value && setDate(e.target.value)}
        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', cursor: 'pointer' }} />
    </label>
  )
}

export function HourlyPhoneHeader({ H, chips, onChip, menuItems = [] }) {
  const { store, setStore } = useHourlyParams()
  const sub = store ? `D2C · ${store}` : 'D2C'
  return H({
    title: 'Sales', sub, date: <div className="tnav-right"><HourlyPhoneDatePill /></div>,
    menu: { title: 'Hourly sales', items: menuItems },
    chips, activeChip: 'shopify', onChip,
    subTabs: [{ id: 'overall', label: 'Overall' }, { id: 'MyFrido', label: 'MyFrido' }, { id: 'Mobility', label: 'Mobility' }],
    activeSub: store || 'overall', onSub: id => setStore(id === 'overall' ? '' : id),
  })
}
