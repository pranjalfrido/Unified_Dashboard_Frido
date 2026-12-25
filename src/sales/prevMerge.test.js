import { describe, it, expect } from 'vitest'
import { mergePrevDetail } from './prevMerge.js'
import { salesActionsFor } from './salesActionsFor.js'

// Laptop and phone Sales build the same prevState (mergePrevDetail) and call the same salesActionsFor, so they list the same ids.
// Before the fix the phone passed the fast summary only (no per-channel rows), so the channel-down and SKU cards never fired there.
const row = (sku, rev, channel = 'Shopify') => ({ sku, rev, units: 10, channel, subCategory: 'X' })
const data = {
  totalRev: 1e8, chMap: {}, dailyArr: [], skuRows: [row('A', 1e6), row('B', 9e6)],
  shopify: { totalRev: 9e7, nOrders: 50000, estimatedDays: 0 },
}
const filters = { start: '2026-12-01', end: '2026-12-11' }
const fast = { pr: { start: '2026-11-20', end: '2026-11-30' }, prev: { totalRev: 1e8, ch: { shopify: { totalRev: 1e8, nOrders: 50000 } } } }
const det = { prev: { regionRows: [], tierRows: [], skuRev: { A: 4e6, B: 9e6 }, ch: { shopify: { regionRows: [], tierRows: [], skuRev: { A: 4e6, B: 9e6 } } } } }

describe('mergePrevDetail', () => {
  it('fast + detail = the rows the SKU and channel rules read; fast alone is returned unchanged', () => {
    expect(mergePrevDetail(fast, null)).toBe(fast)
    const m = mergePrevDetail(fast, det)
    expect(m.prev.skuRev).toEqual({ A: 4e6, B: 9e6 })
    expect(m.prev.ch.shopify.skuRev).toEqual({ A: 4e6, B: 9e6 })
    expect(m.prev.totalRev).toBe(1e8)
    expect(m.pr).toEqual(fast.pr)
  })
  it('the same merged prevState gives the same action ids however it is reached (laptop / phone / Overview)', () => {
    const m = mergePrevDetail(fast, det)
    const laptop = salesActionsFor({ data, filters, prevState: m, id: 'all' }).map(a => a.id)
    const phone = salesActionsFor({ data, filters, prevState: mergePrevDetail(fast, det), id: 'all' }).map(a => a.id)
    expect(phone).toEqual(laptop)
  })
})
