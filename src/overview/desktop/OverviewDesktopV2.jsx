import NeedsAttention from './NeedsAttention.jsx'
import { buildAttention } from './attentionRules.js'
import { channelReturnPcts } from './overviewDesktopData.js'
import { attentionLogistics } from './logisticsData.js'
import { usePublishOverviewActions } from './useTopActions.js'
import { useActionsList } from '../../actions/useActionsList.js'
import { actionForAttention } from '../../actions/panelModel.js'
import { openActions } from '../../actions/actionsUi.js'
import HeadlineCard from '../../sales/desktop/HeadlineCard.jsx'
import { SV2_CSS } from '../../sales/desktop/ui.jsx'
import { useSalesPrev } from './useSalesPrev.js'
import RightColumn from './RightColumn.jsx'
import ChannelsTable from './ChannelsTable.jsx'
import ProductsStates from './ProductsStates.jsx'
import MarketingCustomers from './MarketingCustomers.jsx'
import LogisticsOps from './LogisticsOps.jsx'
import StateOfBusiness from './StateOfBusiness.jsx'
import DataStatus from './DataStatus.jsx'
import { todayIST } from './salesTrendData.js'
import { dailyRows } from './salesTrendData.js'
import { useForwardLogistics, useReverseLogistics } from './useForwardLogistics.js'
import { getMaturityAdjustedRange } from '../../utils.js'

// Hero: the Sales trend card and the right column share one row; the right column is exactly as tall as the card
// (its cards share the height, nothing in it can make the row taller).
// The left card is Sales' headline card (same chart and tiles; its pace box is off because the right column has the pace).
const HERO_CSS = `.ovh{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,30%,400px);gap:16px;margin:0 0 16px;align-items:stretch}.ovh>.rc{contain:size}.ovh>.rc>.rc-c{min-height:0;overflow:auto}.ovh>.sv2{display:flex;flex-direction:column;min-width:0}.ovh>.sv2>.card{flex:1 1 auto}.ovh>.rc>.rc-c:first-child:not(:last-child){flex:0 0 auto}.ovh>.rc>.rc-c:last-child:not(.solo){justify-content:space-between}.ovh>.rc>.rc-c:last-child:not(.solo) .rc-leg{margin-top:0}.ovh .rc-h{flex-wrap:wrap;white-space:normal}`

// Desktop Overview (>= 1024 px). Built section by section: the frame and "Needs attention" are new; the rest of
// the page is still the existing OverviewPage (passed in as `legacy`) until each section is replaced.
export default function OverviewDesktopV2({ sections, accessFailed, data, filters, invSnapshotData, prevLoaders, logos, onOpenPage, customerData, customerError, onRetryCustomer, invError, onRetryInv, canSeeAds, can, legacy, targetAccess, onOpenTargetPlan }) {
  // Which sections this person may see (src/overview/sectionAccess.js). A section that is off is not fetched, drawn or counted in "Needs attention"; the rest closes up.
  const sec = sections || { sales: true, ads: canSeeAds, customers: true, inventory: true, logistics: true }
  // Delivery numbers everywhere on this page come from forward shipments in the matured window, like the Logistics page.
  const lrange = getMaturityAdjustedRange({ start: filters?.start, end: filters?.end })
  const fwd = useForwardLogistics(lrange, sec.logistics)
  const rev = useReverseLogistics(lrange, sec.logistics)
  const prevState = useSalesPrev(data, filters, prevLoaders) // same request the old trend card and the right column already share
  const cards = (() => {
    const days = filters?.start && filters?.end ? Math.round((Date.parse(filters.end) - Date.parse(filters.start)) / 86400000) + 1 : 1
    const today = new Date(); const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    return buildAttention({
      chMap: data?.chMap, prevChMap: data?.prevChMap, chReturn: channelReturnPcts(data),
      logistics: sec.logistics ? attentionLogistics(fwd) : null,
      inv: sec.inventory && invSnapshotData ? { loaded: true, criticalLowCount: invSnapshotData.summary?.criticalLowCount || 0, skus: invSnapshotData.skus } : null,
      skuRows: data?.skuRows, days, partial: !!filters?.end && filters.end >= t,
    })
  })()
  // The Actions panel (top bar button): this page's own live cards go in through the store, the hourly cache is added by the panel itself.
  usePublishOverviewActions({ data, filters, invSnapshotData, fwd, sec, prevLoaders })
  // A "Needs attention" card that has a matching action opens the panel on it; the others keep their link.
  const panelList = useActionsList({ page: 'overview', can })
  const matchOf = c => actionForAttention(c, panelList)
  return (
    <div style={{ width: '100%' }}>
      <NeedsAttention cards={cards} onOpen={onOpenPage} matchOf={matchOf} onFocus={openActions} />
      {sec.sales && <div className="ovh">
        <style>{HERO_CSS}</style>
        <div className="sv2"><style>{SV2_CSS}</style><HeadlineCard data={data} filters={filters} prevState={prevState} showPace={false} onOpenSales={() => onOpenPage('sales')} /></div>
        <RightColumn data={data} rows={dailyRows(data.dailyArr, data.chMap, data.netRevenueCalc, data.totalRev)} filters={filters} prevLoaders={prevLoaders} targetAccess={targetAccess} onOpenTargetPlan={onOpenTargetPlan} />
      </div>}
      {sec.sales && <ChannelsTable data={data} filters={filters} logos={logos} onOpenSales={() => onOpenPage('sales')} />}
      {sec.sales && <ProductsStates data={data} filters={filters} onOpenSales={() => onOpenPage('sales')} />}
      <MarketingCustomers accessFailed={accessFailed} canSeeCustomers={sec.customers} data={data} customerData={customerData} customerError={customerError} onRetryCustomer={onRetryCustomer} canSeeAds={sec.ads} onOpenPage={onOpenPage} partial={!!filters?.end && filters.end >= todayIST() && data.dailyArr?.[data.dailyArr.length - 1]?.date === todayIST()} />
      {sec.logistics && <LogisticsOps fwd={fwd} rev={rev} onOpenPage={onOpenPage} />}
      {sec.inventory && <StateOfBusiness inv={invSnapshotData} skuRows={data.skuRows} error={invError} onRetry={onRetryInv} />}
      <DataStatus sources={[{ label: sec.ads ? 'Sales & ads' : 'Sales', asOf: data.asOf }, ...(sec.inventory ? [{ label: 'Inventory stock snapshot', asOf: invSnapshotData?.lastSnapshotUpdated }] : [])]} />
      {legacy}
    </div>
  )
}
