import { describe, it, expect } from 'vitest'
import * as M from './model.js'

// A small hand-built payload in the shape shapeIntl() returns (api/_intlSales.js).
const tot = (ex, orders, extra = {}) => ({ ex, inv: ex, orders, units: orders, cxlOrders: 0, cxlEx: 0, refundEx: 0, custs: orders, aov: orders ? ex / orders : 0, ...extra })
const store = (name, platform, country, ccy, cur, prev, localCur = 0) => ({ store: name, platform, country, ccy, cur, prev, localCur, localPrev: 0 })
const months = ['2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const monthly = [
  // UAE sold ₹20 L a month a year ago and almost nothing now.
  ...months.map(mon => ({ mon, store: 'Shopify UAE', ex: mon <= '2026-02' ? 2000000 : 20000, orders: mon <= '2026-02' ? 400 : 2 })),
  // The US store relaunches in Nov 26 after a long gap.
  { mon: '2026-11', store: 'Shopify US', ex: 250000, orders: 60 },
  { mon: '2026-12', store: 'Shopify US', ex: 1350000, orders: 286 },
]

function fixture(over = {}) {
  const us = store('Shopify US', 'Shopify', 'US', 'USD', tot(1350000, 286), tot(250000, 60), 14600)
  const uae = store('Shopify UAE', 'Shopify', 'UAE', 'AED', tot(30000, 2), tot(9000, 1), 1300)
  return {
    start: '2026-12-01', end: '2026-12-27', prevStart: '2026-11-04', prevEnd: '2026-11-30', trendStart: '2025-07-01',
    totals: { cur: tot(1380000, 288, { cxlOrders: 3, refundEx: 2700 }), prev: tot(259000, 61, { cxlOrders: 1 }) },
    stores: [us, uae], monthly, daily: [],
    products: [
      { key: 'FR-OPPC-L1', sku: 'FR-OPPC-L1', name: 'Frido Posture Corrector - L', category: 'Orthotics', stores: 'Shopify US', units: 112, orders: 98, ex: 470000, prevEx: 90000, prevUnits: 20 },
      { key: 'FR-OPPC-M1', sku: 'FR-OPPC-M1', name: 'Frido Posture Corrector - M', category: 'Orthotics', stores: 'Shopify US', units: 59, orders: 55, ex: 250000, prevEx: 50000, prevUnits: 12 },
      { key: 'FR-OPPC-S1', sku: 'FR-OPPC-S1', name: 'Frido Posture Corrector - S', category: 'Orthotics', stores: 'Shopify US', units: 56, orders: 54, ex: 250000, prevEx: 0, prevUnits: 0 },
    ],
    sources: [{ src: 'facebook', orders: 279, ex: 1320000, prevEx: 0 }, { src: 'web', orders: 8, ex: 60000, prevEx: 0 }],
    unfulfilled: [{ store: 'Shopify US', orders: 57, oldest: '2026-12-09', ex: 300000 }],
    rates: [{ mon: '2026-12', usd: 92.57, aed: 25.21, gbp: 120.34, days: 19 }],
    platform: '',
    unfulfilledList: [], noSku: [], drafts: [], olderOpen: [], firstSale: { 'Shopify US': '2024-12-07' },
    ...over,
  }
}
const today = '2026-12-28'

describe('international desktop model', () => {
  it('writes the three hero bullets only from data', () => {
    const b = M.insights(fixture(), today)
    expect(b.map(x => x.key)).toEqual(['top', 'collapse', 'unf'])
    expect(b[0].text).toMatch(/^Shopify US is 97\.\d% of international sales/)
    expect(b[1].text).toMatch(/^UAE has almost stopped/)
    expect(b[2].text).toBe('57 Shopify US orders are not fulfilled yet, the oldest from 9 Dec (19 days)')
  })

  it('hides a bullet when its rule does not fire', () => {
    const b = M.insights(fixture({ unfulfilled: [{ store: 'Shopify US', orders: 3, oldest: '2026-12-25', ex: 1 }] }), today)
    expect(b.find(x => x.key === 'unf')).toBeUndefined()
  })

  it('says Customers is Shopify only when Amazon orders are in the period', () => {
    const amz = store('Amazon UAE', 'Amazon', 'UAE', 'AED', tot(3000, 1), tot(2600, 1))
    const d = fixture()
    const k = M.heroModel({ ...d, stores: [...d.stores, amz] }).kpis.find(x => x.key === 'custs')
    expect(k.was).toMatch(/^Shopify only/)
    const onlyAmz = M.heroModel({ ...d, stores: [amz] }).kpis.find(x => x.key === 'custs')
    expect(onlyAmz.value).toBe('—')
    expect(onlyAmz.delta).toBeNull()
    expect(M.heroModel(d).kpis.find(x => x.key === 'custs').was).toBe('was 61')
  })

  it('tags a relaunched store as live', () => {
    const live = M.monthlyModel(fixture()).live
    expect(live['2026-11']).toEqual(['Shopify US'])
    expect(live['2026-12']).toBeUndefined()
  })

  it('shows All orders fulfilled when nothing is open', () => {
    const a = M.attentionModel(fixture({ unfulfilled: [] }), today)
    expect(a.allFulfilled).toBe(true)
  })

  it('reads sizes off variant names, including two-size variants', () => {
    expect(M.splitName('Frido Posture Corrector - XL/2XL')).toEqual({ family: 'Frido Posture Corrector', variant: 'XL/2XL' })
    expect(M.sizeRank('XL/2XL')).toBeGreaterThan(M.sizeRank('XL'))
    expect(M.sizeRank('XL/2XL')).toBeLessThan(M.sizeRank('2XL'))
  })

  it('builds the rates chip from the last month', () => {
    expect(M.ratesChip(fixture())).toBe('Dec rates · USD 92.57 · AED 25.21 · GBP 120.34')
  })

  it('names the source that brings most Shopify orders', () => {
    expect(M.sourcesModel(fixture()).insight).toMatch(/^facebook brings 95\.\d% of Shopify sales \(279 of 287 orders\)/)
  })

  it('daily view: one bar per day, stacked by store, previous period matched day by day', () => {
    const d = M.dailyModel(fixture({
      daily: [{ d: '2026-12-01', store: 'Shopify US', ex: 50000, orders: 10 }, { d: '2026-12-01', store: 'Shopify UAE', ex: 5000, orders: 1 }, { d: '2026-12-27', store: 'Shopify US', ex: 80000, orders: 16 }],
      prevDaily: [{ d: '2026-11-04', store: 'Shopify US', ex: 20000, orders: 4 }, { d: '2026-11-30', store: 'Shopify US', ex: 9000, orders: 2 }],
    }), { today })
    expect(d.rows).toHaveLength(27)
    expect(d.stores).toEqual(['Shopify US', 'Shopify UAE'])
    expect(d.rows[0]).toMatchObject({ d: '2026-12-01', total: 55000, orders: 11, prevD: '2026-11-04', prev: 20000, partial: false })
    expect(d.rows[0].by).toEqual({ 'Shopify US': 50000, 'Shopify UAE': 5000 })
    expect(d.rows[1]).toMatchObject({ total: 0, prev: 0 })
    expect(d.rows[26]).toMatchObject({ prevD: '2026-11-30', prev: 9000 })
    expect(d.peak.d).toBe('2026-12-27'); expect(d.max).toBe(80000); expect(d.hasPrev).toBe(true)
    expect(M.dailyModel(fixture({ daily: [{ d: '2026-12-01', store: 'Shopify US', ex: 50000, orders: 10 }] }), { metric: 'orders' }).rows[0].total).toBe(10)
  })
  it('daily view: today is marked partial and never the best day', () => {
    const d = M.dailyModel(fixture({ end: '2026-12-28', daily: [{ d: '2026-12-02', store: 'Shopify US', ex: 100, orders: 1 }, { d: '2026-12-28', store: 'Shopify US', ex: 999, orders: 3 }] }), { today })
    expect(d.rows.at(-1).partial).toBe(true); expect(d.peak.d).toBe('2026-12-02'); expect(d.hasPrev).toBe(false)
  })
})
