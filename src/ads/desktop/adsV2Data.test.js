import { describe, it, expect } from 'vitest'
import { breakevenOf, beStatus, chartSeries, pacingBox, channelOrders, pctChange, AD_TAB_ORDER } from './adsV2Data.js'

describe('breakeven', () => {
  it('is gross ex GST over CM1; infinity when CM1 <= 0; null when unknown', () => {
    expect(breakevenOf(25, 100)).toBe(4)
    expect(breakevenOf(-5, 100)).toBe(Infinity)
    expect(breakevenOf(null, 100)).toBeNull()
  })
  it('classifies ROAS against breakeven', () => {
    expect(beStatus(5, 4).kind).toBe('good')
    expect(beStatus(4.2, 4).kind).toBe('warn')
    expect(beStatus(3, 4).kind).toBe('bad')
    expect(beStatus(3, null).kind).toBe('none')
    expect(beStatus(3, Infinity).kind).toBe('bad')
  })
})
describe('orders (D2)', () => {
  it('reads chMap orders and the previous period on the same basis', () => {
    const data = { chMap: { Amazon: { orders: 100 } }, amzSC: { prevOrders: 40 }, amzVC: { prevUnits: 10 } }
    const r = channelOrders(data, 'Amazon')
    expect(r.cur).toBe(100); expect(r.prev).toBe(50)
  })
  it('is null when there is no data', () => { expect(channelOrders(null, 'D2C')).toEqual({ cur: null, prev: null }) })
})
describe('helpers', () => {
  it('pctChange', () => { expect(pctChange(110, 100)).toBeCloseTo(10); expect(pctChange(1, 0)).toBeNull() })
  it('pacing run rate', () => {
    const p = pacingBox({ spent: 110, daysElapsed: 11, daysInMonth: 31, lastMonth: 200, monthLabel: 'Dec', lastLabel: 'Nov' })
    expect(p.projected).toBeCloseTo(310); expect(p.vsLast).toBeCloseTo(55)
  })
  it('weekly series sums spend and dashes only spend previous', () => {
    const cur = [{ date: '2026-12-01', spend: 10, revenue: 50 }, { date: '2026-12-02', spend: 20, revenue: 100 }]
    const s = chartSeries(cur, [{ date: '2026-11-20', spend: 5, revenue: 1 }], 'spend', 'weekly')
    expect(s.points).toHaveLength(1); expect(s.points[0].value).toBe(30); expect(s.points[0].prev).toBe(5)
    expect(chartSeries(cur, null, 'roas', 'daily').points[0].value).toBe(5)
  })
  it('tab order follows Sales (D6)', () => { expect(AD_TAB_ORDER.slice(0, 3)).toEqual(['All', 'D2C', 'Amazon']) })
})

describe('chartSeries partial day (Round 5 item 6)', () => {
  const daily = [{ date: '2026-12-10', spend: 100, revenue: 300 }, { date: '2026-12-11', spend: 120, revenue: 360 }, { date: '2026-12-12', spend: 5, revenue: 10 }]
  it('marks today and keeps it out of highest / lowest', () => {
    const r = chartSeries(daily, null, 'spend', 'daily', null, '2026-12-12')
    expect(r.points.map(p => !!p.partial)).toEqual([false, false, true])
    expect(r.lo).toBe(100)
    expect(r.hi).toBe(120)
  })
  it('a fully past range is unaffected', () => {
    const r = chartSeries(daily, null, 'spend', 'daily', null, '2026-12-13')
    expect(r.points.some(p => p.partial)).toBe(false)
    expect(r.lo).toBe(5)
  })
})
