/* eslint-disable react-refresh/only-export-components */
import { Seg } from '../../shell/Seg.jsx'
// Shared frame bits of the new Customer desktop layout (Intelligence + Support): the title switch and the status line used by DesktopHeaderV2.
// Layout only: routes and permission keys are the same as today (`customer`, `customer:support`).
// The switch is the one standard segmented toggle (shell/Seg.jsx).

// Intelligence | Support | Agent Activity switch. Each side shows only if the user has its key (hasIntel / hasSupport / hasAgent); with one side it renders nothing.
export function CustomerSwitch({ page, onGo, hasIntel = true, hasSupport = true, hasAgent = false }) {
  const items = [hasIntel && ['customer', 'Intelligence'], hasSupport && ['customer-support', 'Support'], hasAgent && ['agent-activity', 'Agent Activity']].filter(Boolean)
  if (items.length < 2) return null
  return (
    <Seg style={{ alignSelf: 'center' }} label="Customer view" options={items} value={page} onChange={id => id !== page && onGo(id)} />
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
export const AGENT_STATUS_TEXT = 'Agent KRA scorecard'
