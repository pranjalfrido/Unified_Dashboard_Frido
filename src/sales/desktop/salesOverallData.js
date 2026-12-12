// Sales > Overall, desktop tiles. Same variables and formulas as the existing AllTab tiles (numbers must not change);
// only the presentation is new. delta = percent change vs the previous period (null when there is no usable previous value,
// same rule as the old chgBadge: previous < 1 or |change| > 999 % is hidden).
import { fmt } from '../../overview/desktop/money.js'
import { desktopStatus } from '../../config/metricTargets.js'

const chg = (cur, prev) => {
  if (!prev || Math.abs(prev) < 1) return null
  const p = (cur - prev) / prev * 100
  return Math.abs(p) > 999 ? null : p
}
const rupee = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`

export function overallTilesV2(v) {
  const { totalRev = 0, netRevenueCalc = 0, prevExcRev = 0, prevRev = 0, nDays = 1, atRiskRev = 0, prevOrders = 0, prevRtoOrders = 0, prevCirOrders = 0,
    scopedAOV = 0, prevScopedAOV = 0, scopedASP = 0, prevScopedASP = 0, gstCollected = 0, prevGST = 0, repeatCusts = 0, nCusts = 0, prevRepeatCusts = 0, prevNCusts = 0,
    returnNumeratorRev = 0, prevRtoRev = 0, prevCirRev = 0, momRev = 0, yoyRev = 0, nOrders = 0, aspQtyAll = 0, prevDailyAvg = 0 } = v
  const share = x => (totalRev > 0 ? `${(x / totalRev * 100).toFixed(1)}% of gross` : '0% of gross')
  const prevAtRiskEst = prevOrders > 0 ? (prevRtoOrders + prevCirOrders) / prevOrders * prevRev : 0
  const returnPct = totalRev > 0 ? returnNumeratorRev / totalRev * 100 : 0
  const prevRetPct = prevRev > 0 ? (prevRtoRev + prevCirRev) / prevRev * 100 : null
  const repeatRate = nCusts ? repeatCusts / nCusts * 100 : 0
  const prevRepeatRate = prevNCusts > 0 ? prevRepeatCusts / prevNCusts * 100 : null
  const dailyNet = netRevenueCalc / (nDays || 1)
  return {
    hero: {
      value: fmt(totalRev), raw: totalRev,
      sub: `${nOrders.toLocaleString('en-IN')} orders · ${aspQtyAll.toLocaleString('en-IN')} units`,
      compare: [momRev > 0 && { label: 'MoM', delta: chg(totalRev, momRev) }, yoyRev > 0 && { label: 'YoY', delta: chg(totalRev, yoyRev) }].filter(Boolean),
    },
    tiles: [
      { key: 'net', label: 'Net revenue', value: fmt(netRevenueCalc), raw: netRevenueCalc, sub: share(netRevenueCalc), delta: chg(netRevenueCalc, prevExcRev),
        info: 'Ex GST, after cancellations, RTO, CIR and returns.' },
      { key: 'atRisk', label: 'Revenue at risk', value: fmt(atRiskRev), raw: atRiskRev, sub: share(atRiskRev), delta: chg(atRiskRev, prevAtRiskEst), lowerIsBetter: true,
        info: 'RTO + return + cancelled + CIR revenue. The previous-period figure is an estimate (previous RTO + CIR orders share of previous gross).' },
      { key: 'aov', label: 'AOV', value: rupee(scopedAOV), raw: scopedAOV, sub: 'Select channels only', delta: chg(scopedAOV, prevScopedAOV),
        info: 'Gross revenue ÷ orders, for D2C, Amazon Seller Central, Myntra, Flipkart, Firstcry and CRED only.' },
      { key: 'dailyNet', label: 'Daily avg net revenue', value: fmt(dailyNet), raw: dailyNet, sub: `over ${nDays} days`, delta: chg(dailyNet, prevDailyAvg),
        info: `Net revenue ÷ ${nDays} days. The previous-period figure is previous gross ÷ days (existing behaviour of this page).` },
      { key: 'asp', label: 'ASP', value: rupee(scopedASP), raw: scopedASP, sub: 'Select channels only', delta: chg(scopedASP, prevScopedASP),
        info: 'Gross revenue ÷ units, same channels as AOV.' },
      { key: 'gst', label: 'GST', value: fmt(gstCollected), raw: gstCollected, sub: share(gstCollected).replace('of gross', 'of gross rev'), delta: chg(gstCollected, prevGST),
        info: 'GST collected.' },
      { key: 'repeat', label: 'Repeat customer rate', value: `${repeatRate.toFixed(1)}%`, raw: repeatRate, sub: `${repeatCusts.toLocaleString('en-IN')} of ${nCusts.toLocaleString('en-IN')}`,
        delta: prevRepeatRate == null ? null : repeatRate - prevRepeatRate, unit: 'pts', info: 'Customers with more than one order ÷ all customers. Change is in points.' },
      { key: 'returnPct', label: 'Returns %', value: `${returnPct.toFixed(1)}%`, raw: returnPct, sub: `${fmt(returnNumeratorRev)} of ${fmt(totalRev)} gross`,
        delta: prevRetPct == null ? null : chg(returnPct, prevRetPct), lowerIsBetter: true, status: desktopStatus('returnPct', returnPct),
        info: 'Cancelled + RTO + return + CIR revenue ÷ gross revenue. The previous-period figure counts RTO + CIR only.' },
    ],
  }
}
