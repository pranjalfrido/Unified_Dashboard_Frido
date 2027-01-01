import { describe, it, expect } from 'vitest'
import { NEW_LAYOUT_DEFAULT, readNewLayout, useNewLayout } from './layoutPrefs.js'
import { buildNavModel } from './navModel.js'

describe('new layout is the default for everyone', () => {
  it('is on and ignores any stored nav.newLayout.* key', () => {
    expect(NEW_LAYOUT_DEFAULT).toBe(true)
    expect(readNewLayout('u1', false)).toBe(true)
    expect(readNewLayout('u1', true)).toBe(true)
    expect(useNewLayout('u1', false)).toBe(true)
  })
})

const inc = (tabs, keys) => !tabs || keys.some(k => tabs.includes(k))
const access = {
  sales: t => inc(t, ['sales']), ads: t => inc(t, ['ads']), pnl: t => inc(t, ['pnl']), cost: t => inc(t, ['logistics:cost']), courierAlloc: t => inc(t, ['logistics:courier-alloc']),
  docs: t => inc(t, ['documents']), inward: t => inc(t, ['inventory:inward']), inventory: t => inc(t, ['inventory', 'inventory:sales']),
}
const nav = tabs => buildNavModel({
  allowedTabs: tabs, canProductCost: false, page: 'overview', invTab: 'health', pnlSub: null, access, pnlPagesFor: () => [],
  go: { setPage() {}, setInvTab() {}, pnlSub() {} }, defaults: { sales: 'all', pnl: 'all', ads: 'D2C' },
})
const labels = tabs => nav(tabs).flatMap(g => g.items.map(i => i.label))
const subs = (tabs, label) => nav(tabs).flatMap(g => g.items).find(i => i.label === label)?.subs.map(s => s.label) || []

describe('sidebar only shows what the role may see', () => {
  it('no restrictions (admin): every page', () => {
    expect(labels(null)).toEqual(expect.arrayContaining(['Overview', 'Sales', 'P&L', 'Ads', 'Inventory', 'Logistics', 'Customer', 'Documents', 'NavAI']))
  })
  it('sales-only member sees Overview + Sales (and feedback), nothing else', () => {
    const l = labels(['overview', 'sales'])
    expect(l).toContain('Sales'); expect(l).toContain('Overview')
    for (const x of ['P&L', 'Ads', 'Inventory', 'Logistics', 'Customer', 'Documents', 'NavAI']) expect(l).not.toContain(x)
  })
  it('customer sub-pages follow their own permissions', () => {
    expect(subs(['customer', 'customer:agent-activity'], 'Customer')).toEqual(['Customer Intelligence', 'Agent Activity'])
    expect(subs(['customer:support'], 'Customer')).toEqual([])   // one sub-page: no sub-menu
    expect(labels(['overview'])).not.toContain('Customer')
  })
  it('logistics: performance without cost, cost without performance', () => {
    expect(subs(['logistics'], 'Logistics')).toEqual([])
    expect(labels(['logistics:cost'])).toContain('Logistics')
    expect(subs(['logistics', 'logistics:cost'], 'Logistics')).toEqual(expect.arrayContaining(['Performance', 'Cost']))
  })
})
