import { describe, it, expect } from 'vitest'
import { istTodayStr, istYesterdayStr, rangeIncludesToday, partialIndex, withoutPartial, mtdDefaultRange } from './partialDay.js'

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

describe('mtdDefaultRange (Customer Support / Agent Activity default)', () => {
  const at = (iso) => new Date(`${iso}:00+05:30`)
  it('mid-month: 1st -> yesterday (IST), never today', () => {
    expect(mtdDefaultRange(at('2026-12-12T10:00'))).toEqual({ start: '2026-12-01', end: '2026-12-11' })
  })
  it('2nd of the month: just the 1st', () => {
    expect(mtdDefaultRange(at('2026-12-02T09:00'))).toEqual({ start: '2026-12-01', end: '2026-12-01' })
  })
  it('1st of the month: previous full month', () => {
    expect(mtdDefaultRange(at('2026-12-01T10:00'))).toEqual({ start: '2026-11-01', end: '2026-11-30' })
    expect(mtdDefaultRange(at('2026-03-01T00:30'))).toEqual({ start: '2026-02-01', end: '2026-02-28' })
  })
  it('1 Jan rolls back to December of the previous year', () => {
    expect(mtdDefaultRange(at('2027-01-01T10:00'))).toEqual({ start: '2026-12-01', end: '2026-12-31' })
  })
  it('uses IST, not UTC: 00:30 IST on 1 Dec is still 30 Nov in UTC', () => {
    expect(mtdDefaultRange(at('2026-12-01T00:30'))).toEqual({ start: '2026-11-01', end: '2026-11-30' })
  })
})
