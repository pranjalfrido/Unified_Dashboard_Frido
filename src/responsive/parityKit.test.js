import { describe, it, expect } from 'vitest'
import { liveSorts, isDashText } from './rankSort.js'
import { trendPartialIdx, trendParts, isPartialBar } from './partialTrend.js'
import { barColors } from './StackedDailyBars.jsx'
import { SERIES, BAR_ONE } from '../shell/seriesPalette.js'

describe('N2 hide all-dash sort chips', () => {
  const items = [{ a: 1, b: null }, { a: 2, b: null }]
  const sorts = [{ key: 'a', label: 'A', value: i => i.a, format: i => String(i.a) }, { key: 'b', label: 'B', value: i => i.b, format: i => (i.b == null ? '—' : String(i.b)) }]
  it('drops a sort that is dashes on every row, keeps the active one', () => {
    expect(liveSorts(items, sorts, 'a').map(s => s.key)).toEqual(['a'])
    expect(liveSorts(items, sorts, 'b').map(s => s.key)).toEqual(['a', 'b'])
    expect(liveSorts([{ a: 1, b: 3 }], sorts, 'a').length).toBe(2)
    expect(isDashText('—')).toBe(true)
    expect(isDashText('0')).toBe(false)
  })
})
describe('M8 partial day on phone trends', () => {
  const rows = [{ date: '2026-12-10' }, { date: '2026-12-11' }, { date: '2026-12-12' }]
  it('marks today only when the range reaches it, daily grain only', () => {
    expect(trendPartialIdx(rows, '2026-12-12', 'daily', '2026-12-12')).toBe(2)
    expect(trendPartialIdx(rows, '2026-12-11', 'daily', '2026-12-12')).toBe(-1)
    expect(trendPartialIdx(rows, '2026-12-12', 'weekly', '2026-12-12')).toBe(-1)
  })
  it('average leaves today out; past ranges unchanged', () => {
    expect(trendParts([10, 20, 100], 2).avg).toBe(15)
    expect(trendParts([10, 20, 100], -1).avg).toBeCloseTo(43.33, 1)
    expect(trendParts([null], 0).avg).toBe(null)
  })
  it('bar is partial when its key is today', () => {
    expect(isPartialBar({ key: '2026-12-12' }, '2026-12-12')).toBe(true)
    expect(isPartialBar({ key: '2026-12-11' }, '2026-12-12')).toBe(false)
    expect(isPartialBar({ key: '2026-12-12' }, null)).toBe(false)
  })
})
describe('N1 theme bar colours', () => {
  it('single = BAR_ONE, stacked = ramp, status colour kept', () => {
    expect(barColors([{ key: 'v', color: '#1f5a3d' }]).v).toBe(BAR_ONE)
    const c = barColors([{ key: 'a', color: '#1f5a3d' }, { key: 'b', color: '#9cc4ad' }, { key: 'c', color: '#c0392b' }])
    expect(c.a).toBe(SERIES[0]); expect(c.b).toBe(SERIES[1]); expect(c.c).toBe('#c0392b')
  })
})
