import { describe, it, expect } from 'vitest'
import { todayIST, dailyRows, completeDays, tileDeltas, trendSeries, isWeekend, prevSummary } from './salesTrendData.js'

const day = (date, a, b) => ({ date, A: a, A_net: a * 0.9, A_o: a / 100, A_u: a / 50, B: b, B_net: b, B_o: b / 100, B_u: b / 50 })
const chMap = { A: { rev: 200, netRev: 100 }, B: { rev: 100, netRev: 90 } }

describe('dailyRows', () => {
  it('net uses chMap ratios, not the cached _net keys, and adds back to the KPI', () => {
    const r = dailyRows([day('2026-12-01', 100, 100), day('2026-12-02', 100, 0)], chMap, 190, 300)
    expect(r[0].revenue).toBe(200); expect(r[0].netRevenue).toBeCloseTo(50 + 90); expect(r[1].netRevenue).toBeCloseTo(50)
    expect(r[0].orders).toBe(2); expect(r[0].units).toBe(4)
  })
  it('a channel missing from chMap uses the overall ratio', () => {
    const r = dailyRows([{ date: 'x', Z: 100 }], chMap, 150, 300)
    expect(r[0].netRevenue).toBeCloseTo(50)
  })
})

describe('todayIST / completeDays', () => {
  it('uses the India date', () => { expect(todayIST(new Date('2026-12-11T20:00:00Z'))).toBe('2026-12-12') })
  const rows = [{ date: '2026-12-10' }, { date: '2026-12-11' }, { date: '2026-12-12' }]
  it('range ending today has one partial day', () => { expect(completeDays(rows, '2026-12-12', '2026-12-12')).toEqual({ partial: true, k: 2 }) })
  it('include today keeps all days', () => { expect(completeDays(rows, '2026-12-12', '2026-12-12', true)).toEqual({ partial: true, k: 3 }) })
  it('range ending yesterday is complete', () => { expect(completeDays(rows.slice(0, 2), '2026-12-11', '2026-12-12')).toEqual({ partial: false, k: 2 }) })
})

describe('tileDeltas', () => {
  const rows = [{ revenue: 100, netRevenue: 70, orders: 10, units: 20 }, { revenue: 100, netRevenue: 70, orders: 10, units: 20 }, { revenue: 10, netRevenue: 7, orders: 1, units: 2 }]
  const prevRows = [{ revenue: 100, netRevenue: 70, orders: 10, units: 20 }, { revenue: 100, netRevenue: 70, orders: 10, units: 20 }, { revenue: 100, netRevenue: 70, orders: 10, units: 20 }]
  const prev = { totalRev: 300, netRevenueCalc: 210, nOrders: 30, totalQty: 60, blendedAOV: 10, blendedASP: 5, totalReturnPct: 10 }
  const totals = { gross: 210, net: 147, orders: 21, units: 42, aov: 10, asp: 5, returnPct: 12 }
  it('partial: compares complete days only, so today does not read as a drop', () => {
    const d = tileDeltas({ totals, prev, rows, prevRows, k: 2, partial: true, includeToday: false })
    expect(d.gross).toBe(0); expect(d.orders).toBe(0); expect(d.returns).toBe(null)
  })
  it('include today compares the whole range (and shows the drop)', () => {
    const d = tileDeltas({ totals, prev, rows, prevRows, k: 3, partial: true, includeToday: true })
    expect(d.gross).toBeCloseTo(-30); expect(d.returns).toBeCloseTo(2) // 12 - 10 points
  })
  it('complete range uses the KPI totals; no previous data gives null', () => {
    expect(tileDeltas({ totals, prev, rows, prevRows, k: 3, partial: false }).net).toBeCloseTo(-30)
    expect(tileDeltas({ totals, prev: null, rows, prevRows, k: 3, partial: false })).toBe(null)
  })
  it('k = 0 gives blanks', () => { expect(tileDeltas({ totals, prev, rows, prevRows, k: 0, partial: true, includeToday: false }).gross).toBe(null) })
})

describe('series', () => {
  it('aligns the previous period by index and groups weekly', () => {
    const rows = ['2026-12-01', '2026-12-02', '2026-12-08'].map(date => ({ date, revenue: 10, netRevenue: 7, orders: 1, units: 2 }))
    const s = trendSeries({ rows, prevGross: [{ rev: 5 }, { rev: 5 }, { rev: 5 }], prevRows: null, groupBy: 'weekly' })
    expect(s).toHaveLength(2); expect(s[0].revenue).toBe(20); expect(s[0].prevRevenue).toBe(10)
  })
  it('weekends', () => { expect(isWeekend('2026-12-06')).toBe(true); expect(isWeekend('2026-12-07')).toBe(false) })
  it('prevSummary derives ASP from gross and units', () => {
    expect(prevSummary({ totalRev: 100, totalQty: 10, nOrders: 5, dailyArr: [] }, null).blendedASP).toBe(10)
  })
})
