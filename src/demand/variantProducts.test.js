import { describe, it, expect } from 'vitest'
import { variantProductList, actionSummary } from './variantProducts.js'
import { fixtureSummary as FS } from './fixtures.js'
import { rebalanceList } from './variants.js'
import { trimSummary } from './access.js'

const S = typeof FS === 'function' ? FS() : FS
describe('variantProductList', () => {
  const list = variantProductList(S, {})
  it('one row per triggered product, sorted by revenue kept', () => {
    expect(list.length).toBeGreaterThan(0)
    expect(list.length).toBe(rebalanceList(S, {}).length)
    for (let i = 1; i < list.length; i++) expect(list[i - 1].revenueKept).toBeGreaterThanOrEqual(list[i].revenueKept)
  })
  it('rows carry the compact columns', () => {
    for (const r of list) {
      expect(r.name).toBeTruthy(); expect(r.slowUnits).toBeGreaterThan(0)
      expect(typeof r.action).toBe('string'); expect(r.ev.rows.length).toBeGreaterThan(1)
    }
  })
  it('no cost access: no money fields', () => {
    const t = variantProductList(trimSummary(S, { cost: false, margin: false }), {}, { cost: false, margin: false })
    for (const r of t) { expect(r.slowCost).toBeNull(); expect(r.revenueKept).toBeNull(); expect(r.action).toMatch(/needs P&L access/) }
  })
  it('action text', () => {
    const ev = { rows: [{ role: 'fast', stock: 0 }, { role: 'slow', stock: 50, changed: true, changePct: -0.12 }] }
    expect(actionSummary(ev)).toBe('Restock 1 fast variant (1 out), discount 1 slow variant (up to −12%)')
  })
})
