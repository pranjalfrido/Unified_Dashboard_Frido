import { describe, it, expect } from 'vitest'
import { shapeHourly } from '../../../../api/_d2cHourly.js'
import { hourRows } from './hourlyModel.js'
import { projection, paceRatio, liveStats, insightCards, chartRows, chartStats, kpiTiles, paymentView, sourceView, productView, familyView, minutesIn, askQuestion } from './insights.js'

// Today = 26 Dec, synced up to 13:03 IST (07:33 UTC). Yesterday at the same time: 100, full day 300.
const h = (day, hr, orders, rev, units = orders) => ({ day, hr, orders, rev, units, c_orders: 0, c_rev: 0 })
const RAW = {
  hourly: [
    h('cur', 10, 10, 40), h('cur', 11, 10, 30), h('cur', 12, 10, 50), h('cur', 13, 1, 5),
    h('prev', 10, 8, 30), h('prev', 11, 10, 40), h('prev', 12, 8, 30), h('prev', 13, 5, 20),
    h('prev', 18, 10, 60), h('prev', 19, 10, 70), h('prev', 20, 10, 50),
  ],
  payment: [
    { w: 'cur', payment_type: 'Prepaid', orders: 24, rev: 100, units: 24, c_orders: 1, c_rev: 5 },
    { w: 'cur', payment_type: 'COD', orders: 7, rev: 25, units: 7, c_orders: 0, c_rev: 0 },
    { w: 'cmp', payment_type: 'Prepaid', orders: 18, rev: 70, units: 18, c_orders: 0, c_rev: 0 },
    { w: 'cmp', payment_type: 'COD', orders: 8, rev: 30, units: 8, c_orders: 0, c_rev: 0 },
    { w: 'rest', payment_type: 'Prepaid', orders: 40, rev: 200, units: 40, c_orders: 0, c_rev: 0 },
  ],
  sources: [
    { w: 'cur', source: 'facebook', orders: 20, rev: 50 },
    { w: 'cur', source: '~432505978881', orders: 11, rev: 75 },
    { w: 'cmp', source: 'facebook', orders: 15, rev: 40 },
  ],
  products: [
    { w: 'cur', sku: 'PC-M', title: 'Posture Corrector · M', family: 'Posture Corrector', variant: 'M', units: 5, value: 50, orders: 5 },
    { w: 'cur', sku: 'PC-L', title: 'Posture Corrector · L', family: 'Posture Corrector', variant: 'L', units: 3, value: 30, orders: 3 },
    { w: 'cur', sku: 'BELT', title: 'Heating Belt', family: 'Heating Belt', variant: null, units: 2, value: 40, orders: 2 },
    { w: 'cmp', sku: 'PC-M', title: 'Posture Corrector · M', family: 'Posture Corrector', variant: 'M', units: 4, value: 40, orders: 4 },
  ],
  product_hours: [{ day: 'cur', hr: 12, sku: 'PC-M', units: 2, value: 20 }, { day: 'prev', hr: 12, sku: 'PC-M', units: 1, value: 10 }],
  meta: [{ cutoff: { value: '2026-12-26T07:33:00.000Z' } }],
}
const data = shapeHourly({ date: '2026-12-26', sub: '', isToday: true }, RAW)
const rows = hourRows(data)

describe('API product fields', () => {
  it('product share base is every product, not the top 25', () => {
    expect(data.productTotals).toMatchObject({ value: 120, prevValue: 40 })
    expect(productView(data)[0]).toMatchObject({ sku: 'PC-M', name: 'Posture Corrector', variant: 'M' })
    expect(productView(data)[0].share).toBeCloseTo(41.67, 1)
  })
  it('families add up variants', () => {
    expect(data.families[0]).toMatchObject({ family: 'Posture Corrector', value: 80, variants: 2, units: 8 })
    expect(familyView(data)[0].share).toBeCloseTo(66.67, 1)
  })
  it('per-product hours for the drawer', () => {
    expect(data.products[0].hours.v[12]).toBe(20)
    expect(data.products[0].hours.pv[12]).toBe(10)
  })
})

describe('pace and projection', () => {
  it('projection = today so far + yesterday remaining × pace (= yesterday full day × pace)', () => {
    const p = projection(data)
    expect(paceRatio(data)).toBeCloseTo(1.25)
    expect(p.projected).toBeCloseTo(125 + (300 - 100) * 1.25)
    expect(p.projected).toBeCloseTo(300 * 1.25)
    expect(p.toCome).toBeCloseTo(250)
    expect(minutesIn(data)).toBe(3)
    expect(p.hoursLeft).toBeCloseTo(24 - 13.05, 2)
  })
  it('no projection on a past date', () => {
    expect(projection({ ...data, isToday: false })).toBeNull()
  })
})

describe('live stats and insights', () => {
  it('last full hour, this hour, hours beating yesterday', () => {
    const ls = liveStats(data, rows)
    expect(ls.lastFull).toMatchObject({ hour: 12, rev: 50, prevRev: 30 })
    expect(ls.thisHour).toMatchObject({ hour: 13, rev: 5, minutes: 3 })
    expect(ls.beat).toEqual({ n: 2, m: 3 })
  })
  it('PEAK fires; WATCH needs both 10% and ₹50K so a ₹10 drop does not fire; TRAFFIC and PRODUCT fire', () => {
    const tags = insightCards(data, rows).map(c => c.tag)
    expect(tags).toEqual(['PEAK', 'TRAFFIC', 'PRODUCT'])
    const big = shapeHourly({ date: '2026-12-26', sub: '', isToday: true }, { ...RAW, hourly: [...RAW.hourly.filter(x => !(x.day === 'cur' && x.hr === 11)), h('cur', 11, 10, 100000), h('prev', 11, 10, 200000)].filter(x => !(x.day === 'prev' && x.hr === 11 && x.rev === 40)) })
    const watch = insightCards(big, hourRows(big)).find(c => c.tag === 'WATCH')
    expect(watch.title).toMatch(/^11 AM–12 PM/)
  })
})

describe('chart', () => {
  it('done / live / projected split, peak, cumulative projection', () => {
    const { rows: cr, peak } = chartRows(data, rows, 'rev')
    expect(cr[12]).toMatchObject({ done: 50, liveVal: null, proj: null })
    expect(cr[13].liveVal).toBe(5)
    expect(cr[13].liveFull).toBeCloseTo(Math.max(5, 20 * 1.25))
    expect(cr[18].proj).toBeCloseTo(60 * 1.25)
    expect(cr[9].proj).toBeNull()
    expect(peak.hour).toBe(12)
    expect(cr[23].projCum).toBeCloseTo(125 - 5 + 25 + (60 + 70 + 50) * 1.25)
  })
  it('stats: ahead, busiest stretch still to come, still to come', () => {
    const st = chartStats(data, rows)
    expect(st.ahead).toBe(25)
    expect(st.stretch).toMatchObject({ from: 18, to: 21, value: 180 })
    expect(st.toCome).toBeCloseTo(250)
  })
})

describe('KPI, payment and source views', () => {
  it('KPI tiles carry context and today / yesterday values', () => {
    const k = Object.fromEntries(kpiTiles(data, rows).map(t => [t.k, t]))
    expect(k.orders.cur).toBe(31)
    expect(k.prepaid.cur).toBeCloseTo(24 / 31 * 100)
    expect(k.prepaid.deltaPts).toBeCloseTo(24 / 31 * 100 - 18 / 26 * 100)
    expect(k.cancel.lowerIsBetter).toBe(true)
  })
  it('payment shows % of revenue and % of orders, and explains the shift', () => {
    const pv = paymentView(data)
    const pre = pv.rows.find(r => r.key === 'Prepaid')
    expect(pre.revShare).toBeCloseTo(80)
    expect(pre.orderShare).toBeCloseTo(24 / 31 * 100)
    expect(pv.insight).toMatch(/^Prepaid share up/)
  })
  it('sources flag a low AOV against the D2C AOV', () => {
    const sv = sourceView(data)
    const fb = sv.rows.find(r => r.key === 'facebook')
    expect(fb.aov).toBeCloseTo(2.5)
    expect(fb.lowAov).toBe(true)
    expect(sv.insight).toMatch(/^facebook brings 65% of orders/)
  })
  it('NavAI question is built from the numbers', () => {
    expect(askQuestion(data)).toMatch(/up 25\.0% vs yesterday at the same time/)
  })
})
