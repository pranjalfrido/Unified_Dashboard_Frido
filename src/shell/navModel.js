import { pathForNav } from './navPaths.js'

// The desktop sidebar's items, built from what the person may open. The access rules are the SAME ones the
// old Sidebar applies (App.jsx `Sidebar` items filter); this file only grants nothing of its own.
//   deps.access: { sales, ads, pnl, cost, docs, inward, inventory } — each (allowedTabs) => boolean
//   deps.pnlPagesFor, deps.go: { setPage, setInvTab, pnlSub }, deps.defaults: { sales, pnl, ads }
export const NAV_GROUPS = [
  { label: 'Analyse', ids: ['overview', 'sales', 'pnl', 'ads'] },
  { label: 'Operate', ids: ['inventory', 'logistics', 'customer'] },
  { label: 'Workspace', ids: ['documents', 'ask', 'feedback', 'usage-analytics'] },
]
const LABELS = { overview: 'Overview', sales: 'Sales', pnl: 'P&L', ads: 'Ads', inventory: 'Inventory', logistics: 'Logistics', customer: 'Customer', documents: 'Documents', ask: 'NavAI', feedback: 'Inbox', 'usage-analytics': 'Usage Analytics' }

export function canSee(id, tabs, d) {
  const { access, canProductCost } = d
  if (id === 'feedback') return true
  // Admins always have it; anyone else needs the 'usage-analytics' permission key granted explicitly
  // (same gate App.jsx's render block uses).
  if (id === 'usage-analytics') return !!d.isAdmin || !!(tabs && tabs.includes('usage-analytics'))
  if (!tabs) return true
  if (id === 'sales') return access.sales(tabs)
  if (id === 'ads') return access.ads(tabs)
  if (id === 'pnl') return access.pnl(tabs) || !!canProductCost
  if (id === 'logistics') return tabs.includes('logistics') || access.cost(tabs) || access.courierAlloc(tabs)
  if (id === 'inventory') return access.inventory(tabs)
  if (id === 'customer') return tabs.includes('customer') || tabs.includes('customer:support') || tabs.includes('customer:agent-activity')
  if (id === 'documents') return access.docs(tabs)
  return tabs.includes(id)
}

export function buildNavModel(d) {
  const { allowedTabs: tabs, page, invTab, pnlSub, access, go, defaults, badges = {} } = d
  const sub = (id, label, href, active, onSelect) => ({ id, label, href, active, onSelect })
  const items = {}
  for (const id of Object.keys(LABELS)) {
    if (!canSee(id, tabs, d)) continue
    const it = { id, label: LABELS[id], href: pathForNav(id), active: page === id, subs: [], badge: badges[id] || null, onSelect: () => go.setPage(id) }
    if (id === 'sales') it.href = pathForNav('sales', defaults.sales, 'overall')
    if (id === 'ads') it.href = pathForNav('ads', defaults.ads)
    if (id === 'pnl') {
      it.href = pathForNav('pnl', defaults.pnl)
      const cur = pnlSub === 'product-cost' ? 'product-cost' : 'channel'
      it.onSelect = () => go.pnlSub('channel')
      it.subs = d.pnlPagesFor({ canChannel: access.pnl(tabs), canProductCost: d.canProductCost }).map(x => sub(x.id, x.label, x.id === 'product-cost' ? pathForNav('pnl', 'product-cost') : pathForNav('pnl', defaults.pnl), page === 'pnl' && cur === x.id, () => go.pnlSub(x.id)))
    }
    if (id === 'inventory') {
      const health = !tabs || tabs.includes('inventory') || tabs.includes('inventory:detail')
      const sales = !tabs || tabs.includes('inventory:sales')
      const inward = access.inward(tabs)
      const demand = access.demand ? access.demand(tabs) : false
      const first = health ? 'health' : sales ? 'sales' : inward ? 'inward' : 'demand'
      it.href = pathForNav('inventory', first)
      it.onSelect = () => { go.setPage('inventory'); go.setInvTab(first) }
      it.subs = [
        ...(health ? [sub('health', 'Health', pathForNav('inventory', 'health'), page === 'inventory' && invTab === 'health', () => { go.setPage('inventory'); go.setInvTab('health') })] : []),
        ...(sales ? [sub('sales', 'Sales & allocation', pathForNav('inventory', 'sales'), page === 'inventory' && invTab === 'sales', () => { go.setPage('inventory'); go.setInvTab('sales') })] : []),
        ...(inward ? [sub('inward', 'Inward', pathForNav('inventory', 'inward'), page === 'inventory' && invTab === 'inward', () => { go.setPage('inventory'); go.setInvTab('inward') })] : []),
        ...(inward ? [sub('incoming', 'POs', pathForNav('inventory', 'incoming'), page === 'inventory' && invTab === 'incoming', () => { go.setPage('inventory'); go.setInvTab('incoming') })] : []),
        ...(demand ? [sub('demand', 'Demand planning', pathForNav('inventory', 'demand'), page === 'inventory' && invTab === 'demand', () => { go.setPage('inventory'); go.setInvTab('demand') })] : []),
      ]
    }
    if (id === 'logistics') {
      const perf = !tabs || tabs.includes('logistics')
      const cost = !tabs || access.cost(tabs)
      const alloc = !tabs || access.courierAlloc(tabs)
      const first = perf ? 'logistics' : cost ? 'logistics-cost' : 'courier-allocation'
      it.href = pathForNav(first)
      it.onSelect = () => go.setPage(first)
      it.active = page === 'logistics' || page === 'logistics-cost' || page === 'courier-allocation' || page === 'cn-received'
      it.subs = [
        ...(perf ? [sub('logistics', 'Performance', pathForNav('logistics'), page === 'logistics', () => go.setPage('logistics'))] : []),
        ...(cost ? [sub('logistics-cost', 'Cost', pathForNav('logistics-cost'), page === 'logistics-cost' || page === 'cn-received', () => go.setPage('logistics-cost'))] : []),
        ...(alloc ? [sub('courier-allocation', 'Courier allocation', pathForNav('courier-allocation'), page === 'courier-allocation', () => go.setPage('courier-allocation'))] : []),
      ]
    }
    if (id === 'customer') {
      const intel = !tabs || tabs.includes('customer')
      const support = !tabs || tabs.includes('customer:support')
      const agent = !tabs || tabs.includes('customer:agent-activity')
      const first = intel ? 'customer' : support ? 'customer-support' : 'agent-activity'
      it.href = pathForNav(first)
      it.onSelect = () => go.setPage(first)
      it.active = page === 'customer' || page === 'customer-support' || page === 'agent-activity'
      it.subs = [
        ...(intel ? [sub('customer', 'Customer Intelligence', pathForNav('customer'), page === 'customer', () => go.setPage('customer'))] : []),
        ...(support ? [sub('customer-support', 'Customer Support', pathForNav('customer-support'), page === 'customer-support', () => go.setPage('customer-support'))] : []),
        ...(agent ? [sub('agent-activity', 'Agent Activity', pathForNav('agent-activity'), page === 'agent-activity', () => go.setPage('agent-activity'))] : []),
      ]
    }
    if (it.subs.length < 2) it.subs = [] // one sub-page: no sub-menu (same as the old flyouts)
    items[id] = it
  }
  return NAV_GROUPS.map(g => ({ label: g.label, items: g.ids.map(id => items[id]).filter(Boolean) })).filter(g => g.items.length)
}
