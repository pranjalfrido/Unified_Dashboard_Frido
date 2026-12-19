import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { splitLegacyIntl } from '../../intlSplit.js'
import { CHANNELS, channelView, entityRows, channelReturn, viewReturnPct, offlineCredit, d2cSubPrevSummary, offlineSubPrevSummary, chSummary, returnsModel, offlineSubMatch } from './channelView.js'
import { offlineNet } from '../../offlineNet.js'

const d = splitLegacyIntl(JSON.parse(readFileSync('public/sales-data.json', 'utf8')))
const near = (a, b, tol = 1) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol)
const D2C = ['MyFrido', 'Mobility'], OFF = ['b2b', 'Stockist', 'MTGT', 'misc']

describe('D2C sub-tabs', () => {
  it('each sub-tab headline gross equals its row in the Sub-channels table, and both add up to the sub-channel total', () => {
    const rows = entityRows(d, 'shopify').rows
    let sum = 0, orders = 0
    for (const s of D2C) {
      const v = channelView(d, 'shopify', { d2cSub: s })
      near(v.totalRev, rows.find(r => r.key === s).value, 0.5)
      expect(v.nOrders).toBe(rows.find(r => r.key === s).orders)
      sum += v.totalRev; orders += v.nOrders
    }
    near(sum, Object.values(d.subChannelMap).reduce((a, v) => a + v.rev, 0), 1)
    expect(orders).toBe(Object.values(d.subChannelMap).reduce((a, v) => a + v.orders, 0))
  })
  it('the entity table shows one row on a sub-tab', () => {
    for (const s of D2C) { const r = entityRows(d, 'shopify', { d2cSub: s }).rows; expect(r.length).toBe(1); expect(r[0].key).toBe(s) }
  })
  it('daily chart is rescaled to the headline, categories come from that sub-channel only', () => {
    for (const s of D2C) {
      const v = channelView(d, 'shopify', { d2cSub: s })
      near(v.dailyArr.reduce((a, r) => a + r.Shopify, 0), v.totalRev, 2)
      near(Object.values(v.catMap).reduce((a, x) => a + x.rev, 0), v.totalRev, Math.max(1000, v.totalRev * 0.01))
    }
    const all = channelView(d, 'shopify'), my = channelView(d, 'shopify', { d2cSub: 'MyFrido' })
    expect(my.totalRev).toBeLessThan(all.totalRev)
  })
  it('previous-period fields that are not derivable are empty, never the whole-D2C figure', () => {
    const v = channelView(d, 'shopify', { d2cSub: 'Mobility' })
    expect(v.noPrev).toBe(true); expect(v.prevOrders).toBeUndefined(); expect(v.prevDailyArr).toEqual([])
    expect(v.catPrevMap).toEqual({}); expect(v.subCatPrevMap).toEqual({})
    const p = d2cSubPrevSummary(chSummary(d, 'shopify'), 'Mobility')
    expect(p.nOrders).toBeNull(); expect(p.netRevenueCalc).toBeNull(); expect(p.daily).toEqual([]); expect(p.skuRev).toBeNull()
    expect(p.totalRev).toBe(chSummary(d, 'shopify').subRev.Mobility)
  })
  it('Return % follows the sub-tab (own resolved rows) and the returns card uses its rows', () => {
    for (const s of D2C) {
      const r = viewReturnPct(d, 'shopify', { d2cSub: s })
      if (r != null) { expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(100) }
      const m = returnsModel(d, 'shopify', { d2cSub: s }); if (m) expect(m.tiles.total).toBeCloseTo(r, 6)
    }
  })
})

describe('Offline sub-tabs', () => {
  const total = channelView(d, 'offline')
  it('sub-tabs add up to Offline Overall (gross, orders) and the entity table shows only that sub-channel group', () => {
    let g = 0, o = 0
    for (const s of OFF) {
      const v = channelView(d, 'offline', { sub: s }); g += v.totalRev; o += v.nOrders
      const rows = entityRows(d, 'offline', { sub: s }).rows
      near(rows.reduce((a, r) => a + r.value, 0), v.totalRev, 0.5)
      for (const r of rows) expect(offlineSubMatch(s)({ subChannel: r.key })).toBe(true)
    }
    near(g, total.totalRev, 1); expect(o).toBe(total.nOrders)
  })
  it('categories, SKUs and the daily chart follow the sub-tab', () => {
    for (const s of OFF) {
      const v = channelView(d, 'offline', { sub: s })
      near(v.dailyArr.reduce((a, r) => a + r.offline_sales, 0), v.totalRev, 2)
      expect(v.skuRows.length).toBeLessThanOrEqual(total.skuRows.length + 1)
      expect(Object.values(v.catMap).reduce((a, x) => a + x.rev, 0)).toBeLessThanOrEqual(total.totalRev + 1)
    }
    const b2b = channelView(d, 'offline', { sub: 'b2b' })
    expect(b2b.skuRows.length).toBeLessThan(channelView(d, 'offline').skuRows.length + 1)
  })
  it('credit notes tile: ex-GST value and % of gross follow the sub-tab and add up', () => {
    let cn = 0
    for (const s of OFF) { const c = offlineCredit(d, s); cn += c.value; const t = offlineNet(d.offline.totalsBySub, offlineSubMatch(s)); near(c.value, t.cnExcRev, 0.01); if (t.revSales > 0) near(c.pctOfGross, t.cnRev / t.revSales * 100, 1e-6) }
    near(cn, offlineCredit(d, 'all').value, 1)
  })
  it('Return % of Offline = credit notes ÷ gross (Overview value on Overall)', () => {
    near(channelReturn(d, 'offline').value, offlineCredit(d, 'all').pctOfGross, 1e-6)
    for (const s of OFF) { const c = offlineCredit(d, s); if (c.pctOfGross != null) near(viewReturnPct(d, 'offline', { sub: s }), c.pctOfGross, 1e-6) }
  })
  it('previous-period summary of a sub-tab uses only that sub-channel rows', () => {
    const p = offlineSubPrevSummary({ totalsBySub: d.offline.prevBySub, daily: [], regionRows: [], tierRows: [], skuRows: [] }, 'Stockist')
    const t = offlineNet(d.offline.prevBySub, offlineSubMatch('Stockist')); near(p.totalRev, t.revSales, 0.01); expect(p.nOrders).toBe(t.orders)
  })
})

describe('Return % tile on every channel', () => {
  it('every channel tab lists the returns tile; channels with no source return null (shown as Not available)', () => {
    for (const id of Object.keys(CHANNELS).filter(i => !CHANNELS[i].pending)) expect(CHANNELS[id].kpis).toContain('returns')
    for (const id of ['blinkit', 'zepto', 'instamart']) expect(channelReturn(d, id).value).toBeNull()
    for (const id of ['shopify', 'amazon', 'flipkart', 'myntra', 'ebo', 'cred', 'firstcry', 'offline']) expect(channelReturn(d, id).limit).not.toBeNull()
  })
})
