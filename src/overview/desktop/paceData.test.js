import { describe, it, expect } from 'vitest'
import { paceApplies, monthPace, grossBreakdown, shareChanges, prevMonthOf, daysInMonth } from './paceData.js'

describe('paceApplies', () => {
  it('only a range starting on the 1st inside the current month', () => {
    expect(paceApplies('2026-12-01', '2026-12-11', '2026-12-12')).toBe(true)
    expect(paceApplies('2026-12-02', '2026-12-11', '2026-12-12')).toBe(false)
    expect(paceApplies('2026-11-01', '2026-11-30', '2026-12-12')).toBe(false)
    expect(paceApplies('2026-11-20', '2026-12-11', '2026-12-12')).toBe(false)
    expect(paceApplies('2026-12-01', '2027-01-05', '2026-12-12')).toBe(false)
  })
  it('month helpers', () => {
    expect(prevMonthOf('2026-01-01')).toMatchObject({ start: '2025-12-01', end: '2025-12-31' }); expect(daysInMonth(2028, 2)).toBe(29)
  })
})

describe('monthPace', () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, revenue: 100 }))
  it('projects from complete days', () => {
    const p = monthPace({ start: '2026-12-01', end: '2026-12-11', rows, today: '2026-12-12', momRev: 900, lastTotal: 2400 })
    expect(p.k).toBe(11); expect(p.sofar).toBe(1100); expect(p.projected).toBe(3100); expect(p.runRate).toBe(100)
    expect(p.vsLast).toBeCloseTo((3100 - 2400) / 2400 * 100); expect(p.atPoint).toBe(900); expect(p.dim).toBe(31)
  })
  it('a partial today is left out and momRev is not used for the mismatched day count', () => {
    const withToday = [...rows.slice(0, 10), { date: '2026-12-11', revenue: 5 }]
    const p = monthPace({ start: '2026-12-01', end: '2026-12-11', rows: withToday, today: '2026-12-11', momRev: 900, lastTotal: 2400, lastDaily: Array(30).fill(10) })
    expect(p.k).toBe(10); expect(p.sofar).toBe(1000); expect(p.atPoint).toBe(100)
    expect(monthPace({ start: '2026-12-01', end: '2026-12-11', rows: withToday, today: '2026-12-11', momRev: 900 }).atPoint).toBe(null)
  })
  it('hidden with no complete day or wrong range', () => {
    expect(monthPace({ start: '2026-12-01', end: '2026-12-01', rows: [{ date: '2026-12-01', revenue: 5 }], today: '2026-12-01' })).toBe(null)
    expect(monthPace({ start: '2026-12-02', end: '2026-12-11', rows, today: '2026-12-12' })).toBe(null)
  })
  it('no last-month total leaves the comparison blank, not zero', () => {
    const p = monthPace({ start: '2026-12-01', end: '2026-12-11', rows, today: '2026-12-12', momRev: 900 })
    expect(p.vsLast).toBe(null); expect(p.lastTotal).toBe(null)
  })
})

describe('pace uses the Gross tile', () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, revenue: 100 + i }))
  it('no partial day: "so far" is exactly salesMetrics totalRev, not the row sum', () => {
    const tile = 230119264.65
    const p = monthPace({ start: '2026-12-01', end: '2026-12-11', rows, today: '2026-12-12', totalRev: tile })
    expect(p.sofar).toBe(tile); expect(p.projected).toBeCloseTo(tile / 11 * 31)
  })
  it('partial day: complete-days sum, ignoring the tile (which includes today)', () => {
    const p = monthPace({ start: '2026-12-01', end: '2026-12-11', rows, today: '2026-12-11', totalRev: 999999 })
    expect(p.sofar).toBe(rows.slice(0, 10).reduce((s, r) => s + r.revenue, 0)); expect(p.k).toBe(10)
  })
  it('vs-at-this-point compares so-far with momRev', () => {
    expect(monthPace({ start: '2026-12-01', end: '2026-12-11', rows, today: '2026-12-12', totalRev: 110, momRev: 100 }).vsAtPoint).toBeCloseTo(10)
  })
})

describe('shareChanges', () => {
  it('points vs the previous shares; null without previous data', () => {
    const cur = grossBreakdown({ totalRev: 100, netRevenueCalc: 70, cancellRev: 10, rtoRevDirect: 5, returnRev: 5, cirRev: 2 }).parts
    const prv = grossBreakdown({ totalRev: 200, netRevenueCalc: 130, cancellRev: 20, rtoRevDirect: 10, returnRev: 10, cirRev: 4 }).parts
    const d = shareChanges(cur, prv)
    expect(d.net).toBeCloseTo(5); expect(d.cancel).toBeCloseTo(0); expect(d.rto).toBeCloseTo(0)
    expect(shareChanges(cur, null)).toBe(null)
  })
  it('labels', () => {
    const l = grossBreakdown({ totalRev: 1 }).parts.map(p => p.label)
    expect(l).toContain('RTO & returns'); expect(l).toContain('Customer-initiated returns (CIR)')
  })
})

describe('grossBreakdown', () => {
  it('the parts add up to gross exactly, balancing part included', () => {
    const d = { totalRev: 230119264.65, netRevenueCalc: 169314485.95, cancellRev: 7100000.3, rtoRevDirect: 20000000.1, returnRev: 5700000.7, cirRev: 8000000.2 }
    const b = grossBreakdown(d)
    expect(b.parts.reduce((s, p) => s + p.value, 0)).toBeCloseTo(d.totalRev, 6)
    expect(b.parts.map(p => p.key)).toEqual(['net', 'gst', 'cancel', 'rto', 'cir'])
    expect(b.parts.find(p => p.key === 'rto').value).toBeCloseTo(25700000.8, 6)
    expect(b.parts.reduce((s, p) => s + p.pct, 0)).toBeCloseTo(100, 6); expect(b.negativeBalance).toBe(false)
  })
  it('flags a negative balancing part and handles empty data', () => {
    expect(grossBreakdown({ totalRev: 100, netRevenueCalc: 90, cancellRev: 20 }).negativeBalance).toBe(true)
    expect(grossBreakdown(null).gross).toBe(0)
  })
  it('real cached numbers (1–11 Dec): balancing part is non-negative', () => {
    const b = grossBreakdown({ totalRev: 230119264.65, netRevenueCalc: 169314485.95, cancellRev: 7.1e6, rtoRevDirect: 20e6, returnRev: 5.7e6, cirRev: 8e6 })
    expect(b.parts[1].value).toBeGreaterThan(0)
  })
})
