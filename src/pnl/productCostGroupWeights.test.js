import { describe, it, expect } from 'vitest'
import { groupStats, groupTree, aspInfo } from './productCostViews.js'

// Round 3 D4: every column of a SKU-explorer group row is the weighted result of its SKUs.
const skus = {
  A: { cat: 'Chairs', sub: 'ErgoLuxe', qty30: 20, rev30: 4000, qty60: 40, rev60: 8000 },
  B: { cat: 'Chairs', sub: 'ErgoLuxe', qty30: 10, rev30: 3000, qty60: 20, rev60: 6000 },
  C: { cat: 'Chairs', sub: 'Plain', qty30: 0, rev30: 0, qty60: 0, rev60: 0 },
  D: { cat: 'Chairs', sub: 'Plain', qty30: 0, rev30: 0, qty60: 0, rev60: 0 },
}
const rows = [
  { k: 'A', cogs: 100, prev: 90, cur: 95, qty: 0, spend: 0 },
  { k: 'B', cogs: 200, prev: 220, cur: 190, qty: 0, spend: 0 },
  { k: 'C', cogs: 50, prev: 40, cur: 60, qty: 30, rate: 10 },
  { k: 'D', cogs: 150, prev: 150, cur: 100, qty: 10, rate: 20 },
]
describe('groupStats weighting', () => {
  it('sums for quantities and values, units-weighted means for per-unit prices, ratios from group sums', () => {
    const g = groupStats(rows.slice(0, 2), skus)
    expect(g.units60).toBe(60)
    expect(g.rev60).toBe(14000)
    // units sold in the ASP window: A 20 (30d), B 10 (30d)
    expect(aspInfo(skus.A).units).toBe(20)
    expect(g.all.avgCogs).toBeCloseTo((100 * 20 + 200 * 10) / 30, 10)
    expect(g.avgAsp).toBeCloseTo((200 * 20 + 300 * 10) / 30, 10)
    expect(g.cogsPct).toBeCloseTo((100 * 20 + 200 * 10) / (200 * 20 + 300 * 10), 10)
    expect(g.all.dPct).toBeCloseTo(((10 * 20) + (-20 * 10)) / (90 * 20 + 220 * 10), 10)
    expect(g.all.gap).toBeCloseTo(((5 * 20) + (10 * 10)) / (95 * 20 + 190 * 10), 10)
    expect(g.all.avgCur).toBeCloseTo((95 * 20 + 190 * 10) / 30, 10)
    expect(g.all.gp60).toBe(8000 - 100 * 40 + 6000 - 200 * 20)
  })
  it('a group where nothing sold still gets sums and qty-weighted per-unit values (never blank)', () => {
    const g = groupStats(rows.slice(2), skus)
    expect(g.qty).toBe(40)
    expect(g.value).toBe(30 * 10 + 10 * 20)
    expect(g.units60).toBe(0)
    expect(g.all.gp60).toBe(0)
    expect(g.all.avgCogs).toBeCloseTo((50 * 30 + 150 * 10) / 40, 10)
    expect(g.all.dPct).toBeCloseTo((10 * 30 + 0) / (40 * 30 + 150 * 10), 10)
    expect(g.all.gap).toBeCloseTo(((-10) * 30 + 50 * 10) / (60 * 30 + 100 * 10), 10)
    expect(g.all.avgCur).toBeCloseTo((60 * 30 + 100 * 10) / 40, 10)
    expect(g.avgAsp).toBeNull() // no price exists without sales
  })
  it('a category group equals the weighted result of all its SKUs, its sub groups add up', () => {
    const tree = groupTree(rows, skus, 'cat')
    const cat = tree[0]
    expect(cat.stats).toEqual(groupStats(rows, skus))
    expect(cat.children.reduce((a, c) => a + c.stats.qty, 0)).toBe(cat.stats.qty)
    expect(cat.children.reduce((a, c) => a + c.stats.value, 0)).toBe(cat.stats.value)
    expect(cat.children.reduce((a, c) => a + c.stats.rev60, 0)).toBe(cat.stats.rev60)
    expect(cat.children.reduce((a, c) => a + c.stats.units60, 0)).toBe(cat.stats.units60)
  })
})
