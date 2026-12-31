import { describe, it, expect } from 'vitest'
import { topSplit, leverLines, monthShort, barColor } from './phone/phoneHelpers.js'

const rs = v => `₹${v}`
describe('phone helpers', () => {
  it('splits top 5 and counts the rest', () => {
    const r = topSplit([1, 2, 3, 4, 5, 6, 7])
    expect(r.top).toEqual([1, 2, 3, 4, 5]); expect(r.more).toBe(2); expect(r.all).toHaveLength(7)
    expect(topSplit([1, 2]).more).toBe(0); expect(topSplit(null).top).toEqual([])
  })
  it('lever lines per kind and overflow', () => {
    const push = { id: 'push', items: Array.from({ length: 10 }, (_, i) => ({ sku: 's' + i, units: 5, doi: 80.4, value: 100 })) }
    const r = leverLines(push, rs); expect(r.lines).toHaveLength(8); expect(r.more).toBe(2); expect(r.lines[0]).toContain('80 days')
    expect(leverLines({ id: 'returns', items: [{ channel: 'Amazon', rate: 12.34, limit: 10, value: 5 }] }, rs).lines[0]).toContain('12.3%')
    expect(leverLines({ id: 'recovery', items: [{ label: 'D2C', pct: 90, gap: 7 }] }, rs).lines[0]).toContain('90%')
    expect(leverLines(null, rs)).toEqual({ lines: [], more: 0 })
  })
  it('month short + bar colour', () => {
    expect(monthShort('2027-01')).toBe('Jan')
    const M = { up: 'g', amber: 'a', down: 'r', g4: 'x' }
    expect([barColor(104, M), barColor(97, M), barColor(80, M), barColor(null, M)]).toEqual(['g', 'a', 'r', 'x'])
  })
})
