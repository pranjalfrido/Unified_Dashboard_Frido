import { describe, it, expect } from 'vitest'
import { lastFullMonth, isPartialMonth, fullMonthsOnly } from './costPartial.js'

describe('cost part-invoiced months', () => {
  it('last full month follows the 15th rule', () => {
    expect(lastFullMonth(new Date(2026, 11, 12))).toBe('2026-10')   // 12 Dec: November still filling
    expect(lastFullMonth(new Date(2026, 11, 20))).toBe('2026-11')
    expect(lastFullMonth(new Date(2027, 0, 5))).toBe('2026-11')     // year boundary
  })
  it('months after the last full one are partial', () => {
    const t = new Date(2026, 11, 12)
    expect(isPartialMonth('2026-11', t)).toBe(true)
    expect(isPartialMonth('2026-12', t)).toBe(true)
    expect(isPartialMonth('2026-10', t)).toBe(false)
    expect(isPartialMonth(null, t)).toBe(false)
  })
  it('fullMonthsOnly drops them', () => {
    const t = new Date(2026, 11, 12)
    expect(fullMonthsOnly([{ raw: '2026-09' }, { raw: '2026-10' }, { raw: '2026-11' }], 'raw', t).map(r => r.raw)).toEqual(['2026-09', '2026-10'])
  })
})
