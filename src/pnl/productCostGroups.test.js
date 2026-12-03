import { describe, it, expect } from 'vitest'
import { aspInfo, groupStats, groupTree, kpis, margin, valueBought, units60, grossProfit60 } from './productCostViews.js'

// ASP (30 days, 60-day fallback under 10 units) and the SKU explorer's grouped views (docs/PRODUCT_COST_REPORT.md).
describe('ASP: last 30 days, or 60 when fewer than 10 units in 30', () => {
  it('uses 30 days at 10+ units, 60 days below, null when nothing sold', () => {
    expect(aspInfo({ qty30: 10, rev30: 5000, qty60: 25, rev60: 11000 })).toEqual({ asp: 500, days: 30, units: 10 })
    expect(aspInfo({ qty30: 9, rev30: 4500, qty60: 25, rev60: 11000 })).toEqual({ asp: 440, days: 60, units: 25 })
    expect(aspInfo({ qty30: 0, rev30: 0, qty60: 0, rev60: 0 })).toBeNull()
    expect(aspInfo(undefined)).toBeNull()
  })
  it('COGS % of price (KPI and margin check) uses the same ASP and its units as the weight', () => {
    const skus = { A: { qty30: 20, rev30: 2000, qty60: 40, rev60: 3600 }, B: { qty30: 2, rev30: 400, qty60: 10, rev60: 1500 } }
    const rows = [{ k: 'A', m: '2026-10', cogs: 40 }, { k: 'B', m: '2026-10', cogs: 120 }]
    // A: ASP 100 (30d, 20 units); B: ASP 150 (60d, 10 units) → (40×20 + 120×10) / (100×20 + 150×10) = 2000 / 3500
    expect(kpis(rows, skus, [], '2026-10', 0).cogsPct.value).toBeCloseTo(2000 / 3500, 10)
    const m = margin(rows, skus)
    expect(m.find(x => x.k === 'A').cogsPct).toBeCloseTo(0.4, 10)
    expect(m.find(x => x.k === 'B').cogsPct).toBeCloseTo(0.8, 10)
    expect(m.find(x => x.k === 'B').weak).toBe(true)
  })
})

describe('grouped views', () => {
  const skus = {
    A: { cat: 'Orthotics', sub: 'Belts', qty30: 30, rev30: 3000, qty60: 60, rev60: 6000 },
    B: { cat: 'Orthotics', sub: 'Belts', qty30: 10, rev30: 2000, qty60: 20, rev60: 4000 },
    C: { cat: 'Orthotics', sub: 'Pads', qty30: 0, rev30: 0, qty60: 0, rev60: 0 },
    D: { cat: 'Pillows', sub: 'Neck', qty30: 5, rev30: 500, qty60: 12, rev60: 1200 },
  }
  const rows = [
    { k: 'A', qty: 100, rate: 30, cogs: 40, prev: 38, cur: 50, pack: 0, dexp: 3 },
    { k: 'B', qty: 50, rate: 90, cogs: 120, prev: 100, cur: 100, pack: 0, dexp: 10 },
    { k: 'C', qty: 10, rate: 20, cogs: 25, pack: 0, dexp: 2 },
    { k: 'D', qty: 20, spend: 1500, rate: 70, cogs: 80, pack: 0, dexp: 6 },
  ]
  it('group stats: totals, unit-weighted averages, > 50% count', () => {
    const st = groupStats(rows.slice(0, 2), skus) // A (ASP 100, 30 units) + B (ASP 200, 10 units)
    expect(st.n).toBe(2); expect(st.qty).toBe(150); expect(st.value).toBe(100 * 30 + 50 * 90)
    expect(st.avgCogs).toBeCloseTo((40 * 30 + 120 * 10) / 40, 10)
    expect(st.avgAsp).toBeCloseTo((100 * 30 + 200 * 10) / 40, 10)
    expect(st.cogsPct).toBeCloseTo((40 * 30 + 120 * 10) / (100 * 30 + 200 * 10), 10)
    expect(st.dPct).toBeCloseTo(((40 - 38) * 30 + (120 - 100) * 10) / (38 * 30 + 100 * 10), 10)
    expect(st.gap).toBeCloseTo(((40 - 50) * 30 + (120 - 100) * 10) / (50 * 30 + 100 * 10), 10)
    expect(st.over50).toBe(1) // B: 120 / 200 = 60%
    expect(st.rev60).toBe(10000)
  })
  it('units sold (60d) and gross profit (60d) at SKU level: sales − COGS / unit × units; nothing sold → null', () => {
    expect(units60(skus.A)).toBe(60)
    expect(grossProfit60(rows[0], skus.A)).toBe(6000 - 40 * 60) // 3,600
    expect(grossProfit60(rows[1], skus.B)).toBe(4000 - 120 * 20) // 1,600
    expect(grossProfit60({ cogs: 150 }, { qty60: 10, rev60: 1000 })).toBe(-500) // loss-making
    expect(units60(skus.C)).toBe(0); expect(grossProfit60(rows[2], skus.C)).toBeNull()
  })
  it('units sold and gross profit at group level are the sums of their SKUs', () => {
    const st = groupStats(rows.slice(0, 3), skus)
    expect(st.units60).toBe(80)
    expect(st.gp60).toBe(3600 + 1600) // C sold nothing and adds nothing
    expect(groupStats([rows[2]], skus).gp60).toBeNull()
  })
  it('a group with no sales falls back to a plain mean COGS and no ASP', () => {
    const st = groupStats([rows[2]], skus)
    expect(st.avgCogs).toBe(25); expect(st.avgAsp).toBeNull(); expect(st.cogsPct).toBeNull()
  })
  it('value bought: spend (domestic / Overall landed), import rows at qty × landed, nothing when not bought that month', () => {
    expect(groupStats([rows[3]], skus).value).toBe(1500)
    expect(valueBought({ qty: 6000, spend: 1454250, rate: 242.375, landed: 323.7666 })).toBeCloseTo(1942599.6, 4) // Import tab row
    expect(valueBought({ qty: 6000, spend: 1942599, iq: 6000, iRate: 323.7666 })).toBe(1942599) // Overall row
    expect(valueBought({ qty: 100, spend: 160000, rate: 1600 })).toBe(160000) // Domestic row
    expect(valueBought({ rb: 'carried', rate: 1350 })).toBe(0) // carried forward: not bought this month
  })
  it('trees: SKU view is flat; Sub-category view groups by category + sub-category; Category view nests sub-categories', () => {
    expect(groupTree(rows, skus, 'sku').map(n => n.key)).toEqual(['A', 'B', 'C', 'D'])
    const subs = groupTree(rows, skus, 'sub')
    expect(subs.map(n => n.name).sort()).toEqual(['Belts', 'Neck', 'Pads'])
    expect(subs.find(n => n.name === 'Belts').children.map(c => c.key)).toEqual(['A', 'B'])
    const cats = groupTree(rows, skus, 'cat')
    expect(cats.map(n => n.name)).toEqual(['Orthotics', 'Pillows'])
    const ortho = cats.find(n => n.name === 'Orthotics')
    expect(ortho.stats.n).toBe(3)
    expect(ortho.children.map(n => n.name).sort()).toEqual(['Belts', 'Pads'])
    expect(ortho.children.find(n => n.name === 'Belts').children).toHaveLength(2)
  })
})
