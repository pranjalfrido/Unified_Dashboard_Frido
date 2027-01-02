// Phase 1 alerts derived purely from static JSON files (alerts-data.json, inv-data.json).
// This module is isomorphic: it runs in the browser (imported by utils.js) and in Node
// (imported by scripts/send-push.mjs). It must not import any browser-only APIs.
//
// Alerts NOT included here (require live browser data loaded from API responses):
//   - Top-20 SKU stockout (#1): needs skuRows from /api/bq + invSnapshotData.skus
//   - NDR high (#5b): needs kpis.ndr_count / kpis.ndr_denom_attempted from /api/logistics
//   - Stuck shipments (#5a): needs kpis.critical_stuck from /api/logistics
//   - Ads spend with no sales (#9): needs data.ads.byAdType + data.chMap.Shopify from /api/bq
//   - CAC up (#13): needs data.nCusts, data.ads.totals from /api/bq + /api/customer
// The push sender (scripts/send-push.mjs) derives these 5 via dedicated BQ queries.

import { ALERT_RULES } from '../config/metricTargets.js'
import { INVENTORY_HEALTH_KEYS } from '../permissionTree.js'
import { staleStockAlert } from '../inventory/stockFreshness.js'

// alertsData = parsed alerts-data.json  (logistics + returns + zeroOrders blocks)
// invSummary = invSnapshotData?.summary  (criticalLowCount)
// Returns array of alert objects with { type, title, body, key, requiredPermission, nav, category }
// category is one of: 'logistics' | 'sales_returns' | 'inventory'
export function computePhase1StaticAlerts(alertsData, invSummary, invMeta = null, now = Date.now()) {
  const alerts = []
  // invMeta = the inventory file (lastSnapshotUpdated / stockFreshness): stale stock data -> a 'stale since' alert, no stockout alert
  const staleAlert = staleStockAlert(invMeta, INVENTORY_HEALTH_KEYS, now)
  if (staleAlert) alerts.push(staleAlert)
  const logCache = alertsData?.logistics || null
  const retCache = alertsData?.returns || null

  // #2 Fleet-wide stockout risk
  const criticalLowCount = invSummary?.criticalLowCount || 0
  if (!staleAlert && criticalLowCount > ALERT_RULES.fleetStockoutSkus) {
    alerts.push({ type: 'amber', title: `${criticalLowCount} SKUs at stockout risk`, body: `Critical + Low stock count above ${ALERT_RULES.fleetStockoutSkus} SKUs.`, key: 'fleetStockout', requiredPermission: INVENTORY_HEALTH_KEYS, nav: { page: 'inventory', sub: 'health' }, category: 'inventory' })
  }

  // #3 Delivery % low
  if (logCache?.deliveryPct != null && logCache.deliveryPct < ALERT_RULES.deliveryPctMin) {
    alerts.push({ type: 'red', title: `Delivery % below ${ALERT_RULES.deliveryPctMin}%`, body: `${logCache.rangeLabel}: Delivery ${logCache.deliveryPct.toFixed(1)}%.`, key: 'deliveryPctLow', requiredPermission: 'logistics', nav: { page: 'logistics' }, category: 'logistics' })
  }

  // #11 TAT/EDD breach %
  if (logCache?.slaBreachAvailable && logCache.slaBreachPct != null && logCache.slaBreachPct > ALERT_RULES.slaBreachPctMax) {
    alerts.push({ type: 'amber', title: `TAT/EDD breach % above ${ALERT_RULES.slaBreachPctMax}%`, body: `${logCache.rangeLabel}: SLA-breach share ${logCache.slaBreachPct.toFixed(1)}% of delivered-with-EDD shipments.`, key: 'slaBreachHigh', requiredPermission: 'logistics', nav: { page: 'logistics' }, category: 'logistics' })
  }

  // #6 D2C return-rate red lines
  if (retCache && retCache.gross != null && retCache.gross > 0) {
    const bars = ALERT_RULES.d2cRedLines
    const fired = []
    if (retCache.cancelPct != null && retCache.cancelPct > bars.cancelPct) fired.push(`Cancel ${retCache.cancelPct.toFixed(1)}%`)
    if (retCache.rtoPct != null && retCache.rtoPct > bars.rtoPct) fired.push(`RTO ${retCache.rtoPct.toFixed(1)}%`)
    if (retCache.cirPct != null && retCache.cirPct > bars.cirPct) fired.push(`CIR ${retCache.cirPct.toFixed(1)}%`)
    if (retCache.exchangePct != null && retCache.exchangePct > bars.exchangePct) fired.push(`Exchange ${retCache.exchangePct.toFixed(1)}%`)
    if (retCache.totalReturnPct != null && retCache.totalReturnPct > bars.totalReturnPct) fired.push(`Total Return ${retCache.totalReturnPct.toFixed(1)}%`)
    if (fired.length) {
      alerts.push({ type: 'amber', title: 'D2C return-rate red line breached', body: `${retCache.rangeLabel}: ${fired.join(', ')}.`, key: 'd2cRedLines', requiredPermission: 'sales:shopify', nav: { page: 'sales', sub: 'shopify' }, category: 'sales_returns' })
    }
  }

  // #7 Zero orders on latest synced day
  const zc = alertsData?.zeroOrders
  if (zc?.zeroChannels?.length) {
    const zero = zc.zeroChannels.filter(c => !ALERT_RULES.zeroOrderExcludeChannels.includes(c))
    if (zero.length) {
      const fmtDate = iso => { try { const d = new Date(iso + 'T00:00:00'); return `${d.getDate()} ${d.toLocaleString('en-US', { month: 'short' })}` } catch { return iso } }
      const parts = zero.map(c => `${c} (${fmtDate(zc.ordersByChannel?.[c]?.date || zc.date)})`)
      alerts.push({ type: 'amber', title: `0 orders on latest synced day: ${zero.join(', ')}`, body: `No orders recorded — ${parts.join(', ')}.`, key: 'zeroOrders', requiredPermission: zero.map(c => `sales:${c.toLowerCase()}`), nav: { page: 'sales', sub: zero[0].toLowerCase() }, category: 'sales_returns' })
    }
  }

  return alerts
}
