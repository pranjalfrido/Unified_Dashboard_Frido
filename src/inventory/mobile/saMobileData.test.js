import { describe, it, expect } from 'vitest'
import { salesTypeUnits } from './saMobileData.js'
import { momentum3 } from '../desktop/sales/salesInsights.js'

describe('Sales & allocation phone parity helpers', () => {
  it('sales type split is by units, one decimal, like the desktop box', () => {
    const r = salesTypeUnits([{ type: 'B2C Order', qty: 508 }, { type: 'Purchase Order', qty: 234 }, { type: 'B2B Order', qty: 258 }])
    expect(r.b2c).toBe(50.8); expect(r.po).toBe(23.4); expect(r.b2b).toBe(25.8)
    expect(salesTypeUnits([])).toBe(null)
  })
  it('momentum is last 3 vs first 3 days, partial day left out (the function the phone now calls)', () => {
    const d = [10, 10, 10, 20, 20, 20, 5].map((qty, i) => ({ date: `2026-12-0${i + 1}`, qty }))
    const m = momentum3(d, '2026-12-07')
    expect(m.n).toBe(3); expect(m.pct).toBe(100)
  })
})
