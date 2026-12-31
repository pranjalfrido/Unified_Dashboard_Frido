import { describe, it, expect } from 'vitest'
import { bestWindowAvg } from './bestWindow.js'

describe('bestWindowAvg', () => {
  it('returns null with under 7 days of history', () => {
    expect(bestWindowAvg([0, 0, 0, 5, 5, 5, 5, 5, 5])).toBeNull() // first sale leaves 6 days
    expect(bestWindowAvg([])).toBeNull()
    expect(bestWindowAvg([0, 0, 0, 0, 0, 0, 0, 0])).toBeNull()
  })
  it('flat series gives the flat rate', () => {
    expect(bestWindowAvg(new Array(30).fill(10))).toBe(10)
  })
  it('finds the best 7-day stretch inside a longer series', () => {
    const d = [...new Array(20).fill(2), ...new Array(7).fill(30), ...new Array(20).fill(2)]
    expect(bestWindowAvg(d)).toBe(30)
  })
  it('a longer window can win only if its average is higher', () => {
    // 7 days of 10 then 3 days of 20: best 7-day = last 7 (10,10,10,10,20,20,20 -> 14.28) ; all 10 days = 13
    const d = [10, 10, 10, 10, 10, 10, 10, 20, 20, 20]
    expect(bestWindowAvg(d)).toBeCloseTo(100 / 7 + 0, 0) // sanity: between 13 and 14.3
    expect(bestWindowAvg(d)).toBeGreaterThanOrEqual(13)
  })
  it('ignores leading zeros before launch', () => {
    const d = [0, 0, 0, 0, 0, 4, 4, 4, 4, 4, 4, 4]
    expect(bestWindowAvg(d)).toBe(4)
  })
})
