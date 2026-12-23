import { describe, it, expect } from 'vitest'
import { axisFor, niceTicks, robustRange } from './axisRule.js'

describe('axisRule', () => {
  const normal = [-12, -3, 4, 8, 11, 15, 18, 22, 25, 27, 31, 35, 38, 44, 52, 60, 71, 90, 118]
  it('two huge negative outliers do not stretch the axis', () => {
    const ax = axisFor([...normal, -770, -768], { include: [30], maxTicks: 7 })
    expect(ax.min).toBeGreaterThan(-100)
    expect(ax.max).toBeLessThanOrEqual(150)
    expect(ax.ticks.length).toBeLessThanOrEqual(7)
    expect(ax.place(-770)).toEqual({ v: ax.min, edge: 'lo' })
    expect(ax.place(40)).toEqual({ v: 40, edge: null })
  })
  it('without outliers the whole data range is shown', () => {
    const ax = axisFor(normal, { include: [30] })
    expect(ax.min).toBeLessThanOrEqual(-12)
    expect(ax.max).toBeGreaterThanOrEqual(90)
    // a mild outlier (118) is pinned to the top edge with its real value kept by the caller; everything else is drawn in place
    expect(normal.filter(v => ax.place(v).edge !== null)).toEqual([118])
  })
  it('never more than maxTicks and ticks are whole steps', () => {
    for (const [a, b] of [[0, 60], [-50, 100], [0, 1], [-770, 130], [3, 4.2], [0, 1e7]]) {
      for (const mt of [4, 6, 8]) {
        const n = niceTicks(a, b, mt)
        expect(n.ticks.length).toBeLessThanOrEqual(mt)
        expect(n.min).toBeLessThanOrEqual(a); expect(n.max).toBeGreaterThanOrEqual(b)
      }
    }
  })
  it('the include values (a bar / target line) are always inside the axis', () => {
    const ax = axisFor([1, 2, 3, 2, 1], { include: [30] })
    expect(ax.min).toBeLessThanOrEqual(1); expect(ax.max).toBeGreaterThanOrEqual(30)
  })
  it('hard limits and degenerate input', () => {
    expect(axisFor([5, 5, 5]).ticks.length).toBeGreaterThan(1)
    expect(axisFor([], {}).ticks.length).toBeGreaterThan(1)
    expect(axisFor([-900, 10, 20, 30], { hardMin: -100 }).min).toBeGreaterThanOrEqual(-100)
  })
  it('robustRange keeps a single far point only when it is not an outlier', () => {
    expect(robustRange([1, 2, 3, 4, 5, 100]).hi).toBe(5)
    expect(robustRange([1, 2, 3, 4, 5, 6]).hi).toBe(6)
  })
})
