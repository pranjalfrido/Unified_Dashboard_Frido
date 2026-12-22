import { describe, it, expect } from 'vitest'
import { sndPillThreshold, sndOverRows } from './sndPill.js'

describe('sndPillThreshold', () => {
  it('19% -> 25, 21% -> 30, exactly 20% -> 25', () => {
    expect(sndPillThreshold(19)).toBe(25)
    expect(sndPillThreshold(21)).toBe(30)
    expect(sndPillThreshold(20)).toBe(25)
  })
  it('edge cases', () => {
    expect(sndPillThreshold(0)).toBe(5)
    expect(sndPillThreshold(24.9)).toBe(30)
    expect(sndPillThreshold(25.0)).toBe(30)
    expect(sndPillThreshold(25.04)).toBe(30)
    expect(sndPillThreshold(25.06)).toBe(35)
    expect(sndPillThreshold(null)).toBe(5)
    expect(sndPillThreshold(NaN)).toBe(5)
  })
})
describe('sndOverRows', () => {
  it('counts strictly above X and ignores missing S&D', () => {
    const rows = [{ sndPct: 25 }, { sndPct: 25.1 }, { sndPct: null }, { sndPct: 40 }]
    expect(sndOverRows(rows, 25)).toHaveLength(2)
  })
})
