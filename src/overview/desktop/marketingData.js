// Pure data for the desktop Marketing + Customers row. No new formulas: spend and platform ROAS are the Ads payload's own
// fields; the ROAS headline is the one the Overview already used (ex-GST sales of the channels that run ads ÷ total spend);
// CAC, LTV, LTV:CAC and the customer counts are the /api/customer `kpis` fields.
import { CUSTOMER_RULES } from '../../config/metricTargets.js'

const ADS_CHANNELS = ['Shopify', 'Amazon', 'Blinkit', 'Zepto', 'Instamart', 'Myntra', 'Flipkart']
const pctChange = (a, b) => (b > 0 && a != null ? (a - b) / b * 100 : null)

export function marketingData({ ads = {}, chMap = {}, prevChMap = {}, custKpis = {}, custPrev = {} }) {
  const totals = ads.totals || [], prevT = ads.prevTotals || {}
  const spend = totals.reduce((s, x) => s + (x.spend || 0), 0)
  const prevSpend = Object.values(prevT).reduce((s, x) => s + (x?.spend || 0), 0)
  const net = m => ADS_CHANNELS.reduce((s, k) => s + (m[k]?.excRev || 0), 0)
  const roas = spend > 0 ? net(chMap) / spend : null
  const prevNet = net(prevChMap)
  const prevRoas = prevSpend > 0 && prevNet > 0 ? prevNet / prevSpend : null
  const groups = {}
  totals.forEach(t => {
    if (!(t.spend > 0)) return // a platform with no spend is not listed
    const isMG = t.platform === 'Meta' || t.platform === 'Google'
    const key = isMG ? 'Meta + Google' : t.platform
    const g = groups[key] || (groups[key] = { key, name: key, spend: 0, prevSpend: 0, adRev: 0, hasPrev: false })
    g.spend += t.spend
    g.adRev += t.revenue || 0
    if (prevT[t.platform]) { g.prevSpend += prevT[t.platform].spend || 0; g.hasPrev = true }
    g.platformRoas = t.roas > 0 ? t.roas : null
  })
  const rows = Object.values(groups).map(g => ({
    ...g, share: spend > 0 ? g.spend / spend * 100 : 0, delta: g.hasPrev ? pctChange(g.spend, g.prevSpend) : null,
    // Meta + Google report no revenue of their own: use the customer API's D2C ROAS (D2C ex-GST sales ÷ Meta + Google spend).
    roas: g.key === 'Meta + Google' ? (custKpis.roas > 0 ? custKpis.roas : null) : g.platformRoas,
  })).sort((a, b) => b.spend - a.spend)
  return {
    spend, prevSpend, spendDelta: pctChange(spend, prevSpend), roas, roasDelta: roas != null && prevRoas != null ? pctChange(roas, prevRoas) : null,
    cac: custKpis.cac > 0 ? custKpis.cac : null, cacDelta: custKpis.cac > 0 ? pctChange(custKpis.cac, custPrev.cac) : null,
    rows, rowsSpend: rows.reduce((s, r) => s + r.spend, 0),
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
