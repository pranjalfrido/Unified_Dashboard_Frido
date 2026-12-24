// Pure data for the desktop Marketing + Customers row. No new formulas: spend and platform ROAS are the Ads payload's own
// fields; the ROAS headline is the one the Overview already used (ex-GST sales of the channels that run ads ÷ total spend);
// CAC, LTV, LTV:CAC and the customer counts are the /api/customer `kpis` fields.
import { CUSTOMER_RULES } from '../../config/metricTargets.js'
import { OVERALL_CHANNELS } from '../../ads/adsData.js'

const pctChange = (a, b) => (b > 0 && a != null ? (a - b) / b * 100 : null)

// Same numbers as the Ads page "All" view (AdsTab in App.jsx): channel groups come from OVERALL_CHANNELS, spend is the sum of
// the platform totals (+ CRED's additional spend), and ROAS is the channel's total sales ex GST ÷ that spend (the "total-sales ROAS").
export const ROAS_FORMULA = "Total-sales ROAS, the same number as the Ads page: ex-GST sales of the channels that run ads (D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED) divided by total ad spend. It uses all of a channel's sales, not only ad-attributed sales, and ex-GST sales, so it is lower than gross revenue ÷ spend."

export function marketingData({ ads = {}, chMap = {}, prevChMap = {}, cred = {}, custKpis = {}, custPrev = {}, prevFallback = {} }) {
  const totals = ads.totals || [], prevT = ads.prevTotals || {}
  const credExtra = cred.additionalSpend || 0
  const spend = totals.reduce((s, x) => s + (x.spend || 0), 0) + credExtra
  const prevSpend = Object.values(prevT).reduce((s, x) => s + (x?.spend || 0), 0) // CRED's extra spend has no previous value in the payload
  const salesExc = k => chMap[k]?.excRev || 0
  const channelSales = OVERALL_CHANNELS.reduce((s, c) => s + salesExc(c.sales), 0) + salesExc('CRED')
  const roas = spend > 0 ? channelSales / spend : null
  // Ad spend % of sales: same two figures as ROAS (spend and ex-GST sales of the channels that run ads), so it is 1 / ROAS.
  // Previous period: the Ads page's own previous ex-GST sales per channel (prevChMap, with the shopify / amazon / flipkart payload fallbacks).
  const prevExc = c => prevChMap[c.sales]?.excRev || prevFallback[c.sales] || 0
  const prevChannelSales = OVERALL_CHANNELS.reduce((s, c) => s + prevExc(c), 0)
  const spendPct = spend > 0 && channelSales > 0 ? spend / channelSales * 100 : null
  const prevSpendPct = prevSpend > 0 && prevChannelSales > 0 ? prevSpend / prevChannelSales * 100 : null
  const spendPctDelta = spendPct != null && prevSpendPct != null ? spendPct - prevSpendPct : null
  const rows = OVERALL_CHANNELS.map(c => {
    const t = totals.filter(x => c.platforms.includes(x.platform))
    const sp = t.reduce((s, x) => s + (x.spend || 0), 0)
    const prevHas = c.platforms.some(p => prevT[p])
    const ps = c.platforms.reduce((s, p) => s + (prevT[p]?.spend || 0), 0)
    return { key: c.key, name: c.key === 'D2C' ? 'D2C (Meta + Google)' : c.label, spend: sp, delta: prevHas ? pctChange(sp, ps) : null, sales: salesExc(c.sales) }
  })
  if (credExtra > 0) rows.push({ key: 'CRED', name: 'CRED', spend: credExtra, delta: null, sales: salesExc('CRED') })
  const shown = rows.filter(r => r.spend > 0).map(r => ({ ...r, share: spend > 0 ? r.spend / spend * 100 : 0, roas: r.spend > 0 ? r.sales / r.spend : null })).sort((a, b) => b.spend - a.spend)
  return {
    spend, prevSpend, spendDelta: pctChange(spend, prevSpend), roas, channelSales, spendPct, spendPctDelta,
    // previous ROAS needs previous ex-GST sales per channel, which the payload does not carry for every channel: no ▲/▼ rather than a guess
    roasDelta: null,
    cac: custKpis.cac > 0 ? custKpis.cac : null, cacDelta: custKpis.cac > 0 ? pctChange(custKpis.cac, custPrev.cac) : null,
    rows: shown, rowsSpend: shown.reduce((s, r) => s + r.spend, 0),
  }
}

export function customersData({ kpis = {}, prev = {} }) {
  const n = kpis.totalCustomers || 0
  const opc = k => (k.totalCustomers > 0 ? (k.totalOrders || 0) / k.totalCustomers : null)
  const repeatRev = kpis.repeatRevenue || 0, newRev = Math.max(0, (kpis.grossSales || 0) - repeatRev)
  const ltvCac = kpis.ltvCac > 0 ? kpis.ltvCac : null
  return {
    loaded: n > 0, newRev, repeatRev, grossSales: kpis.grossSales || 0,
    customers: { value: n, delta: pctChange(n, prev.totalCustomers) },
    newCust: { value: kpis.newCustomers || 0, share: n > 0 ? (kpis.newCustomers || 0) / n * 100 : null, delta: pctChange(kpis.newCustomers, prev.newCustomers) },
    repeat: { value: kpis.repeatRate != null ? kpis.repeatRate * 100 : null, delta: kpis.repeatRate != null && prev.repeatRate != null ? (kpis.repeatRate - prev.repeatRate) * 100 : null },
    opc: { value: opc(kpis), delta: opc(kpis) != null && opc(prev) != null ? pctChange(opc(kpis), opc(prev)) : null },
    ltv: { value: kpis.ltv12 > 0 ? kpis.ltv12 : null, delta: null },
    ltvCac: { value: ltvCac, delta: ltvCac != null && prev.ltvCac > 0 ? pctChange(ltvCac, prev.ltvCac) : null, ok: ltvCac != null ? ltvCac >= CUSTOMER_RULES.ltvCacMin : null },
  }
}
