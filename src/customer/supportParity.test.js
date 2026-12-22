import { describe, it, expect } from 'vitest'
import { daysOfPeriod, istYesterdayKey } from './supportParity.js'
describe('support tickets per day divisor', () => {
  it('day = 1, finished week = 7, unfinished month counts to yesterday', () => {
    expect(daysOfPeriod('day', '2026-12-05', '2026-12-11')).toBe(1)
    expect(daysOfPeriod('week', '2026-11-30', '2026-12-11')).toBe(7)
    expect(daysOfPeriod('week', '2026-12-07', '2026-12-11')).toBe(5)
    expect(daysOfPeriod('month', '2026-12', '2026-12-11')).toBe(11)
    expect(daysOfPeriod('month', '2026-11', '2026-12-11')).toBe(30)
  })
  it('IST yesterday', () => { expect(istYesterdayKey(Date.parse('2026-12-12T04:30:00Z'))).toBe('2026-12-11') })
})
