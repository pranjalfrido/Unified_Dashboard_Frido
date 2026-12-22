import { describe, it, expect } from 'vitest'
import { splitRollupRows, isTotalRow, prevSummaryBySub, prevDailyBySub, skuPrevBySub, subCatPrevBySub, stateMapBySub, cityRowsBySub, tierRowsBySub } from '../../api/_subChannelRollup.js'

describe('subChannelRollup', () => {
  it('treats rows without is_total (old cache shape) as totals', () => {
    expect(isTotalRow({ rev: 1 })).toBe(true)
    expect(isTotalRow({ is_total: 0 })).toBe(false)
    expect(isTotalRow({ is_total: '1' })).toBe(true)
  })
  it('splits totals from sub rows and keeps old readers on totals only', () => {
    const r = { prevShopify: [{ is_total: 1, rev: '10' }, { is_total: 0, sub_channel: 'MyFrido', rev: '4' }, { is_total: 0, sub_channel: 'Shopify Frido', rev: '6' }], shState: [{ state: 'X', rev: '1' }] }
    const subs = splitRollupRows(r, ['prevShopify', 'shState', 'missing'])
    expect(r.prevShopify).toHaveLength(1)
    expect(r.shState).toHaveLength(1)
    expect(subs.prevShopify).toHaveLength(2)
    expect(subs.shState).toEqual([])
    expect(subs.missing).toEqual([])
    expect(r.missing).toEqual([])
  })
  it('builds prev summary / daily / category / sku maps per lower-cased sub-channel', () => {
    expect(prevSummaryBySub([{ sub_channel: 'MyFrido', rev: '4', exc_rev: '3', orders: '2', units: '5', rto_orders: '1' }]).myfrido)
      .toMatchObject({ rev: 4, excRev: 3, orders: 2, units: 5, rtoOrders: 1, cancelledOrders: 0 })
    expect(prevDailyBySub([{ sub_channel: 'A', date: '2026-01-01', rev: '2' }]).a).toEqual([{ date: '2026-01-01', rev: 2 }])
    expect(subCatPrevBySub([{ sub_channel: 'A', Category: 'C', SubCategory: null, rev: '3' }]).a).toEqual({ 'C::Others': 3 })
    expect(skuPrevBySub([{ sub_channel: 'A', Category: 'C', SubCategory: 'S', sku: 'K', rev: '3' }]).a).toEqual({ C: { S: { K: 3 } } })
  })
  it('builds geo maps per sub-channel', () => {
    expect(stateMapBySub([{ sub_channel: 'A', state: 'GOA', rev: '5', orders: '2', units: '3', cities: '4', rto_orders: '1', return_rev: '2' }]).a.GOA)
      .toEqual({ rev: 5, orders: 2, units: 3, cities: { size: 4 }, rtoOrders: 1, returnRev: 2 })
    expect(cityRowsBySub([{ sub_channel: 'A', city: 'Pune', state: 'Mh', orders: '1', rev: '2' }]).a[0]).toMatchObject({ city: 'Pune', rev: 2 })
    expect(tierRowsBySub([{ sub_channel: 'A', city_tier: '1', tier_label: 'T1', orders: '1', rev: '2', units: '1' }]).a[0]).toMatchObject({ tier: 1, label: 'T1' })
  })
})
