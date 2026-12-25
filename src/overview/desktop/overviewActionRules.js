import { makeAction, linkButton, inrShort, nameList, skuLabel } from '../../actions/actionModel.js'
import { chLabel } from './overviewDesktopData.js'

// "Top actions" on the Overview: each existing "Needs attention" card (attentionRules.js, numbers unchanged) gets Why, Action and Owner,
// using only data the Overview already holds. Cards from the other pages arrive through src/actions/actionsStore.js.
// perm = the same access keys the bell alerts use; nav = where the card belongs.
const SALES_PERM = k => `sales:${String(k).toLowerCase().replace('offline_sales', 'offline').replace(/^d2c$/, 'shopify')}`
const salesNav = k => ({ page: 'sales', sub: String(k).toLowerCase().replace('offline_sales', 'offline').replace(/^d2c$/, 'shopify') })

// days = length of the selected range: the drop / returns cards hold the range total, so their ₹ is turned into a weekly loss (total / days x 7).
// Without days the total stays a one-off snapshot ('once').
export function attentionToActions(cards, { chMap = {}, prevChMap = {}, inv = null, skuRows = [], days = 0 } = {}) {
  return (cards || []).map(c => {
    const lossWeek = days > 0 && c.impact > 0 ? { impactInr: c.impact / days * 7, impactKind: 'loss', impactPer: 'week' } : { impactInr: c.impact, impactKind: 'loss', impactPer: 'once' }
    const base = { id: `ov-${c.id}`, page: 'overview', severity: c.severity, problem: c.title, impactInr: c.impact }
    if (c.id.startsWith('drop-') || c.id.startsWith('grow-')) {
      const k = c.id.replace(/^(drop|grow)-/, ''), cur = chMap[k] || {}, prev = prevChMap[k] || {}
      const ordPct = prev.orders > 0 ? (cur.orders - prev.orders) / prev.orders * 100 : null
      const aovC = cur.orders > 0 ? cur.rev / cur.orders : null, aovP = prev.orders > 0 ? prev.rev / prev.orders : null
      const aovPct = aovC != null && aovP ? (aovC - aovP) / aovP * 100 : null
      const grow = c.id.startsWith('grow-')
      const ordersDriven = ordPct != null && aovPct != null ? Math.abs(ordPct) >= Math.abs(aovPct) : null
      const why = ordersDriven == null ? '' : ordersDriven ? `Orders ${ordPct >= 0 ? 'up' : 'down'} ${Math.abs(ordPct).toFixed(0)}%, order value ${aovPct >= 0 ? 'up' : 'down'} ${Math.abs(aovPct).toFixed(0)}%`
        : `Order value ${aovPct >= 0 ? 'up' : 'down'} ${Math.abs(aovPct).toFixed(0)}%, orders ${ordPct >= 0 ? 'up' : 'down'} ${Math.abs(ordPct).toFixed(0)}%`
      // Only the growth card (shown nowhere in the panel, kept for the data) is built here: a channel-down card with no named SKU is not an action.
      // The named version comes from the Sales rules (sales-<channel>-drop: the SKUs that fell, their stock and listing).
      if (!grow) return null
      return makeAction({ ...base, ...lossWeek, impactKind: 'atRisk', why, action: `Keep stock and ad budget ready for ${chLabel(k)}`, owner: 'Sales', perm: SALES_PERM(k), nav: salesNav(k), button: linkButton(`Open ${chLabel(k)}`, salesNav(k)) })
    }
    if (c.id === 'stock') {
      // the at-risk SKUs that sell the most (the card counts them among the top 50 sellers), not the first ones in file order
      const kk = x => String(x).trim().toLowerCase()
      const agg = skuRows.reduce((m, r) => { const e = m.get(kk(r.sku)) || { rev: 0, units: 0, sub: '' }; e.rev += r.rev || 0; e.units += r.units || 0; e.sub = e.sub || r.subCategory || ''; return m.set(kk(r.sku), e) }, new Map())
      const risk = (inv?.skus || []).filter(s => ['Critical', 'Low', 'Out of Stock'].includes(s.stockStatus) && agg.get(kk(s.sku))?.rev > 0)
        .sort((a, b) => agg.get(kk(b.sku)).rev - agg.get(kk(a.sku)).rev)
      const top = risk.slice(0, 3).map(s => skuLabel(s.sku, agg.get(kk(s.sku)).sub || s.subCategory))
      // ₹ of sales a week at risk = avg sale x the SKU's own ASP in the selected range (rev / units) x 7, over the at-risk selling SKUs
      const priced = risk.filter(s => agg.get(kk(s.sku)).units > 0 && s.avgSale > 0)
      const weekRisk = priced.length ? priced.reduce((t, s) => { const e = agg.get(kk(s.sku)); return t + s.avgSale * (e.rev / e.units) * 7 }, 0) : null
      if (!top.length) return null // no SKU to name: not an action
      return makeAction({ ...base, impactInr: weekRisk ?? base.impactInr, impactKind: 'atRisk', impactPer: 'week', why: c.lines?.[0] || '', action: `Reorder first (before open POs / inbound): ${nameList(top)} (your best sellers among them)`, owner: 'Supply', perm: 'inventory', nav: { page: 'inventory' }, button: linkButton('Open Inventory', { page: 'inventory' }) })
    }
    if (c.id === 'returns' || c.id === 'sla') return null // generic (no SKU / courier named): the Sales and Logistics rules give the named cards
    return null
  }).filter(Boolean)
}
export { inrShort }
