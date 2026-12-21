import { describe, it, expect } from 'vitest'
import { adsOrders, tabBreakeven, beLine, overallBeByProd, credView } from './adsParityMobile.js'
import { channelOrders, channelTableRows } from './desktop/adsV2Data.js'

const data = {
  chMap: { Shopify: { orders: 1000 }, Amazon: { orders: 500 }, Flipkart: { orders: 100 } },
  shopify: { prevOrders: 800 }, amzSC: { prevOrders: 400 }, amzVC: { prevUnits: 50 }, flipkart: { prevOrders: 90 },
}
const totals = [{ platform: 'Meta', spend: 300 }, { platform: 'Google', spend: 100 }, { platform: 'Amazon', spend: 200 }, { platform: 'Flipkart', spend: 50 }]
const base = { data, totals, prevTotals: {}, netRev: { D2C: 4000, Amazon: 1500, Flipkart: 300 }, prevNetRev: {}, credSpend: 0, ordersReady: true, filtered: false }

describe('Ads phone parity (M22, M23)', () => {
  it('Amazon cost / order uses the Sales order count, as the desktop', () => {
    const o = adsOrders({ ...base, tab: 'Amazon', heroSpend: 200, prevSpend: 180 })
    expect(o.cur).toBe(channelOrders(data, 'Amazon').cur)
    expect(o.cpo).toBeCloseTo(200 / 500, 8)
    expect(o.prev).toBe(450)
  })
  it('Overall orders = the ad channels only (Channels table total)', () => {
    const o = adsOrders({ ...base, tab: null, heroSpend: 650, prevSpend: 600 })
    expect(o.cur).toBe(channelTableRows({ ...base }).total.orders)
    expect(o.cur).toBe(1600) // D2C + Amazon + Flipkart only (EBO / offline are not ad channels)
  })
  it('nothing by category or before live sales', () => {
    expect(adsOrders({ ...base, tab: 'D2C', heroSpend: 1, prevSpend: 1, filtered: true }).cur).toBeNull()
    expect(adsOrders({ ...base, tab: 'D2C', heroSpend: 1, prevSpend: 1, ordersReady: false }).cur).toBeNull()
  })
  it('breakeven = gross ex GST ÷ CM1 over the margins; Infinity when CM1 <= 0', () => {
    expect(tabBreakeven({ a: { cm1: 10, excRev: 39.2 }, b: { cm1: 10, excRev: 39.2 } })).toBeCloseTo(3.92, 8)
    expect(tabBreakeven({ a: { cm1: -1, excRev: 5 } })).toBe(Infinity)
    expect(tabBreakeven({})).toBeNull()
    expect(overallBeByProd({ margins: { x: { cm1: 0, excRev: 5 }, y: { cm1: 2, excRev: 6 } } })).toEqual({ x: Infinity, y: 3 })
  })
  it('breakeven line with headroom and desktop colour', () => {
    const l = beLine(5.2, 3.92)
    expect(l.text).toBe('BE 3.92x · 33% above breakeven')
    expect(beLine(3.9, 3.92).kind).toBe('bad')
    expect(beLine(3, null)).toBeNull()
  })
  it('CRED: spend shared by revenue share', () => {
    const v = credView({ additionalSpend: 100, byCategory: [{ category: 'A', excRev: 300, orders: 3 }, { category: 'B', excRev: 100, orders: 1 }], byProduct: [], totals: { rev: 500, orders: 4, units: 6 } })
    expect(v.cats.map(c => c.spend)).toEqual([75, 25])
    expect(v.aov).toBe(125)
  })
})
