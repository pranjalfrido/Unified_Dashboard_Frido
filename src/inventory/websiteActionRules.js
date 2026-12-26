// "Website vs warehouse" action cards (Inventory Health). Pure; reads the SKU rows the card already shows (website status, stock status, avg sale, RTD).
// Thresholds: ACTION_WEBSITE in src/config/metricTargets.js. docs: docs/actions/sales_RULES.md
import { ACTION_WEBSITE as W, ACTION_RULES, isNonPushable } from '../config/metricTargets.js'
import { makeAction, dataCheck, exportButton, nameList, skuLabel } from '../actions/actionModel.js'
import { stockOutRows } from './desktop/health/healthInsights.js'

const BAD = new Set(['Out of Stock', 'Critical'])
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)
const NAV = { page: 'inventory', sub: 'health' }
const lab = s => skuLabel(s.sku, s.name || s.subCategory)
const row = s => ({ SKU: s.sku, Product: lab(s), 'Sub-category': s.subCategory || '', 'Stock status': s.stockStatus || '', 'Ready to dispatch': num(s.rtdInvt), 'Total stock': num(s.totalInvt), 'Avg sale / day': num(s.avgSale), Website: s.websiteStatus || '', 'D2C units, 12 mo': s.d2cUnits365 ?? '' })

// The two lists, with the materiality floors applied. Also used by the tests.
export function websiteLists(skus = []) {
  const live = skus.filter(s => s.websiteStatus === 'Live' && BAD.has(s.stockStatus) && num(s.avgSale) >= W.liveNoStockMinAvgSale).sort((a, b) => num(b.avgSale) - num(a.avgSale))
  const so = stockOutRows(skus)
  // the page's own rule (3+ D2C units in 12 months) applies when the field is loaded; the floors below always apply
  const out = so.rows.filter(s => !isNonPushable(s) && num(s.avgSale) >= W.minAvgSale && num(s.rtdInvt) >= W.minRtd)
  return { live, out, d2cFiltered: so.filtered, outBeforeFloors: so.rows.length, liveBeforeFloor: skus.filter(s => s.websiteStatus === 'Live' && BAD.has(s.stockStatus)).length }
}

// asp = Map(sku -> ASP) from the OOS rows when the page has them; else the median ASP of the SKU's sub-category in the loaded rows; no ASP = no ₹.
export function buildWebsiteActions({ skus = [], asp = new Map() } = {}) {
  if (!skus.length) return []
  const perm = 'inventory'
  const out = []
  const missing = skus.filter(s => s.d2cUnits365 == null).length / skus.length * 100
  const { live, out: stockOut, d2cFiltered, outBeforeFloors, liveBeforeFloor } = websiteLists(skus)
  if (missing >= W.missingFieldShare) {
    out.push(dataCheck({
      id: 'website-d2c-missing', page: 'inventory', problem: `The 12-month D2C units field is missing on ${Math.round(missing)}% of SKUs`,
      why: `Without it the "out on website, in stock at the warehouse" list cannot hide SKUs nobody buys, so it is limited to SKUs selling ${W.minAvgSale}+ a day with ${W.minRtd}+ ready units`,
      action: 'Re-run the nightly inventory cache that writes d2cUnits365', perm, nav: NAV,
    }))
  }
  if (live.length) {
    const top = live.slice(0, W.topN), units = live.reduce((s, r) => s + num(r.avgSale), 0)
    const priced = live.filter(s => asp.has(s.sku)), wk = priced.length ? priced.reduce((t, s) => t + num(s.avgSale) * asp.get(s.sku) * ACTION_RULES.daysPerWeek, 0) : null
    out.push(makeAction({
      id: 'website-live-no-stock', page: 'inventory', severity: live.length >= 5 ? 'bad' : 'warn',
      problem: `${live.length} SKU${live.length > 1 ? 's' : ''} are live on the website with no or critical stock, selling ${Math.round(units).toLocaleString('en-IN')} units a day`,
      why: `${top.map(s => `${lab(s)} ${s.stockStatus === 'Out of Stock' ? 'out of stock' : 'critical'}, ${num(s.avgSale)}/day, ${num(s.rtdInvt)} ready`).slice(0, 2).join('; ')}${liveBeforeFloor > live.length ? `; ${liveBeforeFloor - live.length} more live SKUs sell under ${W.liveNoStockMinAvgSale} a day and are left out` : ''}`,
      action: `Reorder first, or take off the website until stock lands: ${nameList(top.map(lab))} (reorder units are before open POs / inbound)`, owner: 'Supply', impactInr: wk, impactKind: 'atRisk', impactPer: 'week',
      button: exportButton('Export these SKUs', () => live.map(row), 'website_live_no_stock.csv'), perm, nav: NAV,
    }))
  }
  if (stockOut.length) {
    const top = stockOut.slice(0, W.topN), rtd = stockOut.reduce((s, r) => s + num(r.rtdInvt), 0)
    const pr2 = stockOut.filter(s => asp.has(s.sku)), wk2 = pr2.length ? pr2.reduce((t, s) => t + num(s.avgSale) * asp.get(s.sku) * ACTION_RULES.daysPerWeek, 0) : null // sales a week the website cannot take
    out.push(makeAction({
      id: 'website-stockout-with-stock', page: 'inventory', severity: 'warn',
      problem: `${stockOut.length} SKU${stockOut.length > 1 ? 's' : ''} show Stock out on the website while the warehouse has ${Math.round(rtd).toLocaleString('en-IN')} ready units`,
      why: `${lab(top[0])} has ${num(top[0].rtdInvt)} ready and sells ${num(top[0].avgSale)} a day${d2cFiltered ? '' : `; ${outBeforeFloors - stockOut.length} more SKUs under the sales and stock floors are left out`}`,
      action: `Switch these to Live on the website: ${nameList(top.map(lab))}`, owner: 'Category', impactInr: wk2, impactKind: 'atRisk', impactPer: 'week',
      button: exportButton('Export these SKUs', () => stockOut.map(row), 'website_stockout_with_stock.csv'), perm, nav: NAV,
    }))
  }
  return out.filter(Boolean)
}
