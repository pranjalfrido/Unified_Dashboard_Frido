import { describe, it, expect } from 'vitest'
import { unitsAsOrders } from './unitsAsOrders.js'

const base = () => ({
  totalRev: 1000, nOrders: 100, blendedAOV: 10,
  chMap: { Shopify: { rev: 400, orders: 40, qty: 50 }, Blinkit: { rev: 100, orders: 10, qty: 25 }, Amazon: { rev: 500, orders: 50, qty: 120 } },
  dailyArr: [{ date: 'd1', Shopify_o: 20, Blinkit_o: 5, Blinkit_u: 12, Amazon_o: 25, Amazon_u: 60 }, { date: 'd2', Shopify_o: 20, Blinkit_o: 5, Blinkit_u: 13, Amazon_o: 25, Amazon_u: 60 }],
  blinkit: { totals: { orders: 10, units: 25 }, states: [{ state: 'K', orders: 4, units: 9 }], prevOrders: 8, prevUnits: 20 },
  amzSC: { totalOrders: 36, fulfillment: [{ orders: 30 }, { orders: 5 }], daily: [{ date: 'd1', orders: 17 }, { date: 'd2', orders: 18 }] },
  amzVC: { accounts: [{ account: 'A', orderedUnits: 40 }, { account: 'B', orderedUnits: 30 }], daily: [{ date: 'd1', orderedUnits: 33 }, { date: 'd2', orderedUnits: 37 }] },
})

describe('unitsAsOrders', () => {
  it('counts units as orders for quick commerce and Vendor Central only', () => {
    const o = unitsAsOrders(base())
    expect(o.chMap.Shopify.orders).toBe(40)
    expect(o.chMap.Blinkit.orders).toBe(25)
    expect(o.chMap.Amazon.orders).toBe(35 + 70) // SC FBA+MFN + VC units
    expect(o.nOrders).toBe(100 + 15 + 55)
    expect(o.blendedAOV).toBeCloseTo(1000 / 170)
  })
  it('keeps every other field (revenue, units) as it was', () => {
    const o = unitsAsOrders(base())
    expect(o.chMap.Blinkit.rev).toBe(100); expect(o.chMap.Blinkit.qty).toBe(25); expect(o.chMap.Amazon.qty).toBe(120); expect(o.totalRev).toBe(1000)
  })
  it('adjusts daily orders and the channel objects', () => {
    const o = unitsAsOrders(base())
    expect(o.dailyArr.map(r => r.Blinkit_o)).toEqual([12, 13])
    expect(o.dailyArr.map(r => r.Amazon_o)).toEqual([17 + 33, 18 + 37])
    expect(o.dailyArr[0].Shopify_o).toBe(20)
    expect(o.blinkit.totals.orders).toBe(25); expect(o.blinkit.states[0].orders).toBe(9); expect(o.blinkit.prevOrders).toBe(20)
    expect(o.amzVC.accounts.map(a => a.orders)).toEqual([40, 30])
  })
  it('is pure and idempotent', () => {
    const d = base(); const snap = JSON.stringify(d)
    const o = unitsAsOrders(d)
    expect(JSON.stringify(d)).toBe(snap)
    expect(unitsAsOrders(o)).toBe(o)
  })
  it('leaves a payload without channel totals alone', () => {
    const d = { totalRev: 5 }
    expect(unitsAsOrders(d)).toBe(d)
  })
})
