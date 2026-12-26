import { describe, it, expect } from 'vitest'
import { validateHourlyRequest, shapeHourly, sourceLabel, todayIST as apiToday } from '../../../../api/_d2cHourly.js'
import { hourRows, tableRows, withShare, pct, istHour, istClock, hourLabel, hourRange, todayIST } from './hourlyModel.js'

// 25 Dec 2026, 19:01 IST
const NOW = new Date('2026-12-25T13:31:00Z')

describe('validateHourlyRequest', () => {
  it('defaults to today (IST) and Overall', () => {
    expect(validateHourlyRequest({}, NOW)).toEqual({ date: '2026-12-25', sub: '', isToday: true })
  })
  it('accepts a past date and a store', () => {
    expect(validateHourlyRequest({ date: '2026-12-24', sub: 'Mobility' }, NOW)).toEqual({ date: '2026-12-24', sub: 'Mobility', isToday: false })
  })
  it('rejects future, too-old and malformed dates and unknown stores', () => {
    expect(validateHourlyRequest({ date: '2026-12-26' }, NOW).error).toBeTruthy()
    expect(validateHourlyRequest({ date: '2023-12-31' }, NOW).error).toBeTruthy()
    expect(validateHourlyRequest({ date: "2026-12-24' OR 1=1" }, NOW).error).toBeTruthy()
    expect(validateHourlyRequest({ sub: 'Amazon' }, NOW).error).toBeTruthy()
  })
  it('IST day rolls over at 18:30 UTC', () => {
    expect(apiToday(new Date('2026-12-25T18:29:00Z'))).toBe('2026-12-25')
    expect(apiToday(new Date('2026-12-25T18:30:00Z'))).toBe('2026-12-26')
    expect(todayIST(new Date('2026-12-25T18:30:00Z'))).toBe('2026-12-26')
  })
})

describe('sourceLabel', () => {
  it('keeps UTM sources as they are', () => {
    expect(sourceLabel('google')).toEqual({ label: 'google', utm: true })
  })
  it('names Shopify channels for orders without UTM', () => {
    expect(sourceLabel('~432505978881')).toMatchObject({ label: 'No UTM · Website checkout', utm: false, raw: '432505978881' })
    expect(sourceLabel('~channel:abc').label).toBe('No UTM · Other sales channel')
    expect(sourceLabel('~999').label).toBe('No UTM · 999')
  })
})

const ROWS = {
  hourly: [
    { day: 'cur', hr: 0, orders: 10, rev: 1000, units: 12, c_orders: 1, c_rev: 100 },
    { day: 'cur', hr: 18, orders: 20, rev: 3000, units: 25, c_orders: 0, c_rev: 0 },
    { day: 'cur', hr: 19, orders: 2, rev: 200, units: 2, c_orders: 0, c_rev: 0 },
    { day: 'prev', hr: 0, orders: 8, rev: 800, units: 9 },
    { day: 'prev', hr: 18, orders: 25, rev: 2500, units: 30 },
    { day: 'prev', hr: 22, orders: 5, rev: 700, units: 5 },
  ],
  payment: [
    { w: 'cur', payment_type: 'COD', orders: 12, rev: 1400, units: 14, c_orders: 1, c_rev: 100 },
    { w: 'cur', payment_type: 'Prepaid', orders: 20, rev: 2800, units: 25, c_orders: 0, c_rev: 0 },
    { w: 'cmp', payment_type: 'Prepaid', orders: 33, rev: 3300, units: 39, c_orders: 0, c_rev: 0 },
    { w: 'rest', payment_type: 'Prepaid', orders: 5, rev: 700, units: 5, c_orders: 0, c_rev: 0 },
  ],
  sources: [
    { w: 'cur', source: 'google', orders: 5, rev: 500 },
    { w: 'cur', source: '~432505978881', orders: 27, rev: 3700 },
    { w: 'cmp', source: 'google', orders: 3, rev: 400 },
  ],
  products: [
    { w: 'cur', sku: 'A', title: 'Cushion · Blue', units: 3, value: 900, orders: 3 },
    { w: 'cur', sku: 'B', title: 'Insole', units: 5, value: 1500, orders: 4 },
    { w: 'cmp', sku: 'A', title: 'Cushion · Blue', units: 2, value: 600, orders: 2 },
  ],
  meta: [{ cutoff: { value: '2026-12-25T13:31:00.000Z' }, latest: { value: '2026-12-25T13:31:00.000Z' } }],
}

describe('shapeHourly', () => {
  const d = shapeHourly({ date: '2026-12-25', sub: '', isToday: true }, ROWS)
  it('totals: today so far, yesterday to the same time, yesterday full day', () => {
    expect(d.prevDate).toBe('2026-12-24')
    expect(d.totals.cur).toMatchObject({ rev: 4200, orders: 32, units: 39, cRev: 100, cOrders: 1 })
    expect(d.totals.cur.aov).toBeCloseTo(131.25)
    expect(d.totals.cmp).toMatchObject({ rev: 3300, orders: 33 })
    expect(d.totals.prevFull).toMatchObject({ rev: 4000, orders: 38 })
  })
  it('24 hours with both days filled in', () => {
    expect(d.hours).toHaveLength(24)
    expect(d.hours[18]).toMatchObject({ rev: 3000, orders: 20, prevRev: 2500, prevOrders: 25 })
    expect(d.hours[5]).toMatchObject({ rev: 0, prevRev: 0 })
  })
  it('payment in Prepaid, COD order; sources by revenue with labels; products by value', () => {
    expect(d.payment.map(p => p.key)).toEqual(['Prepaid', 'COD'])
    expect(d.sources.map(s => s.label)).toEqual(['No UTM · Website checkout', 'google'])
    expect(d.sources[1]).toMatchObject({ rev: 500, prevRev: 400 })
    expect(d.products.map(p => p.sku)).toEqual(['B', 'A'])
    expect(d.products[1]).toMatchObject({ value: 900, prevValue: 600, units: 3, prevUnits: 2, title: 'Cushion · Blue' })
  })
  it('reads BigQuery timestamp objects', () => {
    expect(d.cutoff).toBe('2026-12-25T13:31:00.000Z')
  })

  it('hourRows: hours after the cutoff stay empty, the cutoff hour is in progress', () => {
    const rows = hourRows(d)
    expect(rows[19]).toMatchObject({ inProgress: true, live: true, curRev: 200, cum: 4200 })
    expect(rows[20]).toMatchObject({ live: false, curRev: null, cum: null })
    expect(rows[22].prevCum).toBe(4000)
    expect(rows[18].delta).toBeCloseTo(20)
    expect(tableRows(rows).map(r => r.hour)).toEqual([0, 18, 19])
  })
  it('hourRows: a past day is complete, no hour in progress', () => {
    const rows = hourRows({ ...d, isToday: false })
    expect(rows.some(r => r.inProgress)).toBe(false)
    expect(rows[23]).toMatchObject({ live: true, curRev: 0 })
    expect(tableRows(rows).map(r => r.hour)).toEqual([0, 18, 19, 22])
  })
  it('hourRows: today with no orders yet shows nothing', () => {
    const rows = hourRows({ ...d, cutoff: null })
    expect(rows.every(r => !r.live)).toBe(true)
  })
})

describe('formatting helpers', () => {
  it('IST clock and hour labels', () => {
    expect(istHour('2026-12-25T13:31:00Z')).toBe(19)
    expect(istClock('2026-12-25T13:31:00Z')).toBe('7:01 PM')
    expect(istClock('2026-12-24T18:35:00Z')).toBe('12:05 AM')
    expect(hourLabel(0)).toBe('12 AM')
    expect(hourRange(23)).toBe('11 PM–12 AM')
  })
  it('pct and share', () => {
    expect(pct(120, 100)).toBeCloseTo(20)
    expect(pct(5, 0)).toBeNull()
    expect(withShare([{ rev: 1 }, { rev: 3 }]).map(x => x.share)).toEqual([25, 75])
  })
})
