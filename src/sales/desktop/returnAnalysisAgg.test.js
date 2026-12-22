/* global process */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { pctColumn, heatInk, enrich, totalsOf, headlineNumbers, prevRange, settledCutoff, groupTrend, canonReason, ownerOf, reasonLabel, groupReasons, ownerTotals, reasonByCategory, actFirstRows, paymentTakeaways, cancelShares, alignPrev, reasonShareChange, reasonsForProducts, pickBySub } from './returnAnalysisAgg.js'

const row = (o = {}) => ({ revenue: 1000, qty: 10, cancelRev: 50, rtoRev: 100, cirRev: 50, cancelPct: 5, rtoPct: 10, cirPct: 5, exchangePct: 3, totalReturnPct: 20, cancelPctQty: 10, rtoPctQty: 10, cirPctQty: 0, exchangePctQty: 0, totalReturnPctQty: 20, ...o })

describe('row maths', () => {
  it('lost, retained and retained % follow the definition', () => {
    const e = enrich(row())
    expect(e.lost).toBe(200); expect(e.retained).toBe(800); expect(e.retainedPct).toBe(80)
  })
  it('exchange is not in the total', () => {
    const e = enrich(row({ exchangePct: 40 }))
    expect(e.total).toBe(20); expect(e.exch).toBe(40)
  })
  it('totals are weighted and the rows add up', () => {
    const rows = [row(), row({ revenue: 3000, cancelRev: 0, rtoRev: 0, cirRev: 0, cancelPct: 0, rtoPct: 0, cirPct: 0, totalReturnPct: 0 })]
    const t = totalsOf(rows)
    expect(t.revenue).toBe(4000); expect(t.lost).toBe(200); expect(t.retained).toBe(3800)
    expect(t.total).toBeCloseTo(5); expect(t.retainedPct).toBeCloseTo(95)
  })
})

describe('periods and grouping', () => {
  it('previous period has the same length', () => {
    expect(prevRange('2026-12-01', '2026-12-11')).toEqual({ start: '2026-11-20', end: '2026-11-30' })
  })
  it('settled cutoff', () => { expect(settledCutoff('2026-12-12', 14)).toBe('2026-11-28') })
  it('weekly and monthly are revenue weighted', () => {
    const d = [{ date: '2026-12-01', revenue: 100, cancelRev: 10, rtoRev: 0, cirRev: 0 }, { date: '2026-12-02', revenue: 300, cancelRev: 0, rtoRev: 0, cirRev: 0 }]
    const m = groupTrend(d, 'monthly', '2026-12-01')
    expect(m).toHaveLength(1); expect(m[0].cancel).toBeCloseTo(2.5); expect(m[0].settled).toBe(false)
    expect(groupTrend(d, 'weekly', null)[0].date).toBe('2026-11-30')
    expect(groupTrend(d, 'daily', '2026-12-01').map(x => x.settled)).toEqual([true, false])
  })
})

describe('reasons', () => {
  it('merges spellings and fixes spacing', () => {
    expect(canonReason('Damage/ Quality Issues')).toBe('Damage/ Quality Issue')
    expect(reasonLabel('Ordered Incorrect Size/ Product/ Colour')).toBe('Ordered Incorrect Size / Product / Colour')
    expect(ownerOf('Damage/ Quality Issues')).toBe('Product')
    expect(ownerOf('Received Incorrect Size/Product/Colour')).toBe('Warehouse')
    expect(ownerOf('Something new')).toBeNull()
  })
  it('groups and splits by owner', () => {
    const g = groupReasons([{ reason: 'Damage/ Quality Issue', count: 2, revenueImpact: 10 }, { reason: 'Damage/ Quality Issues', count: 3, revenueImpact: 5 }, { reason: 'Missing Item/ Part', count: 5, revenueImpact: 1 }])
    expect(g).toHaveLength(2)
    const o = ownerTotals(g)
    expect(o.total).toBe(10); expect(o.owners.find(x => x.owner === 'Product').count).toBe(5); expect(o.owners.find(x => x.owner === 'Warehouse').share).toBe(50)
  })
  it('reason by category shares add to 100 per category', () => {
    const grid = reasonByCategory([{ kind: 'cir', subCategory: 'a', reason: 'Comfort Issue', count: 3 }, { kind: 'cir', subCategory: 'a', reason: 'Missing Item/ Part', count: 1 }], 'all', { a: 'X' })
    expect(grid.share('X', 'Comfort Issue') + grid.share('X', 'Missing Item/ Part')).toBeCloseTo(100)
  })
})

describe('reason mix display rounding', () => {
  it('pctColumn adds to exactly 100 (largest remainder)', () => {
    expect(pctColumn([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100)
    expect(pctColumn([1, 1, 1])).toEqual([34, 33, 33])
    expect(pctColumn([50, 25, 25])).toEqual([50, 25, 25])
    expect(pctColumn([0, 0])).toEqual([0, 0])
    expect(pctColumn([6, 6, 6, 6, 6, 6, 6]).reduce((a, b) => a + b, 0)).toBe(100)
  })
  it('every category column of the grid sums to 100 and a zero count stays 0', () => {
    const rows = [{ kind: 'cir', subCategory: 'a', reason: 'Comfort Issue', count: 333 }, { kind: 'cir', subCategory: 'a', reason: 'Not as expected', count: 333 }, { kind: 'cir', subCategory: 'a', reason: 'Damage / Quality Issue', count: 334 },
      { kind: 'cir', subCategory: 'b', reason: 'Comfort Issue', count: 7 }, { kind: 'cir', subCategory: 'b', reason: 'Not as expected', count: 2 }, { kind: 'cir', subCategory: 'b', reason: 'Damage / Quality Issue', count: 1 }, { kind: 'cir', subCategory: 'b', reason: 'Missing Item/ Part', count: 0 }]
    const g = reasonByCategory(rows, 'all', { a: 'X', b: 'Y' })
    g.cats.forEach(c => expect(g.reasons.reduce((s, re) => s + g.pct(c, re), 0)).toBe(100))
    expect(g.pct('Y', 'Missing Item/ Part')).toBe(0)
  })
  it('heatInk: dark text on light shades, white only on the darkest', () => {
    expect(heatInk(2).color).toBe('#18221d'); expect(heatInk(25).color).toBe('#18221d'); expect(heatInk(60).color).toBe('#fff')
  })
})

describe('where to act first / takeaways', () => {
  it('category average, gap and main type', () => {
    const r = actFirstRows({ topProducts: [{ category: 'C', subCategory: 'a', grossRev: 100, returnRevLost: 30, returnQtyLost: 1, returnPct: 30 }, { category: 'C', subCategory: 'b', grossRev: 100, returnRevLost: 10, returnQtyLost: 1, returnPct: 10 }], types: [{ category: 'C', subCategory: 'a', cancelRev: 1, rtoRev: 20, cirRev: 9 }], bySub: [{ kind: 'cir', subCategory: 'a', reason: 'Comfort Issue', count: 4 }] })
    expect(r[0].catAvg).toBe(20); expect(r[0].gap).toBe(10); expect(r[0].main).toBe('RTO'); expect(r[0].owner).toBe('Product'); expect(r[1].main).toBeNull()
  })
  it('payment and cancellation takeaways', () => {
    const t = paymentTakeaways([enrich(row()), row({ paymentType: 'COD', totalReturnPct: 40 })].map((r, i) => ({ ...r, paymentType: i ? 'COD' : 'Prepaid', ...(i ? { totalReturnPct: 40, cancelPct: 10 } : {}) })))
    expect(t).toHaveLength(2)
    expect(cancelShares([{ bucket: '0-1', cancelCount: 6 }, { bucket: '5-7', cancelCount: 2 }, { bucket: '10+', cancelCount: 2 }]).within1).toBe(60)
  })
})

describe('new fields (orders, previous period) on a synthetic fixture', () => {
  // The cached answer on this machine predates these fields, so they are tested on a small mock with the same shape.
  const k = { totalRevenue: 1000, prevTotalRevenue: 800, returnPct: 20, prevReturnPct: 25, orders: 90, prevOrders: 60, cancelRev: 50, rtoRev: 100, cirRev: 50 }
  it('orders and the orders change', () => {
    const h = headlineNumbers(k, 120)
    expect(h.orders).toBe(90); expect(h.ordersChg).toBeCloseTo(50)
    expect(headlineNumbers({ ...k, orders: undefined, prevOrders: undefined }, 120).orders).toBeNull()
  })
  it('payment and month order counts add up to the total; product rows may add up to more', () => {
    const pay = [{ ...row(), orders: 60, paymentType: 'Prepaid' }, { ...row(), orders: 30, paymentType: 'COD' }]
    expect(totalsOf(pay).orders).toBe(k.orders)
    const prod = [{ ...row(), orders: 60 }, { ...row(), orders: 50 }]
    expect(totalsOf(prod).orders).toBeGreaterThan(k.orders)
  })
  it('previous-period line lines up day by day, week by week', () => {
    const cur = groupTrend([{ date: '2026-12-02', revenue: 100, cancelRev: 0, rtoRev: 0, cirRev: 0 }, { date: '2026-12-03', revenue: 100, cancelRev: 0, rtoRev: 0, cirRev: 0 }], 'daily', null)
    const prev = [{ date: '2026-11-30', revenue: 100, cancelRev: 10, rtoRev: 0, cirRev: 0 }, { date: '2026-12-01', revenue: 100, cancelRev: 20, rtoRev: 0, cirRev: 0 }]
    expect(alignPrev(cur, prev, 'daily')).toEqual([10, 20])
    expect(alignPrev(cur, [], 'daily')).toBeNull()
    expect(alignPrev(cur, undefined, 'daily')).toBeNull()
  })
  it('reason share change in points, null without a previous list', () => {
    const now = groupReasons([{ reason: 'Comfort Issue', count: 6, revenueImpact: 0 }, { reason: 'Missing Item/ Part', count: 4, revenueImpact: 0 }])
    const prev = groupReasons([{ reason: 'Comfort Issue', count: 5, revenueImpact: 0 }, { reason: 'Missing Item/ Part', count: 5, revenueImpact: 0 }])
    const c = reasonShareChange(now, prev)
    expect(c['Comfort Issue']).toBeCloseTo(10); expect(c['Missing Item/ Part']).toBeCloseTo(-10)
    expect(reasonShareChange(now, [])).toBeNull()
  })
  it('cancel shares ignore the Unknown bucket and report it separately', () => {
    const s = cancelShares([{ bucket: '0-1', cancelCount: 3 }, { bucket: '5-7', cancelCount: 1 }, { bucket: 'Unknown', cancelCount: 4 }])
    expect(s.within1).toBe(75); expect(s.after5).toBe(25); expect(s.unknown).toBe(4); expect(s.unknownPct).toBe(50)
  })
})

// Reconciliation against the cached real answer (skipped when the cache is not on this machine).
const dir = path.resolve(process.cwd(), '.tmp_live/out_all')
const file = fs.existsSync(dir) ? fs.readdirSync(dir).find(f => f.startsWith('return_analysis_283b7c')) : null
describe.skipIf(!file)('reconciliation on the cached D2C answer', () => {
  const d = file ? JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) : null
  it('per-product rows sum to the totals row and the totals row equals the headline', () => {
    const k = d.kpis, h = headlineNumbers(k)
    const t = totalsOf(d.categoryTable)
    expect(t.revenue).toBeCloseTo(k.totalRevenue, 0)
    expect(t.lost).toBeCloseTo(h.lost, 0)
    expect(t.retained).toBeCloseTo(h.retained, 0)
    expect(t.total).toBeCloseTo(k.returnPct, 6)
    expect(t.cancel).toBeCloseTo(k.cancelPct, 6); expect(t.rto).toBeCloseTo(k.rtoPct, 6); expect(t.cir).toBeCloseTo(k.cirPct, 6); expect(t.exch).toBeCloseTo(k.exchangePct, 6)
    expect(t.cancel + t.rto + t.cir).toBeCloseTo(k.returnPct, 6)
    expect(h.retainedPct).toBeCloseTo(100 - k.returnPct, 6)
  })
  it('payment types, months and the daily trend reconcile too', () => {
    const k = d.kpis
    expect(totalsOf(d.paymentTypeTable).total).toBeCloseTo(k.returnPct, 6)
    expect(totalsOf(d.paymentTypeTable).revenue).toBeCloseTo(k.totalRevenue, 0)
    const dl = d.dailyTrend.reduce((s, r) => s + r.cancelRev + r.rtoRev + r.cirRev, 0)
    expect(dl).toBeCloseTo(headlineNumbers(k).lost, 0)
    expect(d.dailyTrend.reduce((s, r) => s + r.revenue, 0)).toBeCloseTo(k.totalRevenue, 0)
    const g = groupTrend(d.dailyTrend, 'monthly', null)[0]
    expect(g.total).toBeCloseTo(k.returnPct, 6)
  })
  it('each row total = cancel + rto + cir, and lost ₹ / gross = total %', () => {
    d.categoryTable.forEach(r => {
      expect(r.cancelPct + r.rtoPct + r.cirPct).toBeCloseTo(r.totalReturnPct, 6)
      if (r.revenue > 0) expect(enrich(r).lost / r.revenue * 100).toBeCloseTo(r.totalReturnPct, 4)
    })
  })
  it('where-to-act ₹ lost equals the headline ₹ lost; units add up', () => {
    const h = headlineNumbers(d.kpis)
    expect(d.topProducts.reduce((s, r) => s + r.returnRevLost, 0)).toBeCloseTo(h.lost, 0)
    expect(d.categoryTable.reduce((s, r) => s + r.qty, 0)).toBe(d.dailyTrend.reduce((s, r) => s + r.qty, 0))
    const rows = actFirstRows({ topProducts: d.topProducts, types: d.topProductsTypes, bySub: d.reasonsBySubCategory })
    expect(rows).toHaveLength(d.topProducts.length)
  })
})

describe('Why customers return: several products', () => {
  const bySub = [
    { subCategory: 'A', kind: 'cir', reason: 'Comfort Issue', subReason: 'x', count: 4, revenueImpact: 40 },
    { subCategory: 'B', kind: 'cir', reason: 'Comfort Issue', subReason: 'x', count: 6, revenueImpact: 60 },
    { subCategory: 'C', kind: 'exchange', reason: 'Wrong size', subReason: 'y', count: 3, revenueImpact: 30 },
  ]
  it('adds the selected products together; empty = all', () => {
    const two = reasonsForProducts('all', [], [], bySub, ['A', 'B'])
    expect(two).toHaveLength(1); expect(two[0].count).toBe(10); expect(two[0].revenueImpact).toBe(100)
    expect(reasonsForProducts('all', [], [], bySub, ['A', 'B', 'C']).reduce((s, r) => s + r.count, 0)).toBe(13)
    expect(reasonsForProducts('exchange', [], [], bySub, ['A', 'B'])).toHaveLength(0)
    expect(reasonsForProducts('cir', [{ reason: 'z', subReason: 'z', count: 9 }], [], bySub, [])[0].count).toBe(9)
  })
  it('grid rows follow the selection', () => {
    expect(pickBySub(bySub, ['C'])).toHaveLength(1); expect(pickBySub(bySub, [])).toBe(bySub)
  })
})
