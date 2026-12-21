import InfoPopover from '../../responsive/InfoPopover.jsx'
import { monthLabel, addMonths } from '../productCostViews.js'

// Pieces of the new layout's page header for Product Cost Analysis (placed by DesktopHeaderV2's slots in App.jsx).
const PREVIEW_TEXT = 'Preview: the P&L does not use these numbers yet; it still reads the current COGS ledger. COGS per unit = (product rate + packaging) × (1 + a direct-expense band that depends on the price). Overall blends domestic and import per SKU per month: (domestic ₹ + import landed ₹) ÷ total quantity. Purchase dates are shifted +1 day to undo the uploader’s one-day-early save.'
export function PcPreviewChip() {
  return (
    <InfoPopover text={PREVIEW_TEXT} title="Preview · not used in P&L" asChild label="About this page">
      <button type="button" className="xc-prev"><i />Preview</button>
    </InfoPopover>
  )
}
export function PcCalcText({ at }) {
  if (!at) return null
  const d = new Date(at)
  return <>Calculated {d.getDate()} {d.toLocaleString('en-GB', { month: 'short' })}, {d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()}</>
}
// Right half of the month control: the costed month (the range's last month) and the month before.
export function PcCostedMonth({ value }) {
  const last = value?.at(-1)
  if (!last) return null
  const mon = m => monthLabel(m).split(' ')[0]
  return <div className="r" title="Tiles, the SKU table, What changed and Needs attention use this month; the charts use the whole range. To look at another month, move the range end.">costed month <b>{mon(last)}</b> · vs <b>{mon(addMonths(last, -1))}</b></div>
}
