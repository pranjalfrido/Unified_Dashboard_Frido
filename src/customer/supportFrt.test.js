import { describe, it, expect } from 'vitest'
import { lastValueIdx, avg } from './supportModel.js'

describe('First response tile fallback', () => {
  it('skips a newest period with no agent replies', () => {
    const vals = [2568, 2400, avg({ afrt_sum: 0, afrt_n: 0 }, 'afrt_sum', 'afrt_n')]
    expect(lastValueIdx(vals)).toBe(1)
  })
  it('returns the last index when it has a value, -1 when none', () => {
    expect(lastValueIdx([1, 2, 3])).toBe(2)
    expect(lastValueIdx([null, NaN, Infinity])).toBe(-1)
    expect(lastValueIdx([])).toBe(-1)
  })
})
