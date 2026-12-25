// Customer Intelligence, new desktop layout (admin "Use new layout" only). Receives the response CustomerPage already loaded
// (one /api/customer call or the prebuilt customer-data.json); nothing here fetches. Everything shown is computed in the browser.
import { useEffect, useMemo, useState } from 'react'
import { XU_CSS } from './intelCss.js'
import { SkeletonStack, CardError, ReloadVeil } from '../../shell/Skeleton.jsx'
import { Pills, ExportMenu } from './intelKit.jsx'
import { Overview, Acquisition, Retention } from './IntelTabsA.jsx'
import { Behaviour, Segments, Spend } from './IntelTabsB.jsx'
import { prevPeriod, dayStatus, cohortModel, crossModel, csvOf } from './intelModel.js'
import { paybackMargin, paybackMonthsOf } from '../customerDerive.js'
import { buildCustomerActions } from '../customerActionRules.js'
import { usePublishActions } from '../../actions/useActions.js'

const INTEL_TABS = [
  ['overview', 'Overview'],
  ['trends', 'Acquisition'],
  ['cohort', 'Retention'],
  ['purchase', 'Purchase behaviour'],
  ['rfm', 'Segments & RFM'],
  ['spend', 'Spend & discounts'],
]

const EMPTY = []
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function CustomerIntelV2({ data, range, loading, error, onRetry, filters, tab, setTab }) {
  const start = range?.start || filters?.start, end = range?.end || filters?.end
  const [slowFor, setSlowFor] = useState(null)
  const loadKey = loading ? `${start}|${end}` : null
  useEffect(() => {
    if (!loadKey) return undefined
    const t = setTimeout(() => setSlowFor(loadKey), 2500)
    return () => clearTimeout(t)
  }, [loadKey])
  const slow = !!loadKey && slowFor === loadKey

  const ctx = useMemo(() => {
    if (!data) return null
    const k = data.kpis || {}, p = data.prevKpis || {}
    const { margin, label } = paybackMargin()
    const base = { data, k, p, start, end, prev: prevPeriod(start, end), partial: dayStatus(data, end), payback: paybackMonthsOf(k, margin), paybackLabel: label }
    return { ...base, actions: buildCustomerActions(base) }
  }, [data, start, end])
  // The Overview "Top actions" reads the same list (kept after this page closes).
  usePublishActions('customer', ctx?.actions || EMPTY, start && end ? `${start} to ${end}` : '')

  const exportsList = useMemo(() => {
    if (!data) return []
    const tag = `${start}_to_${end}`
    const items = []
    if (data.cohort?.length) items.push({ label: 'Retention cohort heatmap', onClick: () => {
      const m = cohortModel(data.cohort, 'customer', end)
      const cols = Array.from({ length: m.maxIdx }, (_, i) => `M${i + 1} %`)
      download(`customer_cohort_${tag}.csv`, csvOf(['Cohort', 'Customers', ...cols], m.months.map(cm => [cm, m.base0[cm] || 0, ...cols.map((_, i) => m.retAt(cm, i + 1) ?? '')])))
    } })
    if (data.rfm?.length) items.push({ label: 'RFM segments', onClick: () => download(`customer_rfm_${tag}.csv`, csvOf(['Segment', 'Customers', 'Revenue', 'Avg revenue', 'Avg frequency', 'Avg recency (days)'], data.rfm.map(r => [r.segment, r.customers, r.totalRevenue, r.avgRevenue, r.avgFrequency, r.avgRecency]))) })
    if (data.crossSell?.length) items.push({ label: 'Cross-sell pairs', onClick: () => {
      const m = crossModel(data, false)
      download(`customer_cross_sell_${tag}.csv`, csvOf(['First category', 'Second category', 'Customers'], m.topPairs.map(r => [r.first, r.second, r.customers])))
    } })
    if (data.repurchaseDue?.length) items.push({ label: 'Repurchase due', onClick: () => exportDue(data, tag) })
    if (data.daily?.length) items.push({ label: 'Daily KPIs', onClick: () => {
      const spend = {}; (data.dailySpend || []).forEach(r => { spend[r.date] = (spend[r.date] || 0) + (r.totalSpend || 0) })
      download(`customer_daily_${tag}.csv`, csvOf(['Date', 'Gross sales', 'Gross sales ex GST', 'Orders', 'New customers', 'Repeat customers', 'Repeat revenue', 'Ad spend'], data.daily.map(r => [r.date, r.grossSales, r.grossSalesExc, r.totalOrders, r.newCustomers, r.repeatCustomers, r.repeatRevenue, spend[r.date] || 0])))
    } })
    return items
  }, [data, start, end])

  function exportDue(d, tag) {
    download(`customer_repurchase_due_${tag}.csv`, csvOf(['Category', 'Median days', 'Due customers', 'Customers'], (d.repurchaseDue || []).map(r => [r.category, r.medianDays, r.dueCustomers, r.customers])))
  }

  const id = INTEL_TABS.some(t => t[0] === tab) ? tab : 'overview'
  let body
  if (error && !data) body = <div className="xu-wrap"><SkeletonStack error={error} retry={onRetry} /></div>
  else if (!data) body = loading ? <div className="xu-wrap"><SkeletonStack layout="customer" label="Loading customer data" note={slow ? 'This range is not prebuilt, loading it from the live route. This can take up to a minute.' : null} /></div> : <div className="xu-state" role="status">No data. Select a date range.</div>
  else {
    body = (
      <div className="xu-wrap" style={{ position: 'relative', opacity: loading ? 0.55 : 1, transition: "opacity .15s" }} aria-busy={loading}>
        {loading && <ReloadVeil label="Loading customer data" />}
        {loading && slow && <div className="xu-state" role="status" style={{ marginBottom: 12 }}>This range is not prebuilt, loading it from the live route. This can take up to a minute.</div>}
        {error && !loading && <div style={{ marginBottom: 12 }}><CardError retry={onRetry} height={100} detail={error} /></div>}
        {id === 'overview' && <Overview ctx={ctx} go={setTab} />}
        {id === 'trends' && <Acquisition ctx={ctx} />}
        {id === 'cohort' && <Retention ctx={ctx} />}
        {id === 'purchase' && <Behaviour ctx={ctx} onExport={() => exportDue(data, `${start}_to_${end}`)} />}
        {id === 'rfm' && <Segments ctx={ctx} />}
        {id === 'spend' && <Spend ctx={ctx} />}
      </div>
    )
  }
  return (
    <div className="xu-root">
      <style>{XU_CSS}</style>
      <Pills tabs={INTEL_TABS} value={id} onChange={setTab} right={<ExportMenu title="Customer intelligence" items={exportsList} />} />
      {body}
    </div>
  )
}
