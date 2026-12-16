import { describe, it, expect } from 'vitest'
import { bySubcategory } from './packagingViews.js'

// Cost by product → sub-category "% of goods" (12 Dec fix): packaging and goods are weighted over the same SKUs (sold, with
// a goods rate). Before, packaging was weighted over every sold SKU and goods only over SKUs with a rate, so a
// sub-category where most units have no goods rate was inflated (Ultimate Car Neck Rest Pillow 561.4% on the 11 Dec
// snapshot; 558.7% on production). Inputs below are that sub-category's 12 SKUs as the snapshot has them.
const P = (k, sub, pack, goods, u60) => ({ k, key: k, sub, cat: 'Pillows', pack, goods, share: goods > 0 ? pack / goods : null, u60, rev60: 0, set: 0 })
const CAR = 'Ultimate Car Neck Rest Pillow'
const car = [['FR-UCNP-B1', null, 29613], ['FR-UCNP-B2', null, 0], ['FR-UCNP-B4', null, 0], ['FR-UCNP-BE1', null, 3146], ['FR-UCNP-BE2', null, 0], ['FR-UCNP-BE4', null, 0],
  ['FR-UCNP-GB1', 47, 6618], ['FR-UCNP-GB2', null, 0], ['FR-UCNP-GB4', null, 0], ['FR-UCNP-TN1', null, 1491], ['FR-UCNP-TN2', null, 0], ['FR-UCNP-TN4', null, 0]].map(([k, g, u]) => P(k, CAR, 42.7282, g, u))

describe('sub-category % of goods', () => {
  it('Ultimate Car Neck Rest Pillow: 90.9% (only FR-UCNP-GB1 has a goods rate: ₹42.73 ÷ ₹47), not 561%', () => {
    const [r] = bySubcategory(car)
    expect(r.share).toBeCloseTo(42.7282 / 47, 6)
    expect((r.share * 100).toFixed(1)).toBe('90.9')
    expect(r.pack).toBeCloseTo(42.7282, 6) // packaging ₹ / unit unchanged: still over every unit sold
    expect(r.u60).toBe(40868)
    expect(r.flagged).toBe(1)
  })
  it('every SKU with a goods rate: same as the old formula (units-weighted packaging ÷ units-weighted goods)', () => {
    const rows = [P('A', 'S', 10, 50, 100), P('B', 'S', 20, 40, 300)]
    const [r] = bySubcategory(rows)
    expect(r.share).toBeCloseTo((10 * 100 + 20 * 300) / (50 * 100 + 40 * 300), 10)
  })
  it('mixed: SKUs without a goods rate count in ₹ / unit but not in % of goods', () => {
    const [r] = bySubcategory([P('A', 'S', 10, 100, 100), P('B', 'S', 90, null, 900)])
    expect(r.share).toBeCloseTo(0.1, 10)
    expect(r.pack).toBeCloseTo((10 * 100 + 90 * 900) / 1000, 10)
  })
  it('no sold SKU with a goods rate → no % (never 0 or ∞)', () => {
    expect(bySubcategory([P('A', 'S', 10, null, 100), P('B', 'S', 12, 30, 0)])[0].share).toBeNull()
  })
})
