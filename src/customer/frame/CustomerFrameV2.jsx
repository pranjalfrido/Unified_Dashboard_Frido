/* eslint-disable react-refresh/only-export-components */
// Shared frame bits of the new Customer desktop layout (Intelligence + Support): the title switch and the status line used by DesktopHeaderV2.
// Layout only: routes and permission keys are the same as today (`customer`, `customer:support`).
export const CUSTOMER_FRAME_CSS = `
.xu-sw{display:inline-flex;background:#e3ebe6;border-radius:9px;padding:3px;align-self:center}
.xu-sw button{border:0;background:transparent;padding:4px 12px;border-radius:7px;font-size:12px;font-weight:600;color:#5d6762;cursor:pointer;font-family:inherit}
.xu-sw button.on{background:#fff;color:#1f5a3d;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.xu-sw button:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
`

// Intelligence | Support switch. Each side shows only if the user has its key (hasIntel / hasSupport); with one side it renders nothing.
export function CustomerSwitch({ page, onGo, hasIntel = true, hasSupport = true }) {
  if (!(hasIntel && hasSupport)) return null
  const items = [['customer', 'Intelligence'], ['customer-support', 'Support']]
  return (
    <span className="xu-sw" role="tablist" aria-label="Customer view">
      <style>{CUSTOMER_FRAME_CSS}</style>
      {items.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={page === id} className={page === id ? 'on' : ''} onClick={() => page !== id && onGo(id)}>{label}</button>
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
