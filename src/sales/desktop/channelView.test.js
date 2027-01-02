import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { splitLegacyIntl } from '../../intlSplit.js'

import { CHANNELS, channelView, entityRows, chSummary, returnsModel, catHeatTable, amazonScope, channelReturn } from './channelView.js'
import { channelReturnPcts } from '../../overview/desktop/overviewDesktopData.js'

const d = splitLegacyIntl(JSON.parse(readFileSync('public/sales-data.json', 'utf8'))) // as dataCache.js loads it (B1)
const ids = Object.keys(CHANNELS).filter(i => !CHANNELS[i].pending)
const near = (a, b, tol = 1) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol)

describe('D2C sub-channels vs previous', () => {
  it('previous-period gross per sub-channel comes from chSummary(prev).subRev and fills the vs-prev column', () => {
    const sub = chSummary(d, 'shopify').subRev
    const first = Object.keys(d.subChannelMap || {}).find(k => d.subChannelMap[k].rev > 0)
    if (!first) return
    expect(sub[first]).toBe(d.subChannelMap[first].rev)
    const rows = entityRows(d, 'shopify', { prevSub: sub }).rows
    expect(rows.find(r => r.key === first).prev).toBe(sub[first])
    expect(entityRows(d, 'shopify').rows.find(r => r.key === first).prev).toBeNull()
  })
})
describe('channel view = the Overview channel row', () => {
  for (const id of ids) {
    const k = CHANNELS[id].key
    it(`${id}: gross, net, orders, units equal chMap.${k}`, () => {
      const v = channelView(d, id), m = d.chMap[k] || {}
      near(v.totalRev, m.rev || 0); near(v.netRevenueCalc, m.netRev || 0); expect(v.nOrders).toBe(m.orders || 0); expect(v.totalQty).toBe(m.qty || 0)
    })
    it(`${id}: daily rows add up to the gross`, () => {
      const v = channelView(d, id)
      // Flipkart / Myntra: the headline gross is real orders only; their daily series also carries estimate-filled days, so it can only be larger
      const sum = v.dailyArr.reduce((s, r) => s + r[k], 0)
      if (CHANNELS[id].estimate) expect(sum).toBeGreaterThanOrEqual(v.totalRev - 2)
      else near(sum, v.totalRev, 2)
    })
  }
  it('Return % is the Overview channel-row value', () => {
    for (const id of ['shopify', 'ebo', 'cred', 'firstcry']) expect(channelReturn(d, id).value).toBe(channelReturnPcts(d)[CHANNELS[id].key] ?? null)
  })
  it('category rows add up to the channel gross (Flipkart and Myntra leave out their estimate days)', () => {
    for (const id of ids.filter(i => i !== 'flipkart' && i !== 'myntra' && i !== 'amazon')) {
      const v = channelView(d, id)
      near(Object.values(v.catMap).reduce((s, x) => s + x.rev, 0), v.totalRev, Math.max(500, v.totalRev * 0.001))
    }
  })
  it('entity table rows add up to the gross for D2C, EBO, Amazon, Offline', () => {
    for (const id of ['shopify', 'ebo', 'amazon', 'offline']) {
      const v = channelView(d, id)
      near(entityRows(d, id).rows.reduce((s, r) => s + r.value, 0), v.totalRev, Math.max(500, v.totalRev * 0.001))
    }
  })
  it('Offline sub-view B2B + Stockist + Misc = Overall', () => {
    const all = channelView(d, 'offline').totalRev
    near(['b2b', 'Stockist', 'misc'].reduce((s, x) => s + channelView(d, 'offline', { sub: x }).totalRev, 0), all, 1)
  })
  it('Amazon Seller + Vendor Central = Amazon', () => {
    const b = channelView(d, 'amazon')
    near(amazonScope(b, d, 'sc').totalRev + amazonScope(b, d, 'vc').totalRev, b.totalRev, 2)
  })
  it('previous-period summary has the same fields the headline reads', () => {
    const s = chSummary(d, 'shopify')
    for (const f of ['totalRev', 'netRevenueCalc', 'nOrders', 'totalQty', 'blendedAOV', 'blendedASP', 'daily', 'skuRev']) expect(s[f]).toBeDefined()
  })
})
describe('returns and category × day', () => {
  it('D2C / EBO return tiles come from resolvedAgg', () => {
    const r = returnsModel(d, 'shopify')
    if (r) { expect(r.tiles.total).toBeGreaterThan(0); expect(r.days.length).toBeGreaterThan(0) }
  })
  it('category × day grand total = sum of the map', () => {
    const map = { A: { s1: { '2026-12-01': { rev: 10, units: 1 }, '2026-12-02': { rev: 5, units: 1 } } }, B: { s2: { '2026-12-01': { rev: 7, units: 2 } } } }
    const t = catHeatTable({ subCatDateMap: map, dates: ['2026-12-01', '2026-12-02'], mode: 'gross' })
    expect(t.grand).toBe(22); expect(t.rows[0].name).toBe('A')
    expect(catHeatTable({ subCatDateMap: map, dates: ['2026-12-01', '2026-12-02'], mode: 'units' }).grand).toBe(4)
  })
  it('sub-category rows add up to their category, in every measure and grouping', () => {
    const map = { A: { s1: { '2026-12-01': { rev: 10, units: 1 }, '2026-12-08': { rev: 5, units: 1 } }, s2: { '2026-12-01': { rev: 2, units: 3 } } } }
    for (const mode of ['gross', 'net', 'units']) for (const group of ['daily', 'weekly']) {
      const t = catHeatTable({ subCatDateMap: map, dates: ['2026-12-01', '2026-12-08'], mode, group, ratio: 0.8 })
      const r = t.rows[0]
      expect(r.subs.map(x => x.name)).toEqual(mode === 'units' ? ['s2', 's1'] : ['s1', 's2'])
      r.cells.forEach((v, i) => expect(r.subs.reduce((s, x) => s + x.cells[i], 0)).toBeCloseTo(v))
      expect(r.subs.reduce((s, x) => s + x.total, 0)).toBeCloseTo(r.total)
    }
  })
})
describe('Amazon sections are Seller Central like-for-like', () => {
  it('category rows add up to Seller Central gross', () => {
    const v = channelView(d, 'amazon')
    near(Object.values(v.catMap).reduce((s, x) => s + x.rev, 0), d.amzSC.netCalc.gross, d.amzSC.netCalc.gross * 0.002)
  })
})
