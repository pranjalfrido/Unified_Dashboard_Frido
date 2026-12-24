import InfoStrip from '../../responsive/InfoStrip.jsx'
import { partialMonthsOf } from './costMobileData.js'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const lab = raw => { const [y, m] = String(raw).split('-'); return `${MON[parseInt(m, 10) - 1] || raw} ${y}` }
// Part-invoiced months (desktop: hatched bars, left out of vs-previous figures). The phone trend hatches the month (MasterTrendCard partialKeys) and this strip names it.
// rows: monthly rows of the chart; key: the field holding 'YYYY-MM'.
export default function PartialNote({ rows, rawKey = 'raw' }) {
  const p = partialMonthsOf(rows, rawKey)
  if (!p.length) return null
  return <InfoStrip text={`${p.map(lab).join(', ')} ${p.length === 1 ? 'is' : 'are'} part-invoiced: bills are still arriving, so ${p.length === 1 ? 'its' : 'their'} figures are incomplete. ${p.length === 1 ? 'It is' : 'They are'} left out of every vs-previous change.`} />
}
