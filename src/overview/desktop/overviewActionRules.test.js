import { describe, it, expect } from 'vitest'
import { attentionToActions } from './overviewActionRules.js'

describe('Overview stock card', () => {
  const inv = { skus: [
    { sku: 'FR-TNP-SB1', stockStatus: 'Critical', avgSale: 40, subCategory: 'Heel Protector' },
    { sku: 'OK1', stockStatus: 'Sufficient', avgSale: 99 },
  ] }
  const skuRows = [{ sku: 'FR-TNP-SB1', rev: 100000, units: 200, subCategory: 'Heel Protector' }, { sku: 'OK1', rev: 5e5, units: 10, subCategory: 'X' }]
  it('names the at-risk best sellers with product + code and shows ₹ a week at risk', () => {
    const [a] = attentionToActions([{ id: 'stock', title: 't', severity: 'bad', impact: null, lines: ['why'] }], { inv, skuRows })
    expect(a.action).toContain('Heel Protector · FR-TNP-SB1')
    expect(a.action).toContain('before open POs / inbound')
    expect(a.impactInr).toBe(40 * 500 * 7) // avg sale x own ASP (rev / units) x 7
  })
  it('no ₹ when no ASP is computable', () => {
    const [a] = attentionToActions([{ id: 'stock', title: 't', severity: 'bad', impact: null, lines: [] }], { inv, skuRows: [] })
    expect(a.impactInr == null).toBe(true)
  })
})
