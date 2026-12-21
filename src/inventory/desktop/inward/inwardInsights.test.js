import { describe, it, expect } from 'vitest'
import { inwardInsights } from './inwardInsights.js'
import { INWARD_INSIGHT_RULES as R } from '../../inwardInsightRules.js'
import { vendorRows, shortVendor, vendorMasterRows, ageDays } from './inwardModel.js'

const mk = (o = {}) => ({
  kpis: { cur: { units: 238454, ratio: 0.99, rejected: 38, rejectionPct: 0.02, ...(o.cur || {}) }, prev: { units: 389000, ...(o.prev || {}) } },
  vendors: o.vendors || [
    { vendor: 'M-Fab Pvt Ltd', sourceType: 'Domestic', units: 44479, grns: 90 }, { vendor: 'Frido Production Unit', sourceType: 'Inhouse', units: 32108, grns: 87 },
    { vendor: 'Super Knit Industries', sourceType: 'Domestic', units: 20213, grns: 1 }, { vendor: 'A', sourceType: 'Import', units: 15000, grns: 1 },
    { vendor: 'B', sourceType: 'Unmapped', units: 18957, grns: 10 }, { vendor: 'C', sourceType: 'Domestic', units: 100000, grns: 4 },
  ],
  sourceMix: o.sourceMix || [{ sourceType: 'Domestic', units: 150000, grns: 100 }, { sourceType: 'Unmapped', units: 18957, grns: 10 }],
})

describe('Inward insights', () => {
  it('always shows an even number of points, at most the cap', () => {
    for (const d of [mk(), mk({ sourceMix: [{ sourceType: 'Domestic', units: 150000, grns: 100 }] }), mk({ cur: { rejectionPct: null } })]) {
      const n = inwardInsights(d).length
      expect(n % 2).toBe(0); expect(n).toBeLessThanOrEqual(R.maxLines)
    }
  })
  it('names the change and the inward ÷ sales reading', () => {
    const t = inwardInsights(mk()).find(l => l.id === 'change')?.text
    expect(t).toContain('fell **38.7%**'); expect(t).toContain('holding')
  })
  it('hides % lines on a base under 100 units', () => {
    const lines = inwardInsights(mk({ cur: { units: 60 }, prev: { units: 80 }, sourceMix: [] }))
    expect(lines.some(l => l.id === 'change')).toBe(false)
  })
  it('never quotes a change above 300%', () => {
    const t = inwardInsights(mk({ cur: { units: 100000 }, prev: { units: 5000 } })).find(l => l.id === 'change')?.text || ''
    expect(t).not.toMatch(/\d{3,}\.\d%/); expect(t).toContain('against')
  })
  it('hides the unmapped line without unmapped units, and the vendor line with few vendors', () => {
    const d = mk({ sourceMix: [{ sourceType: 'Domestic', units: 150000, grns: 100 }], vendors: [{ vendor: 'A', sourceType: 'Domestic', units: 5000, grns: 2 }] })
    const ids = inwardInsights(d).map(l => l.id)
    expect(ids).not.toContain('unmapped'); expect(ids).not.toContain('vendors')
  })
  it('returns nothing when there is no data', () => { expect(inwardInsights(null)).toEqual([]); expect(inwardInsights({})).toEqual([]) })
})

describe('Inward model', () => {
  it('shares, units per GRN and the SKUs total', () => {
    const { rows, total } = vendorRows([{ vendor: 'A', units: 300, grns: 3, skus: 2 }, { vendor: 'B', units: 100, grns: 1, skus: 1 }], 3)
    expect(rows[0].share).toBeCloseTo(0.75); expect(rows[0].unitsPerGrn).toBe(100); expect(total.units).toBe(400); expect(total.skus).toBe(3); expect(total.grns).toBe(4)
  })
  it('short vendor names keep the full name for the hover', () => {
    expect(shortVendor('M-Fab Pvt Ltd')).toBe('M-Fab'); expect(shortVendor('Super Knit Industries')).toBe('Super Knit'); expect(shortVendor('Silver Panacea')).toBe('Silver Panacea')
  })
  it('vendor status: Active = a GRN in the last 30 days', () => {
    const r = vendorMasterRows([{ vendor: 'x', lastGrn: '2026-11-20' }, { vendor: 'y', lastGrn: '2026-10-01' }], '2026-12-12')
    expect(r[0].active).toBe(true); expect(r[1].active).toBe(false); expect(ageDays('2026-12-01', '2026-12-12')).toBe(11)
  })
})
