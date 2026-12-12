// Sales > Overall, desktop tiles. Same variables and formulas as the existing AllTab tiles (numbers must not change);
// only the presentation is new. delta = percent change vs the previous period (null when there is no usable previous value,
// same rule as the old chgBadge: previous < 1 or |change| > 999 % is hidden).
import { fmt } from '../../overview/desktop/money.js'
import { desktopStatus } from '../../config/metricTargets.js'
import { pctChange } from '../../responsive/format.js'
import { salesMetrics } from '../../overview/overviewMetrics.js'
import { customersData } from '../../overview/desktop/marketingData.js'

const chg = (cur, prev) => {
  if (!prev || Math.abs(prev) < 1) return null
  const p = (cur - prev) / prev * 100
  return Math.abs(p) > 999 ? null : p
}
const rupee = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`

// ovPrev = the Overview's own previous-period summary (useSalesPrev); cust = the Overview's customer payload ({kpis, prev}).
// Gross, Net, AOV, ASP, Repeat rate and Returns % use the Overview's definitions and sources, so the same range shows the same
// number on both pages. When ovPrev has not loaded yet the page's own previous-period fields are used (same period).
export function overallTilesV2(v, ovPrev = null, cust = null, rawData = null) {
  const { totalRev = 0, netRevenueCalc = 0, prevExcRev = 0, prevRev = 0, nDays = 1, atRiskRev = 0, prevOrders = 0, prevRtoOrders = 0, prevCirOrders = 0,
    scopedAOV = 0, prevScopedAOV = 0, scopedASP = 0, prevScopedASP = 0, gstCollected = 0, prevGST = 0, repeatCusts = 0, nCusts = 0, prevRepeatCusts = 0, prevNCusts = 0,
    returnNumeratorRev = 0, prevRtoRev = 0, prevCirRev = 0, momRev = 0, yoyRev = 0, nOrders = 0, aspQtyAll = 0 } = v
  const share = x => (totalRev > 0 ? `${(x / totalRev * 100).toFixed(1)}% of gross` : '0% of gross')
  const prevAtRiskEst = prevOrders > 0 ? (prevRtoOrders + prevCirOrders) / prevOrders * prevRev : 0
  const returnPct = totalRev > 0 ? returnNumeratorRev / totalRev * 100 : 0
  const prevRetPct = prevRev > 0 ? (prevRtoRev + prevCirRev) / prevRev * 100 : null
  const repeatRate = nCusts ? repeatCusts / nCusts * 100 : 0
  const prevRepeatRate = prevNCusts > 0 ? prevRepeatCusts / prevNCusts * 100 : null
  const dailyNet = netRevenueCalc / (nDays || 1)
  const om = rawData ? salesMetrics(rawData) : null
  const prevNet = ovPrev ? ovPrev.netRevenueCalc : prevExcRev
  const aov = om ? om.blendedAOV : scopedAOV, asp = om ? om.blendedASP : scopedASP
  const aovDelta = ovPrev ? pctChange(aov, ovPrev.blendedAOV) : chg(scopedAOV, prevScopedAOV)
  const aspDelta = ovPrev ? pctChange(asp, ovPrev.blendedASP) : chg(scopedASP, prevScopedASP)
  const retPct = om ? om.totalReturnPct : returnPct
  const retParts = om ? { cancel: om.cancelRev, rto: ((rawData.rtoRevDirect || 0) + (rawData.returnRev || 0)), cir: rawData.cirRev || 0 } : null
  const cu = customersData({ kpis: cust?.kpis || {}, prev: cust?.prev || {} })
  const repeatOv = cu.loaded && cu.repeat.value != null ? cu.repeat : null
  return {
    hero: {
      value: fmt(totalRev), raw: totalRev,
      sub: `${nOrders.toLocaleString('en-IN')} orders · ${aspQtyAll.toLocaleString('en-IN')} units`,
      compare: [{ label: 'vs prev', delta: ovPrev ? pctChange(totalRev, ovPrev.totalRev) : chg(totalRev, prevRev) }, momRev > 0 && { label: 'MoM', delta: chg(totalRev, momRev) }, yoyRev > 0 && { label: 'YoY', delta: chg(totalRev, yoyRev) }].filter(Boolean),
    },
    tiles: [
      { key: 'net', label: 'Net revenue', value: fmt(netRevenueCalc), raw: netRevenueCalc, sub: share(netRevenueCalc), delta: ovPrev ? pctChange(netRevenueCalc, prevNet) : chg(netRevenueCalc, prevExcRev),
        info: 'Ex GST, after cancellations, RTO, CIR and returns.' },
      { key: 'atRisk', label: 'Revenue at risk', value: fmt(atRiskRev), raw: atRiskRev, sub: share(atRiskRev), delta: chg(atRiskRev, prevAtRiskEst), lowerIsBetter: true,
        info: 'RTO + return + cancelled + CIR revenue. The previous-period figure is an estimate (previous RTO + CIR orders share of previous gross).' },
      { key: 'aov', label: 'AOV', value: rupee(aov), raw: aov, sub: scopedAOV > 0 ? `6 channels: ${rupee(scopedAOV)}` : 'All channels', delta: aovDelta,
        info: `Gross revenue ÷ orders over all channels, the same as the Overview. For D2C, Amazon Seller Central, Myntra, Flipkart, Firstcry and CRED only it is ${rupee(scopedAOV)}.` },
      { key: 'dailyNet', label: 'Daily avg net', value: fmt(dailyNet), raw: dailyNet, sub: `over ${nDays} days`, delta: chg(dailyNet, prevNet / (nDays || 1)),
        info: `Net revenue ÷ ${nDays} days, against the previous period's net revenue ÷ the same number of days.` },
      { key: 'asp', label: 'ASP', value: rupee(asp), raw: asp, sub: scopedASP > 0 ? `6 channels: ${rupee(scopedASP)}` : 'All channels', delta: aspDelta,
        info: `Gross revenue ÷ units over all channels, the same as the Overview. For the six channels named under AOV it is ${rupee(scopedASP)}.` },
      { key: 'gst', label: 'GST', value: fmt(gstCollected), raw: gstCollected, sub: share(gstCollected), delta: chg(gstCollected, prevGST),
        info: 'GST collected.' },
      { key: 'repeat', label: 'Repeat rate', value: repeatOv ? `${repeatOv.value.toFixed(1)}%` : (cust ? '—' : `${repeatRate.toFixed(1)}%`), raw: repeatOv ? repeatOv.value : repeatRate,
        sub: repeatOv ? `D2C · all channels ${repeatRate.toFixed(1)}%` : 'D2C customers', delta: repeatOv ? repeatOv.delta : (cust ? null : (prevRepeatRate == null ? null : repeatRate - prevRepeatRate)), unit: 'pts',
        info: `Share of D2C (Shopify) customers who ordered more than once, the same figure as the Overview and the Customer page. Counting customers across all channels in this data gives ${repeatRate.toFixed(1)}% (${repeatCusts.toLocaleString('en-IN')} of ${nCusts.toLocaleString('en-IN')}). Change is in points.` },
      { key: 'returnPct', label: 'Returns %', value: `${retPct.toFixed(1)}%`, raw: retPct, sub: `${fmt(om ? totalRev * retPct / 100 : returnNumeratorRev)} of gross`,
        delta: ovPrev ? (ovPrev.totalReturnPct != null ? retPct - ovPrev.totalReturnPct : null) : (prevRetPct == null ? null : chg(returnPct, prevRetPct)), unit: ovPrev ? 'pts' : '%', lowerIsBetter: true, status: desktopStatus('returnPct', retPct),
        info: retParts
          ? `Cancellations + RTO & returns + CIR (customer-initiated returns), as a share of gross revenue: ${fmt(retParts.cancel)} + ${fmt(retParts.rto)} + ${fmt(retParts.cir)} = ${fmt(retParts.cancel + retParts.rto + retParts.cir)}. Same as the Overview breakdown. Change is in points.`
          : 'Cancellations + RTO & returns + CIR as a share of gross revenue.' },
    ],
  }
}
