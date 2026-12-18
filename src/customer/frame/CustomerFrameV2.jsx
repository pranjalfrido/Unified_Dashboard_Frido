/* eslint-disable react-refresh/only-export-components */
import { SCROLLTABS_CSS } from '../../sales/desktop/ScrollTabs.jsx'
// Shared frame bits of the new Customer desktop layout (Intelligence + Support): the title switch and the status line used by DesktopHeaderV2.
// Layout only: routes and permission keys are the same as today (`customer`, `customer:support`).
// The switch uses the standard pill tabs (ScrollTabs' `.st2 .stab`: white pill, green when selected); only the wrapper is its own.
export const CUSTOMER_FRAME_CSS = `
.xu-sw.st2{display:inline-flex;align-items:center;gap:6px;align-self:center}
.xu-sw.st2 .stab{height:30px;padding:0 13px;font-size:12.5px}
.xu-sw.st2 .stab:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
`

// Intelligence | Support switch. Each side shows only if the user has its key (hasIntel / hasSupport); with one side it renders nothing.
export function CustomerSwitch({ page, onGo, hasIntel = true, hasSupport = true }) {
  if (!(hasIntel && hasSupport)) return null
  const items = [['customer', 'Intelligence'], ['customer-support', 'Support']]
  return (
    <span className="st2 xu-sw" role="tablist" aria-label="Customer view">
      <style>{SCROLLTABS_CSS}{CUSTOMER_FRAME_CSS}</style>
      {items.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={page === id} className={`stab${page === id ? ' active' : ''}`} onClick={() => page !== id && onGo(id)}>{label}</button>
      ))}
    </span>
  )
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// "Orders to 14 Dec · refreshed 10:56 am" for Intelligence: the date is the end of the loaded range. When the answer came from the
// prebuilt file (public/customer-data.json) the time is the file's asOf ("refreshed"); from the live route it is the load time ("loaded").
export function intelStatusText(endIso, asOf, fromFile = false) {
  if (!endIso) return 'Customer intelligence'
  const [, m, d] = endIso.split('-').map(Number)
  let t = ''
  if (asOf) {
    const x = new Date(asOf)
    if (!Number.isNaN(x.getTime())) t = ' · ' + x.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).replace(/\s?([AP]M)/i, (_, a) => ' ' + a.toLowerCase())
  }
  return `Orders to ${d} ${MON[m - 1]}${t ? ` · ${fromFile ? 'refreshed' : 'loaded'}${t.replace(' ·', '')}` : ''}`
}
export const SUPPORT_STATUS_TEXT = 'Rebuilt daily 11:00 IST'
