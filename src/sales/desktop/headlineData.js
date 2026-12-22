// The numbers in the Sales headline card, in one pure function so a test can hold them equal to the Overview's.
// Same sources as the Overview: salesMetrics (values), the previous-period summary from useSalesPrev, and tileDeltas (▲/▼).
import { salesMetrics } from '../../overview/overviewMetrics.js'
import { dailyRows, completeDays, tileDeltas } from '../../overview/desktop/salesTrendData.js'
import { pctChange } from '../../responsive/format.js'
import { desktopStatus, DESKTOP_METRIC_TARGETS } from '../../config/metricTargets.js'

export function headlineModel({ data, prev, failed = false, filters, today, ret = null }) {
  const m0 = salesMetrics(data)
  // channel tabs: Return % is the channel row's own value (same as the Overview), not the all-channel sum
  const m = ret ? { ...m0, totalReturnPct: ret.value ?? null } : m0
  const rows = dailyRows(data.dailyArr, data.chMap, m.netRevenueCalc, m.totalRev)
  const { partial, k } = completeDays(rows, filters?.end, today, false)
  const totals = { gross: m.totalRev, net: m.netRevenueCalc, orders: m.nOrders, units: m.totalQty, aov: m.blendedAOV, asp: m.blendedASP, returnPct: m.totalReturnPct }
  let deltas = failed ? null : tileDeltas({ totals, prev, rows, prevRows: prev?.daily || [], k, partial, includeToday: false })
  // gross + orders are in the payload already, so they show before the previous-period request has answered
  if (!prev && !failed && !partial) deltas = { gross: data.prevRev > 0 ? pctChange(m.totalRev, data.prevRev) : null, orders: (data.prevOrders || 0) > 0 ? pctChange(m.nOrders, data.prevOrders) : null }
  const limit = DESKTOP_METRIC_TARGETS.returnPct
  return {
    m, rows, partial, k, totals, deltas,
    prevGross: prev?.totalRev ?? data.prevRev,
    prevOf: { net: prev?.netRevenueCalc, units: prev?.totalQty, orders: prev ? prev.nOrders : data.prevOrders, aov: prev?.blendedAOV, asp: prev?.blendedASP },
    returns: { value: m.totalReturnPct, status: ret ? ret.status : desktopStatus('returnPct', m.totalReturnPct), limit: ret ? ret.limit : limit?.amber ?? null,
      parts: { cancel: m.cancelRev, rto: (data.rtoRevDirect || 0) + (data.returnRev || 0), cir: data.cirRev || 0 } },
  }
}
