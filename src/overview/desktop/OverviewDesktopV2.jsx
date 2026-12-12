import NeedsAttention from './NeedsAttention.jsx'
import { buildAttention } from './attentionRules.js'
import SalesTrend from './SalesTrend.jsx'
import RightColumn from './RightColumn.jsx'
import ChannelsTable from './ChannelsTable.jsx'
import ProductsStates from './ProductsStates.jsx'
import MarketingCustomers from './MarketingCustomers.jsx'
import LogisticsOps from './LogisticsOps.jsx'
import StateOfBusiness from './StateOfBusiness.jsx'
import DataStatus from './DataStatus.jsx'
import { todayIST } from './salesTrendData.js'
import { dailyRows } from './salesTrendData.js'
import { channelReturnPcts } from './overviewDesktopData.js'
import { attentionLogistics } from './logisticsData.js'
import { useForwardLogistics, useReverseLogistics } from './useForwardLogistics.js'
import { getMaturityAdjustedRange } from '../../utils.js'

// Hero: the Sales trend card and the right column share one row; the right column is exactly as tall as the card
// (its cards share the height, nothing in it can make the row taller).
const HERO_CSS = `.ovh{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,30%,400px);gap:16px;margin:0 0 20px;align-items:stretch}.ovh>.rc{contain:size}.ovh>.rc>.rc-c{min-height:0;overflow:auto}`

// Desktop Overview (>= 1024 px). Built section by section: the frame and "Needs attention" are new; the rest of
// the page is still the existing OverviewPage (passed in as `legacy`) until each section is replaced.
export default function OverviewDesktopV2({ data, filters, invSnapshotData, prevLoaders, logos, onOpenPage, renderMap, customerData, canSeeAds, legacy }) {
  // Delivery numbers everywhere on this page come from forward shipments in the matured window, like the Logistics page.
  const lrange = getMaturityAdjustedRange({ start: filters?.start, end: filters?.end })
  const fwd = useForwardLogistics(lrange)
  const rev = useReverseLogistics(lrange)
  const cards = (() => {
    const days = filters?.start && filters?.end ? Math.round((Date.parse(filters.end) - Date.parse(filters.start)) / 86400000) + 1 : 1
    const today = new Date(); const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    return buildAttention({
      chMap: data?.chMap, prevChMap: data?.prevChMap, chReturn: channelReturnPcts(data),
      logistics: attentionLogistics(fwd),
      inv: invSnapshotData ? { loaded: true, criticalLowCount: invSnapshotData.summary?.criticalLowCount || 0, skus: invSnapshotData.skus } : null,
      skuRows: data?.skuRows, days, partial: !!filters?.end && filters.end >= t,
    })
  })()
  return (
    <div style={{ maxWidth: 1680, margin: '0 auto', width: '100%' }}>
      <NeedsAttention cards={cards} onOpen={onOpenPage} />
      <div className="ovh">
        <style>{HERO_CSS}</style>
        <SalesTrend data={data} filters={filters} prevLoaders={prevLoaders} />
        <RightColumn data={data} rows={dailyRows(data.dailyArr, data.chMap, data.netRevenueCalc, data.totalRev)} filters={filters} prevLoaders={prevLoaders} />
      </div>
      <ChannelsTable data={data} filters={filters} logos={logos} onOpenSales={() => onOpenPage('sales')} />
      <ProductsStates data={data} filters={filters} renderMap={renderMap} onOpenSales={() => onOpenPage('sales')} />
      <MarketingCustomers data={data} customerData={customerData} canSeeAds={canSeeAds} partial={!!filters?.end && filters.end >= todayIST() && data.dailyArr?.[data.dailyArr.length - 1]?.date === todayIST()} />
      <LogisticsOps fwd={fwd} rev={rev} />
      <StateOfBusiness inv={invSnapshotData} skuRows={data.skuRows} />
      <DataStatus sources={[{ label: 'Sales & ads', asOf: data.asOf }, { label: 'Inventory stock snapshot', asOf: invSnapshotData?.lastSnapshotUpdated }]} />
      {legacy}
    </div>
  )
}
