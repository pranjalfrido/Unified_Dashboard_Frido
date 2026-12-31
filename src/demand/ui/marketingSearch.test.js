import { describe, it, expect } from 'vitest'
import { productMatches, variantMatches, searchProducts, searchVariants, topOf } from './marketingUi.jsx'

const mk = (sku, label, extra = {}) => ({ sku, label, productName: 'Item master name', category: 'Footwear', subCategory: 'Slippers', list: 'suggest', baseUnits: 1, pushUnits: 2, potentialRev: 10, ...extra })
const slip = { name: 'Slippers', category: 'Footwear', count: 2, variants: [mk('FR-SL-BLK-8', 'Black 8'), mk('FR-SL-RED-9', 'Red 9')] }
const pillow = { name: 'Pillow', category: 'Sleep', count: 1, variants: [mk('FR-PL-W', 'White', { subCategory: 'Pillow', category: 'Sleep' })] }

describe('marketing table search', () => {
  it('product rows match sub-category, category and any variant SKU', () => {
    expect(productMatches(slip, 'slipp')).toBe(true)
    expect(productMatches(slip, 'footwear')).toBe(true)
    expect(productMatches(slip, 'fr-sl-red')).toBe(true)
    expect(productMatches(slip, 'fr-pl')).toBe(false)
  })
  it('empty search keeps every product; filtering counts products', () => {
    expect(searchProducts([slip, pillow], '')).toHaveLength(2)
    expect(searchProducts([slip, pillow], 'fr-pl-w')).toEqual([pillow])
  })
  it('variant search is independent per product and matches SKU / colour / size', () => {
    expect(searchVariants(slip, '').map(r => r.sku)).toHaveLength(2)
    expect(searchVariants(slip, 'red').map(r => r.sku)).toEqual(['FR-SL-RED-9'])
    expect(searchVariants(slip, 'blk 8').map(r => r.sku)).toEqual(['FR-SL-BLK-8'])
    expect(variantMatches(slip.variants[0], 'zzz', slip)).toBe(false)
  })
  it('top-25 cap is bypassed by searching (all matches are shown)', () => {
    const rows = Array.from({ length: 40 }, (_, i) => mk(`S${i}`, 'x', { subCategory: `P${i}` }))
    expect(topOf(rows, 'suggest')).toHaveLength(25)
    expect(topOf(rows, 'suggest', true)).toHaveLength(40)
  })
})
