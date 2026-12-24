import { makeAction, linkButton, inrShort, nameList } from '../../actions/actionModel.js'
import { chLabel } from './overviewDesktopData.js'

// "Top actions" on the Overview: each existing "Needs attention" card (attentionRules.js, numbers unchanged) gets Why, Action and Owner,
// using only data the Overview already holds. Cards from the other pages arrive through src/actions/actionsStore.js.
// perm = the same access keys the bell alerts use; nav = where the card belongs.
const SALES_PERM = k => `sales:${String(k).toLowerCase().replace('offline_sales', 'offline').replace(/^d2c$/, 'shopify')}`
const salesNav = k => ({ page: 'sales', sub: String(k).toLowerCase().replace('offline_sales', 'offline').replace(/^d2c$/, 'shopify') })

export function attentionToActions(cards, { chMap = {}, prevChMap = {}, inv = null, skuRows = [] } = {}) {
  return (cards || []).map(c => {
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
      const action = grow ? `Keep stock and ad budget ready for ${chLabel(k)}`
        : ordersDriven === false ? `Check discounts and combos on ${chLabel(k)}: order value fell ${Math.abs(aovPct).toFixed(0)}%`
        : `Open ${chLabel(k)} and check the top SKUs' stock, listing and ad spend`
      return makeAction({ ...base, why, action, owner: grow ? 'Sales' : (ordersDriven === false ? 'Category' : 'Sales'), perm: SALES_PERM(k), nav: salesNav(k), button: linkButton(`Open ${chLabel(k)}`, salesNav(k)) })
    }
    if (c.id === 'stock') {
      // the at-risk SKUs that sell the most (the card counts them among the top 50 sellers), not the first ones in file order
      const rev = skuRows.reduce((m, r) => m.set(String(r.sku).trim().toLowerCase(), (m.get(String(r.sku).trim().toLowerCase()) || 0) + (r.rev || 0)), new Map())
      const top = (inv?.skus || []).filter(s => ['Critical', 'Low', 'Out of Stock'].includes(s.stockStatus) && rev.get(String(s.sku).trim().toLowerCase()) > 0)
        .sort((a, b) => rev.get(String(b.sku).trim().toLowerCase()) - rev.get(String(a.sku).trim().toLowerCase())).slice(0, 3).map(s => s.sku)
      return makeAction({ ...base, why: c.lines?.[0] || '', action: top.length ? `Reorder first: ${nameList(top)} (your best sellers among them)` : 'Reorder the Critical and Out of stock SKUs, biggest sellers first', owner: 'Supply', perm: 'inventory', nav: { page: 'inventory' }, button: linkButton('Open Inventory', { page: 'inventory' }) })
    }
    if (c.id === 'returns') {
      return makeAction({ ...base, why: (c.lines || []).join(' · '), action: 'Open Return analysis and fix the top reason for the worst products', owner: 'Category', perm: 'sales', nav: { page: 'sales' }, button: linkButton('Open Sales', { page: 'sales' }) })
    }
    if (c.id === 'sla') {
      return makeAction({ ...base, impactInr: null, why: (c.lines || []).join(' · '), action: 'Raise the slowest courier on Logistics and review its pincodes', owner: 'Logistics', perm: 'logistics', nav: { page: 'logistics' }, button: linkButton('Open Logistics', { page: 'logistics' }) })
    }
    return makeAction({ ...base, action: c.link?.label || 'Open', owner: 'Sales', nav: { page: c.link?.page || 'sales' }, button: linkButton(c.link?.label || 'Open', { page: c.link?.page || 'sales' }) })
  }).filter(Boolean)
}
export { inrShort }
