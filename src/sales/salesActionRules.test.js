import { describe, it, expect } from 'vitest'
import { buildSalesActions, buildReturnAnalysisActions, saleGuard, reasonAction, paceAction, skuChanges, daysIn } from './salesActionRules.js'
import { rankActions } from '../actions/actionModel.js'

const range = { start: '2026-12-01', end: '2026-12-11' }
const normalPrev = { start: '2026-11-11', end: '2026-11-21' } // overlaps only 2 days of the Black Friday window
const salePrev = { start: '2026-11-20', end: '2026-11-30' }
const inv = { skus: [
  { sku: 'S-LOW', stockStatus: 'Critical', rtdInvt: 10, avgSale: 20 }, { sku: 'S-OK', stockStatus: 'Sufficient', rtdInvt: 500, avgSale: 20 }, { sku: 'S-OK2', stockStatus: 'Excess', rtdInvt: 900, avgSale: 5 },
] }
const rows = (o) => Object.entries(o).map(([sku, rev]) => ({ sku, rev, units: 1, subCategory: 'Sub ' + sku, category: 'Cat' }))
const flat = { cur: { rev: 9.9e6, orders: 9900 }, prev: { rev: 10e6, orders: 10000 } }
const ch = (o = {}) => ({ id: 'amazon', name: 'Amazon', cur: { rev: 8e6, orders: 8000 }, prev: { rev: 10e6, orders: 8000 }, comparable: true, skuRows: [], prevSkuRev: null, ret: null, subCatMap: {}, reasons: [], ...o })
const build = (channels, extra = {}) => buildSalesActions({ channels, range, prevRange: normalPrev, inv, today: '2026-12-12', scope: channels.length === 1 ? channels[0].id : 'all', ...extra })

describe('channel gross down', () => {
  it('fires at -20% and says orders vs order value', () => {
    const a = build([ch({ cur: { rev: 8e6, orders: 6400 } })])[0]
    expect(a.id).toBe('sales-amazon-drop')
    expect(a.severity).toBe('bad')
    expect(a.problem).toMatch(/-20\.0%/)
    expect(a.why).toMatch(/Orders down 20%/)
    expect(a.impactInr).toBeGreaterThan(0)
  })
  it('order value driven: action is discounts and combos, owner Category', () => {
    const a = build([ch({ cur: { rev: 8e6, orders: 8000 }, prev: { rev: 10e6, orders: 6400 } })])[0]
    expect(a.why).toMatch(/Order value down/)
    expect(a.action).toMatch(/discounts and combos/)
    expect(a.owner).toBe('Category')
  })
  it('names stock-out SKUs when most of the biggest drops are Low / Critical (owner Supply, export button)', () => {
    const a = build([ch({ skuRows: rows({ 'S-LOW': 1e5, 'S-OK': 9e6 }), prevSkuRev: { 'S-LOW': 1.5e6, 'S-OK': 9.1e6 } })])[0]
    expect(a.action).toMatch(/Reorder or transfer stock first: Sub S-LOW · S-LOW/)
    expect(a.owner).toBe('Supply')
    expect(a.button.kind).toBe('export')
    expect(a.button.rows().find(r => r.SKU === 'S-LOW')['Stock status']).toBe('Critical')
  })
  it('a single SKU that is most of the drop gets a listing / Buy Box action', () => {
    const a = build([ch({ cur: { rev: 8e6, orders: 6400 }, prev: { rev: 10e6, orders: 8000 }, skuRows: rows({ 'S-OK': 5e6, 'S-OK2': 3e6 }), prevSkuRev: { 'S-OK': 6.6e6, 'S-OK2': 3.4e6 } })])[0]
    expect(a.action).toMatch(/listing, price and Buy Box for Sub S-OK · S-OK/)
  })
  it('does not fire at -3%, below the previous-period floor, or for estimated days', () => {
    expect(build([ch({ cur: { rev: 9.7e6, orders: 8000 } })]).filter(a => a.id.endsWith('-drop'))).toHaveLength(0)
    expect(build([ch({ cur: { rev: 1e5, orders: 10 }, prev: { rev: 4e5, orders: 40 } })])).toHaveLength(0)
    expect(build([ch({ estDays: 2 })])).toHaveLength(0)
  })
  it('does not fire when the drop is under the ₹ change floor', () => {
    expect(build([ch({ cur: { rev: 5.2e5, orders: 10 }, prev: { rev: 6e5, orders: 10 } })])).toHaveLength(0) // -13% but only ₹80 K
  })
  it('sale guard: a previous period inside Black Friday suppresses the demand drop, but a stock-driven one still fires with the seasonal note', () => {
    const demand = buildSalesActions({ channels: [ch({ cur: { rev: 8e6, orders: 6400 } })], range, prevRange: salePrev, inv, scope: 'amazon' })
    expect(demand.find(a => a.id.endsWith('-drop'))).toBeUndefined()
    const stock = buildSalesActions({ channels: [ch({ skuRows: rows({ 'S-LOW': 1e5, 'S-OK': 9e6 }), prevSkuRev: { 'S-LOW': 1.5e6, 'S-OK': 9.1e6 } })], range, prevRange: salePrev, inv, scope: 'amazon' })
    expect(stock[0].why).toMatch(/Black Friday sale/)
    const d = stock.find(a => a.id.endsWith('-drop'))
    expect(d.problem).toMatch(/Previous period had the Black Friday sale; compare with a normal week/)
    expect(d.severity).toBe('warn')   // a warning, not a loss
    expect(d.impactInr).toBeNull()    // no ₹ lost on a sale comparison
    const normal = buildSalesActions({ channels: [ch({ skuRows: rows({ 'S-LOW': 1e5, 'S-OK': 9e6 }), prevSkuRev: { 'S-LOW': 1.5e6, 'S-OK': 9.1e6 } })], range, prevRange: normalPrev, inv, scope: 'amazon' }).find(a => a.id.endsWith('-drop'))
    expect(normal.impactInr).toBeGreaterThan(0) // outside a sale window it is still a ₹ lost card
  })
  it('on the all-channels view keeps the biggest drops only', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ch({ id, name: id, cur: { rev: 5e6, orders: 5000 }, prev: { rev: 5e6 + (i + 1) * 1e6, orders: 5000 } }))
    expect(buildSalesActions({ channels: many, range, prevRange: normalPrev, inv, scope: 'all' }).filter(a => a.id.endsWith('-drop'))).toHaveLength(3)
  })
})

describe('SKU down 25%+', () => {
  const sc = o => ch({ cur: { rev: 9.9e6, orders: 9900 }, prev: { rev: 10e6, orders: 10000 }, ...o })
  it('with stock available: listing / price / Buy Box (Category) + export', () => {
    const l = build([sc({ skuRows: rows({ 'S-OK': 1e5 }), prevSkuRev: { 'S-OK': 1.2e6 } })]).find(a => a.id === 'sales-amazon-sku-listing')
    expect(l.owner).toBe('Category'); expect(l.action).toMatch(/Buy Box for Sub S-OK · S-OK/); expect(l.button.kind).toBe('export')
  })
  it('Low / Critical stock: reorder (Supply), not a listing check', () => {
    const l = build([sc({ skuRows: rows({ 'S-LOW': 1e5 }), prevSkuRev: { 'S-LOW': 1.2e6 } })])
    expect(l.find(a => a.id === 'sales-amazon-sku-stock').owner).toBe('Supply')
    expect(l.find(a => a.id === 'sales-amazon-sku-listing')).toBeUndefined()
  })
  it('below the % bar, below the ₹ floor, or with no inventory row: nothing', () => {
    expect(build([sc({ skuRows: rows({ 'S-OK': 9e5 }), prevSkuRev: { 'S-OK': 1.1e6 } })])).toHaveLength(0)       // -18%
    expect(build([sc({ skuRows: rows({ 'S-OK': 1e4 }), prevSkuRev: { 'S-OK': 5e4 } })])).toHaveLength(0)         // -80% but under ₹2 L previous
    expect(build([sc({ skuRows: rows({ 'NOPE': 1e5 }), prevSkuRev: { 'NOPE': 1.2e6 } })])).toHaveLength(0)       // not in the inventory file: stock unknown
    expect(build([sc({ skuRows: rows({ 'S-OK': 1e5 }), prevSkuRev: null })])).toHaveLength(0)                     // previous SKU rows not loaded
  })
  it('sale guard keeps the listing card quiet', () => {
    const l = buildSalesActions({ channels: [sc({ skuRows: rows({ 'S-OK': 1e5 }), prevSkuRev: { 'S-OK': 1.2e6 } })], range, prevRange: salePrev, inv, scope: 'amazon' })
    expect(l.find(a => a.id.endsWith('sku-listing'))).toBeUndefined()
  })
  it('skuChanges needs the previous rows', () => {
    expect(skuChanges(rows({ a: 1 }), null)).toBeNull()
  })
})

describe('return % above the bar', () => {
  const sub = { 'Cat::Prod A': { rev: 5e6, returnRev: 1.5e6 }, 'Cat::Prod B': { rev: 3e6, cancelRev: 6e5 }, 'Cat::Prod C': { rev: 2e6, rtoRev: 3e5 }, 'Cat::Prod D': { rev: 1e6, rtoRev: 1e4 } }
  it('names the top 3 products and maps the top reason to the action', () => {
    const a = build([ch({ cur: { rev: 10e6, orders: 100 }, prev: { rev: 10e6, orders: 100 }, ret: { value: 24, limit: 20 }, subCatMap: sub, reasons: [{ reason: 'Not as expected', orders: 90 }, { reason: 'Comfort Issue', orders: 20 }] })]).find(x => x.id === 'sales-amazon-return')
    expect(a.problem).toBe('Amazon return 24.0% vs the 20% limit')
    expect(a.why).toMatch(/Prod A, Prod B and Prod C/)
    expect(a.action).toMatch(/fix the listing images and text/)
    expect(a.impactInr).toBeGreaterThan(0)
  })
  it('size reason -> size chart; damage -> packaging; wrong item -> pick and pack', () => {
    expect(reasonAction('Ordered Incorrect Size/ Product/ Colour').what).toMatch(/size chart/)
    expect(reasonAction('Damage/ Quality Issue').what).toMatch(/packaging/)
    expect(reasonAction('Received Incorrect Size/ Product/ Colour')).toMatchObject({ owner: 'Ops', what: expect.stringMatching(/pick and pack/) })
  })
  it('does not fire at or under the limit, or with no value', () => {
    expect(build([ch({ ...flat, ret: { value: 20, limit: 20 }, subCatMap: sub })]).filter(a => a.id.endsWith('return'))).toHaveLength(0)
    expect(build([ch({ ...flat, ret: { value: null, limit: 20 } })])).toHaveLength(0)
  })
})

describe('zero orders on the latest day (data check)', () => {
  const daily = [{ date: '2026-12-09', orders: 40, rev: 1e5 }, { date: '2026-12-10', orders: 38, rev: 1e5 }, { date: '2026-12-11', orders: 0, rev: 0 }]
  it('is a grey data check owned by Data, never a business action', () => {
    const a = build([ch({ ...flat, daily })]).find(x => x.id === 'sales-amazon-zero')
    expect(a.severity).toBe('data'); expect(a.owner).toBe('Data'); expect(a.impactInr).toBeNull()
  })
  it('stays quiet for a thin channel, an excluded channel, or when the day has revenue', () => {
    expect(build([ch({ ...flat, daily: daily.map(d => ({ ...d, orders: d.orders ? 2 : 0 })) })])).toHaveLength(0)
    expect(build([ch({ ...flat, name: 'CRED', id: 'cred', daily })])).toHaveLength(0)
    expect(build([ch({ ...flat, daily: daily.map(d => ({ ...d, rev: 100 })) })])).toHaveLength(0)
  })
  it('uses yesterday while the range runs into today', () => {
    const a = buildSalesActions({ channels: [ch({ daily: [...daily, { date: '2026-12-12', orders: 0, rev: 0 }] })], range: { start: '2026-12-01', end: '2026-12-12' }, prevRange: normalPrev, inv, today: '2026-12-12', scope: 'amazon' })
    expect(a.find(x => x.id === 'sales-amazon-zero').problem).toMatch(/2026-12-11/)
  })
})

describe('pace and sale guard helpers', () => {
  it('pace is silent without a target and fires when behind', () => {
    expect(paceAction()).toBeNull()
    expect(paceAction({ target: null, mtd: 1, daysElapsed: 10, daysInMonth: 30 })).toBeNull()
    expect(paceAction({ target: 100e7, mtd: 20e7, daysElapsed: 10, daysInMonth: 30, topChannels: ['D2C', 'Amazon'] }).action).toMatch(/D2C and Amazon/)
    expect(paceAction({ target: 100e7, mtd: 40e7, daysElapsed: 10, daysInMonth: 30 })).toBeNull()
  })
  it('saleGuard names the window the previous period sat in', () => {
    expect(saleGuard(range, salePrev)).toBe('Black Friday sale')
    expect(saleGuard(range, normalPrev)).toBeNull()
    expect(saleGuard(salePrev, salePrev)).toBeNull() // both inside the sale: like for like
    expect(daysIn('2026-12-01', '2026-12-11')).toBe(11)
  })
})

describe('Return analysis actions', () => {
  const data = {
    kpis: { totalRevenue: 1e8, cancelPct: 6, returnPct: 17, rtoPct: 5, cirPct: 5, exchangePct: 5 },
    categoryTable: [{ category: 'C', subCategory: 'P1', revenue: 4e7, cancelPct: 7, cancelRev: 2.8e6 }, { category: 'C', subCategory: 'P2', revenue: 2e7, cancelPct: 6, cancelRev: 1.2e6 }, { category: 'C', subCategory: 'P3', revenue: 1e7, cancelPct: 1, cancelRev: 1e5 }],
    paymentTypeTable: [{ paymentType: 'COD', revenue: 3e7, cancelPct: 9, rtoPct: 14, cirPct: 3, totalReturnPct: 26 }, { paymentType: 'Prepaid', revenue: 7e7, cancelPct: 4, rtoPct: 2, cirPct: 4, totalReturnPct: 11 }],
    cancelByBucket: [{ bucket: '0-1', cancelCount: 90 }, { bucket: '2-4', cancelCount: 10 }],
    cancelTimingAvailable: true,
    topProducts: [{ category: 'C', subCategory: 'P1', grossRev: 4e7, returnRevLost: 8e6, returnPct: 20 }, { category: 'C', subCategory: 'P2', grossRev: 2e7, returnRevLost: 3e6, returnPct: 12 }],
    reasonsBySubCategory: [{ kind: 'cir', subCategory: 'P1', reason: 'Comfort Issue', subReason: 'Improper fit', count: 50, revenueImpact: 1 }, { kind: 'cir', subCategory: 'P1', reason: 'Received Incorrect Size/ Product/ Colour', subReason: 'Wrong item', count: 10, revenueImpact: 1 }],
    returnReasons: [{ reason: 'Received Incorrect Size/ Product/ Colour', subReason: 'Wrong item', count: 100, revenueImpact: 5e5 }, { reason: 'Comfort Issue', subReason: 'x', count: 900, revenueImpact: 9e6 }],
    exchangeSkuDetail: [{ sku: 'FR-A-M1', subCategory: 'P1', exchPct: 20, exchRev: 5e5, top1Sku: 'FR-A-L1', top1Pct: 90 }, { sku: 'FR-B-M1', subCategory: 'P2', exchPct: 20, exchRev: 5e5, top1Sku: 'FR-Z-L1', top1Pct: 90 }],
  }
  const get = (d, id) => buildReturnAnalysisActions({ data: d, range }).find(a => a.id === id)
  it('cancel over the 4% limit: COD vs prepaid, the within-a-day share, the products, Ops', () => {
    const a = get(data, 'sales-ra-cancel')
    expect(a.problem).toMatch(/Cancel 6\.0% vs the 4% limit/); expect(a.why).toMatch(/COD cancels 9\.0% against 4\.0%/); expect(a.why).toMatch(/90%/); expect(a.action).toMatch(/P1, P2 and P3/); expect(a.owner).toBe('Ops')
    expect(get({ ...data, kpis: { ...data.kpis, cancelPct: 3.9 } }, 'sales-ra-cancel')).toBeUndefined()
  })
  it('products over the bar carry their top reason as the action', () => {
    const a = get(data, 'sales-ra-products')
    expect(a.action).toMatch(/P1: update the size chart/)
    expect(get({ ...data, topProducts: [{ ...data.topProducts[0], returnPct: 14 }] }, 'sales-ra-products')).toBeUndefined()   // under the bar
    expect(get({ ...data, topProducts: [{ ...data.topProducts[0], returnRevLost: 1e5 }] }, 'sales-ra-products')).toBeUndefined() // under materiality
  })
  it('wrong item sent: Ops, with a materiality floor', () => {
    const a = get(data, 'sales-ra-wrong-item'); expect(a.owner).toBe('Ops'); expect(a.action).toMatch(/Audit pick and pack/)
    expect(get({ ...data, returnReasons: [{ reason: 'Received Incorrect Size/ Product/ Colour', subReason: 'w', count: 3, revenueImpact: 2e4 }] }, 'sales-ra-wrong-item')).toBeUndefined()
  })
  it('COD gap needs 10 points and a real COD share', () => {
    expect(get(data, 'sales-ra-cod-gap').owner).toBe('Marketing')
    expect(get({ ...data, paymentTypeTable: [{ ...data.paymentTypeTable[0], totalReturnPct: 15 }, data.paymentTypeTable[1]] }, 'sales-ra-cod-gap')).toBeUndefined()
    expect(get({ ...data, paymentTypeTable: [{ ...data.paymentTypeTable[0], revenue: 2e6 }, data.paymentTypeTable[1]] }, 'sales-ra-cod-gap')).toBeUndefined()
  })
  it('size exchanges only when the swap is the same product in another size', () => {
    const a = get(data, 'sales-ra-size-exchange'); expect(a.problem).toMatch(/1 SKU/); expect(a.action).toMatch(/FR-A-M1/); expect(a.action).not.toMatch(/FR-B-M1/)
  })
  it('cancels with no date: a data check, not a business action', () => {
    const a = get({ ...data, cancelByBucket: [{ bucket: 'Unknown', cancelCount: 50 }, { bucket: '0-1', cancelCount: 50 }] }, 'sales-ra-cancel-date')
    expect(a.severity).toBe('data'); expect(a.owner).toBe('Data')
  })
  it('no kpis, no actions', () => { expect(buildReturnAnalysisActions({ data: {} })).toEqual([]) })
})

describe('ranking and render', () => {
  it('bad before warn before data checks', () => {
    const l = rankActions(build([ch({ cur: { rev: 8e6, orders: 6400 }, ret: { value: 24, limit: 20 }, subCatMap: {}, daily: [{ date: '2026-12-09', orders: 40, rev: 1 }, { date: '2026-12-11', orders: 0, rev: 0 }] })]))
    expect(l.map(a => a.severity)).toEqual([...l.map(a => a.severity)].sort((a, b) => ['bad', 'warn', 'good', 'data'].indexOf(a) - ['bad', 'warn', 'good', 'data'].indexOf(b)))
  })
})

describe('round 3: ₹ basis', () => {
  it('every Sales / Return analysis card with a ₹ is a weekly loss (pace: monthly atRisk) with an explicit kind and per', () => {
    const acts = buildSalesActions({ channels: [ch({ skuRows: rows({ 'S-LOW': 1e5, 'S-OK': 9e6 }), prevSkuRev: { 'S-LOW': 1.5e6, 'S-OK': 9.1e6 } })], range, prevRange: null, inv, scope: 'amazon' })
    const w = acts.filter(a => a.impactInr != null)
    expect(w.length).toBeGreaterThan(0)
    for (const a of w) expect(a).toMatchObject({ impactKind: 'loss', impactPer: 'week' })
    const p = paceAction({ target: 100e6, mtd: 10e6, daysElapsed: 10, daysInMonth: 30, topChannels: ['A'] })
    expect(p).toMatchObject({ impactKind: 'atRisk', impactPer: 'month' })
  })
})
