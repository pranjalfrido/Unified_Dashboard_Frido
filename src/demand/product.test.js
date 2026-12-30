import { describe, it, expect } from 'vitest'
import { defaultControls, planAll, withGlobal } from './plan.js'
import { rollupProducts, productAvailability, healthMatrix, summaryKpis, topCritical, orderCalendar, supplyDemandLists, trendsView, filterRows, healthBucket, growthBoth } from './product.js'
import { inrShort, inrUnit } from './format.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

const C = defaultControls()
const plan = planAll(S, C, TODAY)
const products = rollupProducts(plan, S)
const P = k => products.find(p => p.key === k)

describe('demand-weighted availability', () => {
  const sk = (stock, normal, o = {}) => ({ stock, rates: { normal }, notForSale: false, ...o })
  it('= Normal demand of in-stock variants (cover > 7d) / Normal demand of all variants', () => {
    const r = productAvailability([sk(100, 10), sk(0, 30)])
    expect(r.availability).toBeCloseTo(10 / 40)
  })
  it('effectively out of stock when < 50% while total stock > 0', () => {
    expect(productAvailability([sk(100, 10), sk(0, 30)]).effectivelyOos).toBe(true)
    expect(productAvailability([sk(1000, 30), sk(0, 10)]).effectivelyOos).toBe(false)
  })
  it('cover of 7 days or less does not count as in stock', () => {
    expect(productAvailability([sk(70, 10), sk(500, 10)]).availability).toBeCloseTo(0.5)   // 70/10 = 7 -> out
    expect(productAvailability([sk(71, 10), sk(500, 10)]).availability).toBe(1)
  })
  it('nothing in stock at all is plain out of stock, not "effectively"', () => expect(productAvailability([sk(0, 10)]).effectivelyOos).toBe(false))
  it('ignores not-for-sale variants and zero demand', () => {
    expect(productAvailability([sk(0, 10, { notForSale: true }), sk(5, 0)]).availability).toBeNull()
  })
  it('fixture: Knee Cap Support is 73% available only when high-demand Black M is thin', () => {
    const p = P('Orthotics::Active Knee Cap Support')
    expect(p.availability).toBeGreaterThan(0.5); expect(p.effectivelyOos).toBe(false)
    const slides = P('Footwear::Cloud Slides')
    expect(slides.availability).toBeLessThan(1)
  })
})

describe('product roll-up', () => {
  it('groups variants and takes the worst status', () => {
    const k = P('Orthotics::Active Knee Cap Support')
    expect(k.rows).toHaveLength(4); expect(k.variants).toHaveLength(4); expect(k.status).toBe('Critical')
    expect(P('Ergo Furniture::Vajra Gaming Chair').variants).toHaveLength(0)
  })
  it('not-for-sale products are excluded from buckets and totals', () => {
    const n = P('Spare Parts::Chair Castor Wheel')
    expect(n.status).toBe('Not for sale'); expect(n.bucket).toBeNull(); expect(n.orderCost).toBe(0)
  })
  it('effectively-OOS products are flagged and bucketed critical', () => {
    const fake = { rows: [{ lifecycle: 'Stable', notForSale: false }], status: 'OK', effectivelyOos: true, lifecycle: 'Stable' }
    expect(healthBucket(fake)).toBe('critical')
  })
  it('health matrix: every sellable product in exactly one bucket', () => {
    const m = healthMatrix(products)
    expect(m.reduce((a, b) => a + b.count, 0)).toBe(products.filter(p => p.status !== 'Not for sale').length)
    expect(m.find(b => b.bucket === 'fallenStar').count).toBeGreaterThanOrEqual(1)
    expect(m.find(b => b.bucket === 'overstock').count).toBeGreaterThanOrEqual(1)
  })
})

describe('summary KPIs', () => {
  const k = summaryKpis(plan, products, S, TODAY)
  it('critical, sales at risk, lost to stock-outs, to order now', () => {
    expect(k.criticalCount).toBeGreaterThan(0)
    expect(k.salesAtRisk30).toBeGreaterThan(0)
    expect(k.lostUnits90).toBe(S.skus.reduce((a, s) => a + s.lostUnits90, 0))
    expect(k.toOrderNow.skus).toBeGreaterThan(0); expect(k.toOrderNow.cost).toBeGreaterThan(0)
    const rows = plan.rows.filter(r => (r.status === 'Critical' || r.status === 'Overdue' || r.status === 'Order now') && r.orderQty > 0)
    expect(k.toOrderNow.units).toBe(rows.reduce((a, r) => a + r.orderQty, 0))
  })
  it('overstock excludes not-for-sale', () => {
    const nfs = plan.bySku['SPARE-CASTOR-WHEEL']
    expect(nfs.status).toBe('Not for sale')
    expect(k.overstock.count).toBe(plan.rows.filter(r => r.status === 'Overstock' && !r.notForSale).length)
  })
  it('forecast next 90 days and growth vs LY', () => {
    const f = S.skus.filter(s => !s.notForSale).reduce((a, s) => a + s.rates.forecast * 90, 0)
    expect(k.forecast90.units).toBeCloseTo(f); expect(k.forecast90.growthVsLY).toBe(S.growth.lastQuarterVsLY)
  })
  it('why below normal split supply / demand / both', () => {
    expect(k.whyBelowNormal.supply).toBeGreaterThan(0); expect(k.whyBelowNormal.demand).toBeGreaterThan(0)
  })
  it('changing the rate method changes the order KPIs', () => {
    const p2 = planAll(S, withGlobal(C, { method: 'now' }), TODAY)
    const k2 = summaryKpis(p2, rollupProducts(p2, S), S, TODAY)
    expect(k2.toOrderNow.cost).not.toBe(k.toOrderNow.cost)
  })
  it('top critical sorted by gap loss (₹ lost in gap)', () => {
    const t = topCritical(products, 5)
    expect(t.length).toBeGreaterThan(0)
    for (let i = 1; i < t.length; i++) expect(t[i - 1].gapLoss).toBeGreaterThanOrEqual(t[i].gapLoss)
  })
})

describe('order-by calendar', () => {
  const cal = orderCalendar(plan.rows, TODAY, 9)
  it('9 weeks starting on a Monday, with an overdue bucket', () => {
    expect(cal.weeks).toHaveLength(9)
    expect(new Date(cal.weeks[0].weekStart + 'T00:00:00Z').getUTCDay()).toBe(1)
    expect(cal.overdue.count).toBeGreaterThan(0)
  })
  it('every dated order lands in exactly one slot, grouped by source', () => {
    const all = [cal.overdue, ...cal.weeks]
    const placed = all.reduce((a, w) => a + w.count, 0)
    const expected = plan.rows.filter(r => !r.notForSale && r.orderQty > 0 && r.orderBy && r.orderBy <= cal.weeks[8].weekEnd).length
    expect(placed).toBe(expected)
    for (const w of cal.weeks) for (const src of Object.keys(w.bySource)) for (const it of w.bySource[src]) { expect(it.orderBy >= w.weekStart && it.orderBy <= w.weekEnd).toBe(true); expect(it.source).toBe(src) }
  })
})

describe('lists and trends', () => {
  it('supply vs demand lists', () => {
    const l = supplyDemandLists(plan.rows, S)
    expect(l.supply.map(r => r.sku)).toContain('VAJRA-GC-BLK'); expect(l.demand.map(r => r.sku)).toContain('WCH-ELEC-FOLD')
    expect(l.demand[0]).toHaveProperty('best')
  })
  it('trends: heatmap per category, fastest growing/falling', () => {
    const t = trendsView(S, plan)
    expect(t.heatmap.length).toBe(Object.keys(S.seasonality).length); expect(t.heatmap[0].months).toHaveLength(12)
    expect(t.fastestGrowing[0].yoy30).toBeGreaterThanOrEqual(t.fastestGrowing.at(-1).yoy30)
    expect(t.fastestFalling[0].yoy30).toBeLessThanOrEqual(t.fastestFalling.at(-1).yoy30)
  })
  it('filterRows', () => {
    expect(filterRows(plan.rows, { source: 'Import' }).every(r => r.source === 'Import')).toBe(true)
    expect(filterRows(plan.rows, { search: 'vajra' })).toHaveLength(1)
  })
})

describe('number format', () => {
  it('totals in Cr / L / K, per unit whole rupees', () => {
    expect(inrShort(23100000)).toBe('₹2.31 Cr'); expect(inrShort(1960000)).toBe('₹19.6 L'); expect(inrShort(8400)).toBe('₹8.4 K'); expect(inrShort(950)).toBe('₹950')
    expect(inrShort(null)).toBe('–'); expect(inrUnit(1299.4)).toBe('₹1,299')
  })
})

describe('review fixes 30 Dec', () => {
  const k = summaryKpis(plan, products, S, TODAY)
  it('gap KPIs and ranking by gap loss', () => {
    expect(k.overdueCount).toBeGreaterThan(0); expect(k.gapLossTotal).toBeGreaterThan(0)
    const t = topCritical(products, 5)
    for (const x of t) { expect(x.gapLoss).toBeGreaterThan(0); expect(x).toHaveProperty('gapDays') }
  })
  it('overdue chip rows in fixture', () => { expect(plan.bySku['RF-GAP-C'].status).toBe('Overdue'); expect(plan.bySku['RF-GAP-C'].gapDays).toBe(20) })
  it('suspect PO is excluded and flagged on the row and product', () => {
    const r = plan.bySku['RF-PO-SUSPECT']
    expect(r.available).toBe(150); expect(r.flags).toContain('po-suspect')
    expect(P('Orthotics::Ankle Brace').flags).toContain('po-suspect')
  })
  it('no-cost SKU: order cost null, counted', () => {
    expect(plan.bySku['RF-NO-COST'].orderCost).toBeNull(); expect(k.noCostCount).toBe(1)
  })
  it('backlog > stock: cover 0, backlog days', () => {
    const r = plan.bySku['RF-BACKLOG']; expect(r.coverDays).toBeCloseTo(2.5); expect(r.backlogDays).toBe(20)
  })
  it('growth shows both like-for-like and total', () => {
    expect(k.forecast90.growthLikeForLike).toBe(0.11); expect(k.forecast90.growthTotal).toBe(0.17); expect(k.forecast90.growthVsLY).toBe(0.11)
    const g = growthBoth(S)
    expect(g.likeForLike).toEqual({ last30: 0.14, lastQuarter: 0.11, skus: 30 }); expect(g.total.last30).toBe(0.21)
    expect(growthBoth(S, 'Orthotics').likeForLike.last30).toBe(0.09)
    expect(trendsView(S, plan).growthBoth.total.lastQuarter).toBe(0.17)
  })
  it('growth falls back to old keys', () => {
    const g = growthBoth({ growth: { last30VsLY: 0.1, lastQuarterVsLY: 0.2 } })
    expect(g.likeForLike.lastQuarter).toBe(0.2); expect(g.total.lastQuarter).toBeNull(); expect(g.note).toMatch(/Old payload/)
    expect(growthBoth({}).likeForLike.last30).toBeNull()
  })
})
