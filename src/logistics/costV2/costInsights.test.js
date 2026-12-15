import { describe, it, expect } from 'vitest'
import { makeDedupe, percentile, ftlRateLines, ftlSpreadLines, ovFtlLines } from './costInsights.js'

describe('cost insights: quality rules', () => {
  it('percentile interpolates', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3)
    expect(percentile([10, 20], 0.1)).toBeCloseTo(11)
    expect(percentile([], 0.5)).toBeNull()
  })
  it('dedupe drops identical text and repeated topics, keeps the first', () => {
    const dd = makeDedupe()
    expect(dd([{ kind: 'watch', text: 'A is big.' }, { kind: 'good', text: 'B', topic: 't1' }])).toHaveLength(2)
    expect(dd([{ kind: 'watch', text: 'a  is big.' }, { kind: 'good', text: 'B again', topic: 't1' }, { kind: 'good', text: 'C' }])).toEqual([{ kind: 'good', text: 'C' }])
  })
  it('rate line compares carriers only on the same vehicle type', () => {
    const rows = [
      { vehicle: '32FT', transporter: 'A', trips: 10, cost: 300000 },
      { vehicle: '14FT', transporter: 'B', trips: 10, cost: 100000 },
    ]
    expect(ftlRateLines(rows)).toEqual([])
    const l = ftlRateLines([...rows, { vehicle: '32FT', transporter: 'B', trips: 10, cost: 200000 }])
    expect(l).toHaveLength(1)
    expect(l[0].text).toMatch(/32FT/)
    expect(ftlRateLines([{ vehicle: 'Not specified', transporter: 'A', trips: 9, cost: 9 }, { vehicle: 'Not specified', transporter: 'B', trips: 9, cost: 90 }])).toEqual([])
  })
  it('rate consistency quotes rupees, never a % spread, and needs 5+ trips', () => {
    const l = ftlSpreadLines([{ lane: 'Pune → Pune', vehicle: '32FT', trips: 6, p10: 10000, p90: 21000 }, { lane: 'X → Y', vehicle: '20FT', trips: 3, p10: 1, p90: 9 }])
    expect(l[0].text).toContain('₹10,000 to ₹21,000')
    expect(l.map(x => x.text).join(' ')).not.toMatch(/\+\d+%/)
    expect(ftlSpreadLines([{ lane: 'X → Y', vehicle: '20FT', trips: 4, p10: 1, p90: 9 }])).toEqual([])
  })
  it('overview FTL line uses a same-vehicle pair, not carrier averages', () => {
    const rows = [{ key: 'A', cost: 100, trips: 10, share: 70, avgCost: 10 }]
    const t = ovFtlLines(rows, [{ vehicle: '32FT', transporter: 'A', trips: 6, cost: 600 }, { vehicle: '32FT', transporter: 'B', trips: 6, cost: 300 }]).map(x => x.text).join(' ')
    expect(t).toMatch(/On 32FT trips/)
  })
})
