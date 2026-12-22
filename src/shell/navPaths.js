// URL for a page + sub-pages. This is the exact rule App.jsx's goTo() used inline; goTo now calls this, so the
// sidebar's real <a href> links and the router always agree.
export function pathForNav(page, sub, sub2) {
  if (page === 'courier-allocation') return '/logistics/courier_allocation'
  if (page === 'cn-received') return '/logistics/cn_received'
  if (page === 'logistics-cost') return '/logistics/cost_analytics'
  if (page === 'logistics') return '/logistics/performance_analytics'
  if (page === 'inventory') return `/inventory/${sub === 'health' ? 'inventory_health' : sub === 'sales' ? 'sales_allocation' : (sub || 'inventory_health')}`
  if (page === 'sales') return sub2 ? `/sales/${sub || 'all'}/${sub2}` : `/sales/${sub || 'all'}`
  if (page === 'pnl') return sub === 'product-cost' && sub2 ? `/pnl/product-cost/${sub2}` : `/pnl/${sub || 'all'}`
  if (page === 'ads') return sub ? `/ads/${sub}` : '/ads'
  return `/${page}`
}
