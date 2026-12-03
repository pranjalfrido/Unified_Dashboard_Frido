// The P&L sub-pages, in one list (docs/PRODUCT_COST_MOBILE_PROMPT.md §1). Used by the desktop sidebar flyout (label) and
// the phone header's title switcher (short, desc, icon). A future P&L page is one more entry here; `needs` names the
// permission it requires ('product-cost' = admins or pnl:product-cost). A user with one page sees no flyout and no ▾.
export const PNL_PAGES = [
  { id: 'channel', label: 'Channel-wise P&L', short: 'P&L', desc: 'By channel · revenue to CM2', icon: '₹' },
  { id: 'product-cost', label: 'Product Cost Analysis', short: 'Product Cost', desc: 'COGS per SKU from purchase ledgers', icon: '◧', needs: 'product-cost' },
]

export const pnlPagesFor = ({ canProductCost = false } = {}) => PNL_PAGES.filter(p => !p.needs || (p.needs === 'product-cost' && canProductCost))
