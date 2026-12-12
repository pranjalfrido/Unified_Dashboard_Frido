import { describe, it, expect } from 'vitest'
import { clampWidth, isRail, SB_MIN, SB_MAX, AUTO_RAIL_MAX } from './layoutPrefs.js'
import { pathForNav } from './navPaths.js'
import { buildNavModel } from './navModel.js'

const base = (tabs, extra = {}) => buildNavModel({
  allowedTabs: tabs, canProductCost: false, page: 'overview', invTab: 'health', pnlSub: null,
  access: { sales: t => t.some(x => x.startsWith('sales')), ads: t => t.some(x => x.startsWith('ads')), pnl: t => t.some(x => x.startsWith('pnl')), cost: t => t.includes('logistics:cost'), docs: () => false, inward: () => false, inventory: t => t.includes('inventory') },
  pnlPagesFor: () => [], go: { setPage() {}, setInvTab() {}, pnlSub() {} }, defaults: { sales: 'all', pnl: 'all', ads: null }, ...extra,
})
const ids = g => g.flatMap(x => x.items.map(i => i.id))

describe('layout prefs', () => {
  it('clamps width and auto-collapses on narrow desktops', () => {
    expect(clampWidth(50)).toBe(SB_MIN); expect(clampWidth(900)).toBe(SB_MAX); expect(clampWidth(250)).toBe(250)
    expect(isRail({ collapsed: null }, AUTO_RAIL_MAX)).toBe(true); expect(isRail({ collapsed: null }, AUTO_RAIL_MAX + 1)).toBe(false)
    expect(isRail({ collapsed: false }, 1100)).toBe(false); expect(isRail({ collapsed: true }, 1900)).toBe(true)
  })
})
describe('nav paths (same as the old goTo)', () => {
  it('builds the app URLs', () => {
    expect(pathForNav('overview')).toBe('/overview'); expect(pathForNav('sales', 'all', 'overall')).toBe('/sales/all/overall')
    expect(pathForNav('inventory', 'sales')).toBe('/inventory/sales_allocation'); expect(pathForNav('logistics-cost')).toBe('/logistics/cost_analytics')
    expect(pathForNav('ads', null)).toBe('/ads'); expect(pathForNav('pnl', 'product-cost', 'x')).toBe('/pnl/product-cost/x')
  })
})
describe('nav model', () => {
  it('shows only what the person can open, grouped', () => {
    const g = base(['overview', 'inventory'])
    expect(ids(g)).toEqual(['overview', 'inventory', 'feedback']); expect(g.map(x => x.label)).toEqual(['Analyse', 'Operate', 'Workspace'])
  })
  it('null tabs (admin) sees everything allowed by the access helpers', () => {
    expect(ids(base(null, { access: { sales: () => true, ads: () => true, pnl: () => true, cost: () => true, docs: () => true, inward: () => true, inventory: () => true } }))).toContain('documents')
  })
  it('marks the active page', () => {
    expect(base(['overview'])[0].items[0].active).toBe(true)
  })
})
