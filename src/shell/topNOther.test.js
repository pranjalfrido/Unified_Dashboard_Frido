import { describe, it, expect } from 'vitest'
import { topNWithOther, chartRowsTopN } from './topNOther.js'

const rows = Array.from({ length: 14 }, (_, i) => ({ v: 'V' + i, trips: 14 - i, cost: i * 10 }))
const merge = rest => ({ v: 'Other', trips: rest.reduce((s, r) => s + r.trips, 0), cost: rest.reduce((s, r) => s + r.cost, 0) })

describe('topNWithOther', () => {
  it('keeps the top N by the measure and folds the rest into Other', () => {
    const { top, other, rest } = topNWithOther(rows, 10, { by: r => r.trips, merge })
    expect(top).toHaveLength(10)
    expect(top[0].v).toBe('V0')
    expect(rest).toHaveLength(4)
    expect(other).toEqual({ v: 'Other', trips: 4 + 3 + 2 + 1, cost: 100 + 110 + 120 + 130 })
  })
  it('does not add Other when everything fits', () => {
    const r = topNWithOther(rows.slice(0, 5), 10, { by: x => x.trips, merge })
    expect(r.other).toBeNull(); expect(r.top).toHaveLength(5)
  })
  it('chart rows: sorted by value, Other last', () => {
    const out = chartRowsTopN(rows, 10, { by: r => r.trips, merge, sortBy: r => r.cost })
    expect(out).toHaveLength(11)
    expect(out[10].v).toBe('Other')
    expect(out[0].cost).toBeGreaterThanOrEqual(out[9].cost)
  })
  it('handles empty input', () => { expect(chartRowsTopN(null, 10, { by: r => r.x, merge })).toEqual([]) })
})
