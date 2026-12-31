// Shared look + helpers of the Target plan sections (laptop and phone). Colours / spacing follow net_target/mockups/target_plan_v2.html.
export const rs = v => {
  if (v == null || !isFinite(v)) return '–'
  const a = Math.abs(v), s = v < 0 ? '-' : ''
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)} L`
  if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(1)} K`
  return `${s}₹${Math.round(a)}`
}
export const rsSigned = v => (v >= 0 ? '+' : '-') + rs(Math.abs(v))
export const crPlain = v => (Math.abs(v) / 1e7).toFixed(2)
export const unit = v => `₹${Math.round(v).toLocaleString('en-IN')}`
export const n0 = v => Math.round(v).toLocaleString('en-IN')

// Where a lever's button goes: [page, sub, sub2] for onOpenPage.
export const leverAction = l => {
  if (l.id === 'push') return { label: 'Open Ads', args: ['ads'] }
  if (l.id === 'unblock') return { label: 'Open Inventory health', args: ['inventory', 'inventory_health'] }
  if (l.id === 'returns') return { label: 'Open Sales', args: ['sales', 'all'] }
  const g = l.items?.[0]?.group
  const sub = { amazon: 'amazon', offline: 'offline', d2c: 'shopify', ebo: 'ebo', quick: 'blinkit', marketplace: 'flipkart' }[g] || 'all'
  return { label: l.items?.[0]?.label ? `Open ${l.items[0].label.split(' · ')[0]}` : 'Open Sales', args: ['sales', sub] }
}
// One specific line per lever, built from its items.
export function leverLine(l) {
  const it = l.items || []
  if (!it.length) return l.id === 'recovery' ? 'Every channel is on its target.' : l.id === 'push' ? 'No product has enough extra stock to push.' : 'Nothing to do right now.'
  const top = it.slice(0, 3)
  if (l.id === 'push') return `${top.map(i => i.subCategory || i.sku).join(', ')}${it.length > 3 ? ` and ${it.length - 3} more` : ''}: extra stock to push with ads (${top.map(i => `${i.subCategory || i.sku} ${n0(i.extra)} units`).join(', ')}).`
  if (l.id === 'unblock') {
    const tr = it.reduce((a, i) => a + (i.transfer || 0), 0), raw = it.reduce((a, i) => a + (i.raw || 0), 0)
    const parts = [tr > 0 && `move ${n0(tr)} units between warehouses`, raw > 0 && `finish ${n0(raw)} units of raw stock`].filter(Boolean).join(', ')
    return `${it.length} top seller${it.length > 1 ? 's' : ''} short of stock (${top.map(i => i.subCategory || i.sku).join(', ')}): ${parts}.`
  }
  if (l.id === 'returns') return `${top.map(i => `${i.channel} ${i.rate.toFixed(1)}% vs ${i.limit}% limit`).join(', ')}${it.length > 3 ? ` and ${it.length - 3} more` : ''}. Net only: gross does not change.`
  const r = it[0]
  return `${r.label} is at ${Math.round(r.pct)}% of its target (${rs(r.gap)} short): fix listings and ads to win part of it back.`
}


// One stock row for both pages (laptop and phone share this, so the two always say the same thing): short and excess are summed SKU by SKU.
export const SHORT_NOTE = 'Short (before open POs/inbound — inbound data not loaded)'
export const SHORT_TIP = 'Shortage = the sum of each product\'s own shortfall (units the plan needs minus ready + unblocked raw stock, product by product). A surplus in one product does not offset a shortage in another. Counted before open POs / inbound — inbound data is not loaded.'
export function stockLabel(r) {
  const cover = r.cover == null ? 0 : r.cover
  const short = r.short > 0
  const tone = short ? (cover >= 0.85 ? 'warn' : 'bad') : 'good'
  return {
    label: short ? `Short ${n0(r.short)}` : 'Covered',
    sub: r.excess > 0 ? `${n0(r.excess)} excess in other products` : '',
    tone, cover, tip: short ? `${r.excess > 0 ? `Other products in this category have ${n0(r.excess)} extra units — not counted against the shortage. ` : ''}${SHORT_TIP}` : undefined,
  }
}
