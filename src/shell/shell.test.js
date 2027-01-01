import { describe, it, expect } from 'vitest'
import { clampWidth, isRail, SB_MIN, SB_MAX, AUTO_RAIL_MAX } from './layoutPrefs.js'
import { scaleFor, scaleMediaText, scaleViewportUnits } from './displayScale.js'
import { pathForNav } from './navPaths.js'
import { buildNavModel } from './navModel.js'

const base = (tabs, extra = {}) => buildNavModel({
  allowedTabs: tabs, canProductCost: false, page: 'overview', invTab: 'health', pnlSub: null,
  access: { sales: t => t.some(x => x.startsWith('sales')), ads: t => t.some(x => x.startsWith('ads')), pnl: t => t.some(x => x.startsWith('pnl')), cost: t => t.includes('logistics:cost'), courierAlloc: t => t.includes('logistics:courier-alloc'), docs: () => false, inward: () => false, inventory: t => t.includes('inventory') },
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
    expect(ids(base(null, { access: { sales: () => true, ads: () => true, pnl: () => true, cost: () => true, courierAlloc: () => true, docs: () => true, inward: () => true, inventory: () => true } }))).toContain('documents')
  })
  it('marks the active page', () => {
    expect(base(['overview'])[0].items[0].active).toBe(true)
  })
})

describe('nav model: Inventory sub-items', () => {
  const subsOf = (inward, extra = {}) => base(null, { access: { sales: () => true, ads: () => true, pnl: () => true, cost: () => true, courierAlloc: () => true, docs: () => false, inward: () => inward, inventory: () => true }, ...extra })
    .flatMap(x => x.items).find(i => i.id === 'inventory').subs
  it('lists Incoming after Inward for people with Inward access, linking to /inventory/incoming', () => {
    const subs = subsOf(true)
    expect(subs.map(s => s.id)).toEqual(['health', 'sales', 'inward', 'incoming'])
    expect(subs.find(s => s.id === 'incoming').href).toBe('/inventory/incoming')
  })
  it('hides Inward and Incoming without Inward access', () => {
    expect(subsOf(false).map(s => s.id)).toEqual(['health', 'sales'])
  })
  it('lists Demand planning last, only with the inventory:demand key', () => {
    const withDemand = d => base(null, { access: { sales: () => true, ads: () => true, pnl: () => true, cost: () => true, courierAlloc: () => true, docs: () => false, inward: () => true, inventory: () => true, demand: () => d } }).flatMap(x => x.items).find(i => i.id === 'inventory').subs
    expect(withDemand(true).map(s => s.id)).toEqual(['health', 'sales', 'inward', 'incoming', 'demand'])
    expect(withDemand(true).find(s => s.id === 'demand').href).toBe('/inventory/demand')
    expect(withDemand(false).map(s => s.id)).not.toContain('demand')
  })
})

describe('display scale (A1)', () => {
  it('high DPI desktop viewport -> 0.75', () => {
    expect(scaleFor({ dpr: 1.5, width: 1280 })).toBe(0.75)
    expect(scaleFor({ dpr: 1.25, width: 1024 })).toBe(0.75)
    expect(scaleFor({ dpr: 2, width: 1920 })).toBe(0.75)
  })
  it('low DPI: 1800+ -> 0.75, 1440-1799 -> 0.85, below -> 1', () => {
    expect(scaleFor({ dpr: 1, width: 1800 })).toBe(0.75)
    expect(scaleFor({ dpr: 1, width: 1920 })).toBe(0.75)
    expect(scaleFor({ dpr: 1, width: 1799 })).toBe(0.85)
    expect(scaleFor({ dpr: 1, width: 1440 })).toBe(0.85)
    expect(scaleFor({ dpr: 1, width: 1439 })).toBe(1)
    expect(scaleFor({ dpr: 1, width: 1366 })).toBe(1)
    expect(scaleFor({ dpr: 1, width: 1280 })).toBe(1)
  })
  it('never below 1024 px, whatever the DPR', () => {
    expect(scaleFor({ dpr: 3, width: 1023 })).toBe(1)
    expect(scaleFor({ dpr: 2, width: 768 })).toBe(1)
    expect(scaleFor({ dpr: 2, width: 390 })).toBe(1)
    expect(scaleFor({ dpr: 1, width: 2560 , larger: false })).toBe(0.75)
  })
  it('Larger = 1.0 everywhere', () => {
    expect(scaleFor({ dpr: 2, width: 2560, larger: true })).toBe(1)
    expect(scaleFor({ dpr: 1.5, width: 1280, larger: true })).toBe(1)
  })
  it('media widths follow the scaled width', () => {
    expect(scaleMediaText('(min-width:1440px)', 0.75)).toBe('(min-width:1080px)')
    expect(scaleMediaText('(min-width:1024px) and (max-width:1439px)', 0.75)).toBe('(min-width:768px) and (max-width:1079.25px)')
    expect(scaleMediaText('(max-width: 768px)', 1)).toBe('(max-width: 768px)')
    expect(scaleViewportUnits('clamp(34px,2.6vw,44px)', 0.75)).toBe('clamp(34px,3.4667vw,44px)')
    expect(scaleViewportUnits('calc(100vh - 170px)', 0.75)).toBe('calc(133.3333vh - 170px)')
    expect(scaleViewportUnits('min(420px,100vw)', 1)).toBe('min(420px,100vw)')
    expect(scaleMediaText('(hover:none) and (pointer:coarse)', 0.75)).toBe('(hover:none) and (pointer:coarse)')
  })
})

describe('nav model: Agent Activity (main #153) under Customer', () => {
  const customer = (tabs, page = 'overview') => base(tabs, { page }).flatMap(g => g.items).find(i => i.id === 'customer')
  it('adds a sub-page only with the customer:agent-activity key', () => {
    expect(customer(['customer', 'customer:support']).subs.map(s => s.id)).toEqual(['customer', 'customer-support'])
    const s = customer(['customer', 'customer:support', 'customer:agent-activity'], 'agent-activity')
    expect(s.subs.map(x => x.id)).toEqual(['customer', 'customer-support', 'agent-activity'])
    expect(s.active).toBe(true); expect(s.subs[2].active).toBe(true); expect(s.subs[2].href).toBe('/agent-activity')
  })
  it('a person with only that key still gets the Customer entry and opens it first', () => {
    const c = customer(['customer:agent-activity'])
    expect(c).toBeTruthy(); expect(c.href).toBe('/agent-activity'); expect(c.subs).toEqual([])
  })
  it('a person with all three keys sees all three', () => {
    expect(customer(['customer', 'customer:support', 'customer:agent-activity']).subs.map(s => s.id)).toEqual(['customer', 'customer-support', 'agent-activity'])
  })
})
