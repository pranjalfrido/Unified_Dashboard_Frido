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
    const live = M.liveTags(fixture(), months, ['Shopify UAE', 'Shopify US'])
    expect(live['2026-11']).toEqual(['Shopify US'])
    expect(live['2026-12']).toBeUndefined()
  })

  it('stores month by month: so far, pace, vs last month and last year, best month, live and quiet', () => {
    const f = fixture({ monthly: [...monthly, { mon: '2025-09', store: 'Shopify UK', ex: 300000, orders: 40 }, { mon: '2026-01', store: 'Shopify UK', ex: 5000, orders: 1 }] })
    const sm = M.storeMonths(f)
    expect(sm.months).toHaveLength(12); expect(sm.months[0]).toBe('2026-01'); expect(sm.partial).toBe(true)
    expect(sm.rows.map(r => r.store)).toEqual(['Shopify US', 'Shopify UAE'])
    const us = sm.rows[0]
    expect(us.soFar).toBe(1350000); expect(us.pace).toBeCloseTo(1350000 * 31 / 27)
    expect(us.vsLast).toBeCloseTo((1350000 * 31 / 27 / 250000 - 1) * 100); expect(us.newVsLy).toBe(true); expect(us.vsLy).toBe(null)
    expect(us.isBest).toBe(true); expect(us.liveLabel).toBe('Nov 26')
    const uae = sm.rows[1]
    expect(uae.vsLy).toBeCloseTo((20000 * 31 / 27 / 2000000 - 1) * 100); expect(uae.best).toMatchObject({ mon: '2026-01', v: 2000000 })
    expect(sm.closed).toEqual([{ store: 'Shopify UK', lastSale: 'Jan 26' }])
    expect(M.closedNote(sm.closed)).toBe('Not shown, no sales since: Shopify UK (Jan 26) · the total still counts their earlier months')
    expect(sm.total.soFar).toBe(1370000); expect(sm.total.store).toBe('Total')
    expect(M.storeMonths(fixture({ end: '2026-12-31' })).partial).toBe(false)
    expect(M.storeMonths(f, { metric: 'orders' }).rows[0].soFar).toBe(286)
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

  it('hero trend: one row per day, previous period matched by position; weekly and monthly add up', () => {
    const f = fixture({
      daily: [{ d: '2026-12-01', store: 'Shopify US', ex: 50000, orders: 10, units: 12 }, { d: '2026-12-01', store: 'Shopify UAE', ex: 5000, orders: 1, units: 1 }, { d: '2026-12-27', store: 'Shopify US', ex: 80000, orders: 16, units: 18 }],
      prevDaily: [{ d: '2026-11-04', store: 'Shopify US', ex: 20000, orders: 4, units: 4 }, { d: '2026-11-30', store: 'Shopify US', ex: 9000, orders: 2, units: 2 }],
    })
    const d = M.heroTrend(f)
    expect(d).toHaveLength(27)
    expect(d[0]).toMatchObject({ date: '2026-12-01', revenue: 55000, orders: 11, units: 13, prevRevenue: 20000, prevOrders: 4 })
    expect(d[1]).toMatchObject({ revenue: 0, prevRevenue: 0 })
    expect(d[26]).toMatchObject({ revenue: 80000, prevRevenue: 9000 })
    const w = M.heroTrend(f, { groupBy: 'weekly' })
    expect(w).toHaveLength(4); expect(w[0]).toMatchObject({ date: '2026-12-01', revenue: 55000, prevRevenue: 20000 }); expect(w[3]).toMatchObject({ date: '2026-12-22', revenue: 80000, prevRevenue: 9000 })
    expect(M.heroTrend(f, { groupBy: 'monthly' })).toMatchObject([{ date: '2026-12-01', revenue: 135000, prevRevenue: 29000 }])
    expect(M.heroTrend(fixture({ daily: f.daily }))[0].prevRevenue).toBe(null) // no previous-period rows: no dashed line
  })
  it('hero pace: month-to-date only, last month at the same point from lastMonthDaily', () => {
    const f = fixture({
      end: '2026-12-28', totals: { cur: tot(280000, 28), prev: tot(0, 0) },
      daily: Array.from({ length: 28 }, (_, i) => ({ d: `2026-12-${String(i + 1).padStart(2, '0')}`, store: 'Shopify US', ex: 10000, orders: 1, units: 1 })),
      lastMonthDaily: [{ d: '2026-11-01', store: 'Shopify US', ex: 70000, orders: 7, units: 7 }, { d: '2026-11-30', store: 'Shopify US', ex: 30000, orders: 3, units: 3 }],
    })
    const p = M.heroPace(f, '2026-12-29')
    expect(p.projected).toBeCloseTo(310000); expect(p.lastTotal).toBe(100000); expect(p.atPoint).toBe(70000)
    expect(p.vsAtPoint).toBeCloseTo(300); expect(p.vsLast).toBeCloseTo(210)
    expect(M.heroPace(f, '2027-01-05')).toBe(null) // not the current month
  })
})

describe('by state and city', () => {
  const pl = (country, region, city, ex, orders, prevEx = 0, prevOrders = 0) => ({ country, region, city, ex, orders, prevEx, prevOrders })
  const places = [
    pl('US', 'texas', 'fort worth', 300, 3, 100, 1), pl('US', 'texas', 'austin', 100, 1), pl('US', 'florida', 'miami', 350, 4, 400, 4),
    pl('US', null, null, 50, 1), pl('UAE', 'dubai', 'dubai', 900, 9, 0, 0), pl('UAE', 'outside', 'muscat', 10, 1), pl('UK', null, 'london', 0, 0, 20, 1),
  ]
  const f = fixture({ places })
  it('ranks states across countries, with share, change and new / gone', () => {
    const m = M.placesModel(f)
    expect(m.countries).toEqual(['UAE', 'US', 'UK'])
    expect(m.states.map(s => s.name)).toEqual(['Dubai', 'Texas', 'Florida', 'Not given', 'Outside UAE']) // UK sold nothing: dropped
    const tx = m.states.find(s => s.key === 'US|texas')
    expect(tx.ex).toBe(400); expect(tx.orders).toBe(4); expect(tx.delta).toBeCloseTo(300); expect(tx.share).toBeCloseTo(400 / 1710 * 100)
    expect(m.states[0].isNew).toBe(true)
    expect(m.states.find(s => s.key === 'UK|null')).toBe(undefined)
    expect(m.cities.some(c => c.city === 'london')).toBe(false)
    expect(m.notes.join(' ')).toMatch(/Amazon UK gives counties/)
    expect(m.notes.join(' ')).toMatch(/1 Amazon UAE order shipped outside the UAE/)
  })
  it('a country filter and a picked state narrow the cities', () => {
    const us = M.placesModel(f, { country: 'US' })
    expect(us.states.map(s => s.key)).toEqual(['US|texas', 'US|florida', 'US|null'])
    expect(us.insight).toMatch(/^Texas is 50\.0% of sales in United States/)
    const tx = M.placesModel(f, { country: 'US', region: 'US|texas' })
    expect(tx.pick).toBe('US|texas')
    expect(tx.cities.map(c => [c.name, c.regionName, Math.round(c.share)])).toEqual([['Fort Worth', 'Texas', 75], ['Austin', 'Texas', 25]])
    expect(M.placesModel(f, { country: 'US', region: 'UAE|dubai' }).pick).toBe(null)
  })
  it('no places, no rows', () => {
    const m = M.placesModel(fixture())
    expect(m.states).toEqual([]); expect(m.cities).toEqual([]); expect(m.insight).toBe('')
  })
})

describe('India link (NRI check)', () => {
  const r = (p, store, orders, flagged, extra = {}) => ({ p, store, orders, ex: orders * 1000, flagged, flaggedEx: flagged * 1000, email: flagged, phone: 0, addr: 0, locale: 0, ...extra })
  it('adds the stores up, with the share, the change in points and the signals', () => {
    const n = M.nriModel(fixture({ nri: [r('cur', 'Shopify UAE', 100, 4, { phone: 1 }), r('cur', 'Shopify US', 300, 2), r('prev', 'Shopify UAE', 200, 2)] }))
    expect(n.has).toBe(true); expect(n.orders).toBe(400); expect(n.flagged).toBe(6)
    expect(n.share).toBeCloseTo(1.5); expect(n.prevShare).toBeCloseTo(1); expect(n.ptsChange).toBeCloseTo(0.5)
    expect(n.stores.map(s => [s.store, s.share])).toEqual([['Shopify US', 2 / 300 * 100], ['Shopify UAE', 4]])
    expect(n.signals.map(s => [s.key, s.n])).toEqual([['email', 6], ['phone', 1]])
  })
  it('nothing to check without Shopify orders', () => {
    expect(M.nriModel(fixture()).has).toBe(false)
  })
})
