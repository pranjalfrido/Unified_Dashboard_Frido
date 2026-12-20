import { describe, it, expect } from 'vitest'
import { istTodayStr, istYesterdayStr, rangeIncludesToday, partialIndex, withoutPartial } from './partialDay.js'

describe('partialDay', () => {
  it('IST boundary: 18:30 UTC is already the next day in India', () => {
    expect(istTodayStr(new Date('2026-12-11T18:29:00Z'))).toBe('2026-12-11')
    expect(istTodayStr(new Date('2026-12-11T18:31:00Z'))).toBe('2026-12-12')
    expect(istYesterdayStr(new Date('2026-12-12T04:30:00Z'))).toBe('2026-12-11')
    expect(istYesterdayStr(new Date('2026-12-01T04:30:00Z'))).toBe('2026-11-30')
  })
  it('range reaching today is partial, past range is not', () => {
    expect(rangeIncludesToday('2026-12-12', '2026-12-12')).toBe(true)
    expect(rangeIncludesToday('2026-12-11', '2026-12-12')).toBe(false)
    expect(rangeIncludesToday(null, '2026-12-12')).toBe(false)
  })
  const rows = [{ date: '2026-12-10' }, { date: '2026-12-11' }, { date: '2026-12-12' }]
  it('partialIndex finds today only at the end of a range that reaches today', () => {
    expect(partialIndex(rows, '2026-12-12', '2026-12-12')).toBe(2)
    expect(partialIndex(rows.slice(0, 2), '2026-12-11', '2026-12-12')).toBe(-1)
    expect(partialIndex(rows.slice(0, 2), '2026-12-12', '2026-12-12')).toBe(-1) // no row for today
    expect(partialIndex([], '2026-12-12', '2026-12-12')).toBe(-1)
  })
  it('withoutPartial blanks only the partial entry', () => {
    expect(withoutPartial([1, 2, 3], 2)).toEqual([1, 2, null])
    expect(withoutPartial([1, 2, 3], -1)).toEqual([1, 2, 3])
  })
  it('callouts ignore the partial day', () => {
    const vals = withoutPartial([10, 12, 1], 2).filter(v => v != null)
    expect(Math.min(...vals)).toBe(10)
  })
})

import { dayMonLabel } from './partialDay.js'
describe('dayMonLabel', () => { it('matches FORMAT_DATE %d %b', () => { expect(dayMonLabel('2026-12-02')).toBe('02 Dec'); expect(dayMonLabel('2026-09-30')).toBe('30 Sep') }) })
