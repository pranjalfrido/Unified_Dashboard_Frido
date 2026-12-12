import NeedsAttention from './NeedsAttention.jsx'
import { buildAttention } from './attentionRules.js'
import SalesTrend from './SalesTrend.jsx'
import { channelReturnPcts } from './overviewDesktopData.js'
import { logisticsMetrics } from '../overviewMetrics.js'

// Desktop Overview (>= 1024 px). Built section by section: the frame and "Needs attention" are new; the rest of
// the page is still the existing OverviewPage (passed in as `legacy`) until each section is replaced.
export default function OverviewDesktopV2({ data, filters, logisticsData, invSnapshotData, prevLoaders, onOpenPage, legacy }) {
  const cards = (() => {
    const days = filters?.start && filters?.end ? Math.round((Date.parse(filters.end) - Date.parse(filters.start)) / 86400000) + 1 : 1
    const today = new Date(); const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    return buildAttention({
      chMap: data?.chMap, prevChMap: data?.prevChMap, chReturn: channelReturnPcts(data),
      logistics: logisticsData?.kpis ? logisticsMetrics(logisticsData) : null,
      inv: invSnapshotData ? { loaded: true, criticalLowCount: invSnapshotData.summary?.criticalLowCount || 0, skus: invSnapshotData.skus } : null,
      skuRows: data?.skuRows, days, partial: !!filters?.end && filters.end >= t,
    })
  })()
  return (
    <div style={{ maxWidth: 1680, margin: '0 auto', width: '100%' }}>
      <NeedsAttention cards={cards} onOpen={onOpenPage} />
      <SalesTrend data={data} filters={filters} prevLoaders={prevLoaders} />
      {legacy}
    </div>
  )
}
