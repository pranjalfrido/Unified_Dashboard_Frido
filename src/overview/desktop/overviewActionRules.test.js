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

describe('Overview ₹ basis', () => {
  const inv = { skus: [{ sku: 'S1', stockStatus: 'Critical', avgSale: 10 }] }
  it('drop and returns = loss per week (range total / days x 7); stock = atRisk per week; growth keeps its ₹ as upside', () => {
    const cards = [{ id: 'drop-amazon', severity: 'bad', impact: 700000, title: 'd' }, { id: 'returns', severity: 'bad', impact: 1400000, title: 'r', lines: [] }, { id: 'stock', severity: 'bad', impact: 1, title: 's' }, { id: 'grow-ebo', severity: 'good', impact: 5, title: 'g' }]
    const a = Object.fromEntries(attentionToActions(cards, { inv, skuRows: [{ sku: 'S1', rev: 1000, units: 10 }], days: 7 }).map(x => [x.id, x]))
    expect(a['ov-drop-amazon']).toMatchObject({ impactInr: 700000, impactKind: 'loss', impactPer: 'week' })
    expect(a['ov-returns']).toMatchObject({ impactInr: 1400000, impactKind: 'loss', impactPer: 'week' })
    expect(a['ov-stock']).toMatchObject({ impactKind: 'atRisk', impactPer: 'week' })
    expect(a['ov-grow-ebo'].impactInr).toBeGreaterThan(0); expect(a['ov-grow-ebo'].severity).toBe('good')
    expect(attentionToActions([cards[0]], {})[0]).toMatchObject({ impactKind: 'loss', impactPer: 'once' })
  })
})
