import { C } from '../utils.js'

// P&L sub-pages (laptop): Channel-wise P&L (the existing page) and Product Cost Analysis (admin-only).
// Rendered only for users who can open Product Cost Analysis, so everyone else sees the P&L exactly as before.
export default function PnlSubPageSwitch({ active, onChannel, onProductCost }) {
  const btn = on => ({
    fontSize: 13, fontWeight: on ? 700 : 600, padding: '6px 14px', borderRadius: 8, border: 'none', cursor: on ? 'default' : 'pointer',
    background: on ? C.card : 'transparent', color: on ? C.t1 : C.t2, boxShadow: on ? C.sh1 : 'none', fontFamily: 'var(--font)',
  })
  return (
    <div role="tablist" aria-label="P&L pages" style={{ display: 'inline-flex', gap: 2, padding: 3, borderRadius: 10, background: C.hov, border: `1px solid ${C.border}` }}>
      <button type="button" role="tab" aria-selected={active === 'channel'} style={btn(active === 'channel')} onClick={active === 'channel' ? undefined : onChannel}>Channel-wise P&L</button>
      <button type="button" role="tab" aria-selected={active === 'product-cost'} style={btn(active === 'product-cost')} onClick={active === 'product-cost' ? undefined : onProductCost}>Product Cost Analysis</button>
    </div>
  )
}
