import { fmtDate } from '../productCostFmt.js'

// Data status line at the bottom of the page: what the numbers were calculated from (fields /api/product-cost already returns).
export default function PcStatusV2({ d }) {
  const at = d.loadedAt ? new Date(d.loadedAt) : null
  const when = at ? `${at.getDate()} ${at.toLocaleString('en-GB', { month: 'short' })}, ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : null
  return (
    <div className="xc-status" role="note">
      Purchase ledgers read {when || '—'}{d.lastDataDate ? ` · last purchase ${fmtDate(d.lastDataDate)}` : ''} · units and gross profit from the last 60 days of sales, ASP from the last 30 days (60 when under 10 units) · purchase dates shifted +1 day.
      {' '}Numbers are a preview and differ from the P&amp;L until it switches over.
    </div>
  )
}
