import { describe, it, expect } from 'vitest'
import { bucketStart, bucketLabel, bookingTrend, bookedBetween, facilityBars, arrivalsByWeek, vendorPendency, sameDaysLastMonth } from './incomingModel.js'

const b = (d, facility, sourceType, pos, lines = pos, pcs = 0, unclear = 0) => ({ d, facility, sourceType, pos, lines, pcs, unclear })

describe('bucketStart / bucketLabel', () => {
  it('weeks start Monday, years are Apr–Mar', () => {
    expect(bucketStart('2026-12-18', 'week')).toBe('2026-12-14') // Fri → Mon
    expect(bucketStart('2026-12-14', 'week')).toBe('2026-12-14')
    expect(bucketStart('2026-12-20', 'week')).toBe('2026-12-14') // Sun → previous Mon
    expect(bucketStart('2026-03-31', 'year')).toBe('2025-04-01')
    expect(bucketStart('2026-04-01', 'year')).toBe('2026-04-01')
    expect(bucketLabel('2025-04-01', 'year')).toBe('FY25-26')
    expect(bucketLabel('2026-12-01', 'month')).toBe('Dec 26')
  })
})

describe('bookingTrend', () => {
  const booked = [b('2025-04-02', 'A', 'Domestic', 2, 3, 100), b('2026-12-10', 'A', 'Import', 1, 1, 50, 1), b('2026-12-18', 'B', 'Domestic', 4)]
  it('fills empty months and splits by source', () => {
    const t = bookingTrend(booked, 'month', '2026-12-18')
    expect(t.length).toBe(21) // Apr 25 … Dec 26
    expect(t[0]).toMatchObject({ date: '2025-04-01', pos: 2, lines: 3, pcs: 100 })
    expect(t[1].pos).toBe(0)
    const dec = t.at(-1)
    expect(dec).toMatchObject({ pos: 5, pcs: 50, unclear: 1 })
    expect(dec.bySource.Import.pos).toBe(1)
  })
  it('day grain covers the last 60 days only', () => {
    const t = bookingTrend(booked, 'day', '2026-12-18')
    expect(t.length).toBe(60)
    expect(t.reduce((a, p) => a + p.pos, 0)).toBe(5)
  })
  it('year totals equal the sum of all bookings', () => {
    const t = bookingTrend(booked, 'year', '2026-12-18')
    expect(t.map(p => p.date)).toEqual(['2025-04-01', '2026-04-01'])
    expect(t.reduce((a, p) => a + p.pos, 0)).toBe(7)
  })
})

describe('bookedBetween / sameDaysLastMonth', () => {
  it('compares month-to-date with the same days last month', () => {
    expect(sameDaysLastMonth('2026-12-18')).toEqual({ from: '2026-11-01', to: '2026-11-18' })
    expect(sameDaysLastMonth('2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(sameDaysLastMonth('2026-01-05')).toEqual({ from: '2025-12-01', to: '2025-12-05' })
    expect(bookedBetween([b('2026-11-18', 'A', 'Domestic', 2), b('2026-11-19', 'A', 'Domestic', 9)], '2026-11-01', '2026-11-18').pos).toBe(2)
  })
})

const line = (o) => ({ po: 'P1', sku: 'S1', vendor: 'V1', sourceType: 'Domestic', facility: 'A', unit: 'pieces', pending: 10, status: 'due30', eta: '2026-12-20', overdueDays: 0, ...o })

describe('facilityBars', () => {
  it('counts open POs once per warehouse and skips received-in-full lines', () => {
    const lines = [line(), line({ sku: 'S2' }), line({ po: 'P2', facility: 'B' }), line({ po: 'P3', status: 'full', pending: 0 })]
    expect(facilityBars({ booked: [], lines, metric: 'open' })).toEqual([{ facility: 'A', value: 1 }, { facility: 'B', value: 1 }])
    expect(facilityBars({ booked: [], lines, metric: 'pending' })[0]).toEqual({ facility: 'A', value: 20 })
  })
  it('folds the tail into Other', () => {
    const booked = Array.from({ length: 15 }, (_, i) => b('2026-12-01', `F${i}`, 'Domestic', 15 - i))
    const rows = facilityBars({ booked, lines: [], metric: 'booked', top: 12 })
    expect(rows.length).toBe(13)
    expect(rows.at(-1)).toMatchObject({ facility: 'Other (3)', value: 3 + 2 + 1, other: true })
  })
})

describe('arrivalsByWeek', () => {
  it('buckets overdue, this week, later', () => {
    const lines = [line({ eta: '2026-12-01', status: 'stale', pending: 5 }), line({ eta: '2026-12-19', pending: 7 }), line({ eta: '2027-06-01', status: 'later', pending: 3 }),
      line({ status: 'full', pending: 0 }), line({ unit: 'unclear', pending: null, eta: '2026-12-19' })]
    const w = arrivalsByWeek(lines, '2026-12-18')
    expect(w[0]).toMatchObject({ key: 'overdue', pcs: 5, lines: 1 })
    expect(w[1]).toMatchObject({ key: '2026-12-14', label: 'This wk', pcs: 7, lines: 2 })
    expect(w.at(-1)).toMatchObject({ key: 'later', pcs: 3 })
    expect(w.length).toBe(14)
  })
})

describe('vendorPendency', () => {
  it('splits pending by status and keeps POs to close apart', () => {
    const lines = [line(), line({ po: 'P2', status: 'stale', pending: 4, overdueDays: 40 }), line({ po: 'P3', status: 'full', pending: 0 }), line({ sku: 'S9', unit: 'unclear', pending: null })]
    const [v] = vendorPendency(lines, { V1: { fill: 0.9, pos12m: 12 } })
    expect(v).toMatchObject({ openPos: 2, lines: 3, pending: 14, due30: 10, stale: 4, overdue: 4, unclear: 1, closePos: 1, maxOverdue: 40, fill: 0.9 })
  })
})
