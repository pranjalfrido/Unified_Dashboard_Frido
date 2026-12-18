import { describe, it, expect } from 'vitest'
import { makeDedupe, evenLines, evenFill } from '../inventoryInsightRules.js'
import { oosLines } from './oos/oosInsights.js'

const row = (o = {}) => ({ sku: 'FR-A', lossToDate: 100000, dailyLoss: 5000, daysOos: 10, asp: 2000, ...o })

describe('Inventory insight config', () => {
  it('dedupe drops the same wording and the same fact (key) on one tab', () => {
    const d = makeDedupe()
    const a = d([{ id: 1, text: 'Pune ships **138%**', key: 'pnq' }, { id: 2, text: 'Other words', key: 'pnq' }, { id: 3, text: 'pune ships 138%' }, { id: 4, text: 'Different fact' }])
    expect(a.map(l => l.id)).toEqual([1, 4])
    expect(d([{ id: 5, text: 'Different fact' }])).toEqual([])
  })
  it('keeps What stands out at an even number of points (drops the weakest)', () => {
    const l = n => Array.from({ length: n }, (_, i) => ({ id: i, text: 't' + i, w: i }))
    expect(evenLines(l(5), 6).map(x => x.id)).toEqual([1, 2, 3, 4])
    expect(evenLines(l(7), 6)).toHaveLength(6)
    expect(evenLines(l(3), 6)).toHaveLength(2)
    expect(evenLines(l(4), 6)).toHaveLength(4)
  })
  it('A7: an odd count gets the strongest spare added, never a dropped point', () => {
    const l = n => Array.from({ length: n }, (_, i) => ({ id: i, text: 't' + i, w: i }))
    const sp = [{ id: 'a', text: 'a', w: 1 }, { id: 'b', text: 'b', w: 2 }]
    const r = evenFill(l(3), sp, 6)
    expect(r.map(x => x.id)).toEqual([0, 1, 2, 'b'])
    expect(evenFill(l(4), sp, 6)).toHaveLength(4)
    expect(evenFill(l(7), sp, 6)).toHaveLength(6)
    expect(evenFill(l(3), [], 6)).toHaveLength(2) // no spare data: only then the weakest goes
  })
  it('out-of-stock lines hide with no loss and are always even', () => {
    expect(oosLines({ rows: [], byCat: [], asOf: '2026-12-12' })).toEqual([])
    const rows = Array.from({ length: 40 }, (_, i) => row({ sku: 'S' + i, daysOos: 5 + i, lossToDate: 1000 * (i + 1), dailyLoss: 100 * (i + 1) }))
    const byCat = [['Footwear', 500000], ['Ergo furniture', 300000]]
    const n = oosLines({ rows, byCat, asOf: '2026-12-12' }).length
    expect(n % 2).toBe(0); expect(n).toBeGreaterThan(0)
  })
})

import { healthLines } from './health/healthInsights.js'
describe('Website "Stock out" with stock', () => {
  it('counts only SKUs the warehouse holds as Sufficient or Excess', () => {
    const mk = (stockStatus, websiteStatus = 'Stock Out') => ({ sku: stockStatus, stockStatus, websiteStatus, totalInvt: 50 })
    const skus = [mk('Sufficient'), mk('Excess'), mk('Low'), mk('Critical'), mk('No Demand'), mk('Dead / No Sale'), mk('Out of Stock'), mk('Sufficient', 'Live'), mk('Critical', 'Live')]
    const l = healthLines({ locations: [], skus, dead: [] }).find(x => x.id === 'web-out')
    expect(l?.text).toContain('**2** SKUs')
  })
})
