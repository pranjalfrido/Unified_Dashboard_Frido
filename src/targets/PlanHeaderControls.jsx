import { usePlanHeader } from './planHeader.js'
import { MONTH_NAMES } from './targetModel.js'
import { SkeletonLine } from '../shell/Skeleton.jsx'

const sel = { border: 0, background: 'transparent', height: 38, padding: '0 14px', font: 'inherit', fontSize: 13, fontWeight: 600, color: '#18221d', cursor: 'pointer', borderRadius: '11px 0 0 11px' }
// The month picker in the header's date slot (same place and look as the Overview date range).
export function PlanMonthPicker() {
  const h = usePlanHeader()
  if (!h || !h.months?.length) return <span style={{ padding: '0 14px', display: 'inline-block', width: 130 }}><SkeletonLine w="100%" h={14} m={false} /></span>
  return <select aria-label="Month" value={h.ym} onChange={e => h.setYm(e.target.value)} style={sel}>{h.months.map(m => <option key={m} value={m}>{MONTH_NAMES[Number(m.slice(5)) - 1]} {m.slice(0, 4)}</option>)}</select>
}
// Net revenue label + export, in the slot where the other pages show "vs <previous period>".
export function PlanHeaderRight() {
  const h = usePlanHeader()
  return <div className="r" style={{ gap: 12 }}>Net revenue<button type="button" disabled={!h?.ready} onClick={() => h?.onExport?.()} style={{ font: 'inherit', fontSize: 13, fontWeight: 600, color: '#1f5a3d', background: 'none', border: 0, cursor: h?.ready ? 'pointer' : 'default', opacity: h?.ready ? 1 : .5, padding: 0 }}>↓ Export</button></div>
}

// Phone: the same month list as a pill in the green header, where the other pages have their date pill.
export function PlanMonthPill() {
  const h = usePlanHeader()
  if (!h || !h.months?.length) return null
  const long = m => `${MONTH_NAMES[Number(m.slice(5)) - 1].slice(0, 3)} ${m.slice(0, 4)}`
  return <select aria-label="Month" value={h.ym} onChange={e => h.setYm(e.target.value)} style={{ height: 32, border: 0, borderRadius: 12, background: 'rgba(255,255,255,.14)', color: '#fff', font: 'inherit', fontSize: 12.5, fontWeight: 700, padding: '0 8px', maxWidth: 120 }}>{h.months.map(m => <option key={m} value={m} style={{ color: '#18221d' }}>{long(m)}</option>)}</select>
}
