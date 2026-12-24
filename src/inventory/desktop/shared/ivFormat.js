// Shared formatters and the desktop-only status colour map for the new Inventory layout. IC.status (phone/tablet/old layout) is not touched.
export const IV_STATUS = {
  'Out of Stock': '#8f2f24',
  Critical: '#b5483b',
  Low: '#c9826f',
  Sufficient: '#1f5a3d',
  Excess: '#5e9a78',
  'Dead / No Sale': '#8a948f',
  'No Demand': '#c4cbc7',
}
export const IV_STATUS_ORDER = ['Out of Stock', 'Critical', 'Low', 'Sufficient', 'Excess', 'Dead / No Sale', 'No Demand']
export const statusColor = s => IV_STATUS[s] || IV_STATUS[String(s || '').replace(/^Dead.*/, 'Dead / No Sale')] || '#8a948f'

// Allocation %: red under 90, muted red over 110, green inside.
export const allocClass = p => (p == null ? '' : p < 90 ? 'lo' : p > 110 ? 'hi' : 'ok')

const f1 = (n, d = 1) => { const s = n.toFixed(d); return s.endsWith('.0') ? s.slice(0, -2) : s }
// Indian units: 1,23,456 → "1.23 L", 1.2 Cr; below 1,000 exact.
export function fmtUnitsShort(n) {
  if (n == null || !Number.isFinite(n)) return '–'
  const a = Math.abs(n), sg = n < 0 ? '-' : ''
  if (a >= 1e7) return `${sg}${f1(a / 1e7, 2)} Cr`
  if (a >= 1e5) return `${sg}${f1(a / 1e5, 2)} L`
  if (a >= 1e4) return `${sg}${f1(a / 1e3, 1)}K`
  return `${sg}${Math.round(a).toLocaleString('en-IN')}`
}
export const fmtInt = n => (n == null || !Number.isFinite(n) ? '–' : Math.round(n).toLocaleString('en-IN'))
export function fmtRupee(n) {
  if (n == null || !Number.isFinite(n)) return '–'
  const a = Math.abs(n)
  if (a >= 1e7) return `₹${f1(a / 1e7, 2)} Cr`
  if (a >= 1e5) return `₹${f1(a / 1e5, 2)} L`
  if (a >= 1e3) return `₹${f1(a / 1e3, 1)}K`
  return `₹${Math.round(a)}`
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const fmtDay = iso => { if (!iso) return ''; const [, m, d] = String(iso).slice(0, 10).split('-').map(Number); return `${d} ${MON[m - 1]}` }
export function fmtIstTime(asOf) {
  const x = new Date(asOf)
  if (Number.isNaN(x.getTime())) return ''
  return x.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).replace(/\s?([AP]M)/i, (_, a) => ' ' + a.toLowerCase())
}
