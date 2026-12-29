import { describe, it, expect } from 'vitest'
import { validateIntlRequest, prevRange, trendStart, shapeIntl, mergeSources, sourceName, intlBaseSQL, INTL_QUERIES, AED_PER_USD, GBP_IN_USD } from '../../../api/_intlSales.js'
import { headline, countrySplit, storeRows, monthlySeries, productRows, summaryLines, localMoney, rangeLabel, monLabel } from './intlModel.js'

// Raw BigQuery rows as the API receives them for 1–30 Nov 2026 (vs 2–31 Oct), shaped like the real answer:
// Shopify US launched in the range, Shopify UAE and Amazon UAE were there before.
const RAW = {
  totals: [
    { p: 'cur', ex: 264283, inv: 265270, orders: 71, units: 77, cxl_orders: 1, cxl_ex: 0, refund_ex: 3650, custs: 67 },
    { p: 'prev', ex: 49597, inv: 52077, orders: 8, units: 8, cxl_orders: 0, cxl_ex: 0, refund_ex: 0, custs: 4 },
  ],
  stores: [
    { p: 'cur', store: 'Shopify US', platform: 'Shopify', country: 'US', ccy: 'USD', inv_local: 2613, ex: 244528, inv: 244528, orders: 67, units: 68, cxl_orders: 0, refund_ex: 3650 },
    { p: 'cur', store: 'Shopify UAE', platform: 'Shopify', country: 'UAE', ccy: 'AED', inv_local: 596, ex: 14464, inv: 15187, orders: 2, units: 7, cxl_orders: 0, refund_ex: 0 },
    { p: 'cur', store: 'Amazon UAE', platform: 'Amazon', country: 'UAE', ccy: 'AED', inv_local: 218, ex: 5290, inv: 5555, orders: 2, units: 2, cxl_orders: 1, refund_ex: 0 },
    { p: 'prev', store: 'Shopify UAE', platform: 'Shopify', country: 'UAE', ccy: 'AED', inv_local: 1700, ex: 40778, inv: 42817, orders: 6, units: 6, cxl_orders: 0, refund_ex: 0 },
    { p: 'prev', store: 'Amazon UAE', platform: 'Amazon', country: 'UAE', ccy: 'AED', inv_local: 370, ex: 8819, inv: 9260, orders: 2, units: 2, cxl_orders: 0, refund_ex: 0 },
  ],
  monthly: [
    { mon: '2025-06', store: 'Shopify UAE', ex: 874000, orders: 200 }, { mon: '2025-06', store: 'Amazon UAE', ex: 953000, orders: 250 },
    { mon: '2026-10', store: 'Shopify UAE', ex: 47000, orders: 6 }, { mon: '2026-11', store: 'Shopify US', ex: 244528, orders: 67 },
    { mon: '2026-11', store: 'Shopify UAE', ex: 14464, orders: 2 },
  ],
  daily: [{ d: { value: '2026-11-26' }, store: 'Shopify US', ex: 30000, orders: 8 }],
  products: [
    { k: 'FR-OPPC-L1', sku: 'FR-OPPC-L1', nm: 'Frido Orthotics Posture Corrector Pro - L', cat: 'Orthotics', stores: 'Shopify US', units: 25, orders: 25, ex: 91242, prev_ex: 0, prev_units: 0 },
    { k: 'FR-ASI-S1', sku: 'FR-ASI-S1', nm: null, cat: 'Insoles', stores: 'Amazon UAE', units: 2, orders: 2, ex: 5290, prev_ex: 8819, prev_units: 2 },
    { k: 'OLD', sku: 'OLD', nm: 'Old cushion', cat: null, stores: 'Shopify UAE', units: 0, orders: 0, ex: 0, prev_ex: 1000, prev_units: 1 },
  ],
  sources: [{ src: 'facebook', orders: 56, ex: 204382, prev_ex: 0 }, { src: 'facebook.com', orders: 10, ex: 36497, prev_ex: 0 }, { src: 'google.com', orders: 2, ex: 14464, prev_ex: 0 }],
  unfulfilled: [{ store: 'Shopify UAE', orders: 2, oldest: { value: '2026-11-01' }, ex: 14464 }],
  rates: [{ mon: '2026-11', usd: 93.5814, days: 21 }],
}
const v = validateIntlRequest({ start: '2026-11-01', end: '2026-11-30' })
const data = shapeIntl(v, RAW)

describe('API request and SQL', () => {
  it('validates dates and works out the period before and the trend start', () => {
    expect(validateIntlRequest({ start: '2026-11-30', end: '2026-11-01' }).error).toBeTruthy()
    expect(validateIntlRequest({ start: 'x', end: '2026-11-01' }).error).toBeTruthy()
    expect(prevRange('2026-11-01', '2026-11-30')).toEqual({ start: '2026-10-02', end: '2026-10-31' })
    expect(trendStart('2026-12-28')).toBe('2025-07-01')
    expect(v).toMatchObject({ ps: '2026-10-02', pe: '2026-10-31', ts: '2025-06-01', lo: '2025-06-01' })
  })
  it('converts with the month average, the AED peg and removes VAT per country', () => {
    const sql = intlBaseSQL()
    expect(sql).toContain(`1 / ${AED_PER_USD}`)
    expect(sql).toContain(`WHEN 'UK' THEN ${GBP_IN_USD}`)
    expect(sql).toContain("WHEN 'UAE' THEN 0.05 WHEN 'UK' THEN 0.2")
    expect(sql).toContain('AVG(IF(rate_date = source_date, usd_inr, NULL))') // published days only
    expect(sql).toContain('CAST(total_excl_tax AS FLOAT64) AS inv') // the Shopify table's VAT-inclusive value
    expect(sql).toContain("financial_status != 'voided'")
    expect(INTL_QUERIES.totals).toContain('NOT cxl')
  })
})

describe('shaping', () => {
  it('stores keep both periods, newest first by revenue', () => {
    expect(data.stores.map(s => s.store)).toEqual(['Shopify US', 'Shopify UAE', 'Amazon UAE'])
    expect(data.stores[1]).toMatchObject({ localCur: 596, localPrev: 1700, ccy: 'AED' })
    expect(data.stores[0].prev.ex).toBe(0)
    expect(data.totals.cur.aov).toBeCloseTo(264283 / 71)
  })
  it('merges facebook.com into facebook and keeps dates plain', () => {
    expect(sourceName('l.facebook.com')).toBe('facebook')
    expect(sourceName('google.com')).toBe('google')
    expect(sourceName('web')).toBe('web')
    expect(mergeSources(RAW.sources)[0]).toMatchObject({ src: 'facebook', orders: 66 })
    expect(data.unfulfilled[0].oldest).toBe('2026-11-01')
    expect(data.daily[0].d).toBe('2026-11-26')
    expect(data.prevDaily).toEqual([])
    const both = shapeIntl(v, { ...RAW, daily: [{ p: 'cur', d: '2026-11-26', store: 'Shopify US', ex: 1, orders: 1 }, { p: 'prev', d: { value: '2026-10-26' }, store: 'Shopify US', ex: 2, orders: 1 }] })
    expect(both.daily.map(x => x.d)).toEqual(['2026-11-26']); expect(both.prevDaily).toEqual([{ d: '2026-10-26', store: 'Shopify US', ex: 2, orders: 1, units: 0 }]); expect(both.lastMonthDaily).toEqual([])
  })
  it('rates give AED and GBP from USD', () => {
    expect(data.rates[0].aed).toBeCloseTo(93.5814 / 3.6725)
    expect(data.rates[0].gbp).toBeCloseTo(93.5814 * 1.3)
  })
})

describe('page model', () => {
  it('headline: totals, VAT, cancellations and refunds', () => {
    const h = headline(data)
    expect(h.vat).toBe(265270 - 264283)
    expect(h.cancelPct).toBeCloseTo(1 / 72 * 100)
    expect(h.refundPct).toBeCloseTo(3650 / 264283 * 100)
    expect(h.delta.ex).toBeCloseTo((264283 - 49597) / 49597 * 100)
  })
  it('country split and store rows', () => {
    expect(countrySplit(data).map(c => [c.country, Math.round(c.share)])).toEqual([['US', 93], ['UAE', 7]])
    const rows = storeRows(data)
    expect(rows[0]).toMatchObject({ store: 'Shopify US', isNew: true, gone: false })
    expect(rows[0].aovLocal).toBeCloseTo(2613 / 67)
    expect(rows[1].delta).toBeCloseTo((14464 - 40778) / 40778 * 100)
  })
  it('monthly series covers every month to the end, stacked by store, range marked', () => {
    const s = monthlySeries(data)
    expect(s.rows).toHaveLength(18)
    expect(s.rows[0].mon).toBe('2025-06')
    expect(s.rows[17]).toMatchObject({ mon: '2026-11', inRange: true, partial: false, total: 244528 + 14464 })
    expect(s.rows[16].inRange).toBe(false)
    expect(s.stores).toEqual(['Shopify US', 'Shopify UAE', 'Amazon UAE'])
    expect(s.peak.mon).toBe('2025-06')
  })
  it('products: sold in the range only, new and change', () => {
    const p = productRows(data)
    expect(p.map(x => x.key)).toEqual(['FR-OPPC-L1', 'FR-ASI-S1'])
    expect(p[0].isNew).toBe(true)
    expect(p[1].name).toBe('FR-ASI-S1') // no Shopify name: falls back to the SKU
    expect(p[1].delta).toBeCloseTo((5290 - 8819) / 8819 * 100)
  })
  it('summary lines name the lead store and what is new or falling', () => {
    const l = summaryLines(data)
    expect(l[0]).toBe('Shopify US is 93% of international sales ($2,613 from 67 orders).')
    expect(l[1]).toBe('New this period: Shopify US; down sharply: Shopify UAE -65%.')
  })
  it('formats local money and labels', () => {
    expect(localMoney(14631, 'USD')).toBe('$14.6 K')
    expect(localMoney(1259, 'AED')).toBe('AED 1,259')
    expect(localMoney(909.5, 'GBP')).toBe('£910')
    expect(rangeLabel('2026-11-03', '2026-11-30')).toBe('3 Nov – 30 Nov')
    expect(monLabel('2026-12')).toBe('Dec 26')
  })
})
