import { describe, it, expect } from 'vitest'
import { effectiveStock, saleDayRef, productStockStatus, splitProductRate, bestSalesWindow, bestSalesWindows, STOCK_UNKNOWN } from '../../scripts/demandPure.mjs'

const R = { nowDays: 30, normalDays: 90, trimPct: 0, bestPercentile: 0.8, bestWindowDays: 15 }
const N = 120, SH = 0
const sale0 = new Uint8Array(N)
const mk = (f, n = N) => Float32Array.from({ length: n }, (_, i) => f(i))
const insOf = f => Int8Array.from({ length: N }, (_, i) => f(i))

describe('r12 effective stock (tiny stock without a sale = likely out of stock)', () => {
  it('drops a stocked zero-sale day with fewer units than a typical sale day, keeps sale days', () => {
    const daily = mk(i => (i % 10 === 0 ? 10 : 0)), ins = insOf(() => 1), qty = mk(() => 3)
    const ref = saleDayRef(daily, 0, N); expect(ref).toBe(10)
    const e = effectiveStock(ins, qty, daily, ref)
    expect(e[0]).toBe(1); expect(e[1]).toBe(0)
    expect(ins[1]).toBe(1)            // input (Health rule) untouched
  })
  it('stock above one sale day stays in stock; ref <= 1 changes nothing', () => {
    const daily = mk(() => 0), ins = insOf(() => 1)
    expect(effectiveStock(ins, mk(() => 50), mk(i => (i === 0 ? 4 : 0)), 4)[5]).toBe(1)
    expect(effectiveStock(ins, mk(() => 1), daily, 1)[5]).toBe(1)
  })
  it('product stock: any SKU in stock, else known out, else unknown', () => {
    const a = insOf(i => (i < 5 ? 1 : 0)), b = insOf(i => (i < 3 ? STOCK_UNKNOWN : 0))
    const p = productStockStatus([a, b], N)
    expect(p[0]).toBe(1); expect(p[10]).toBe(0)
    expect(productStockStatus([insOf(() => STOCK_UNKNOWN)], N)[0]).toBe(STOCK_UNKNOWN)
  })
})

describe('r12 splitProductRate', () => {
  // A always in stock sells 10/day; B in stock only the last 20 days, sells 10/day then (the product sells 20/day those days)
  const A = { key: 'A', daily: mk(() => 10), ins: insOf(() => 1), firstSaleIdx: 0 }
  const B = { key: 'B', daily: mk(i => (i >= 100 ? 10 : 0)), ins: insOf(i => (i >= 100 ? 1 : 0)), firstSaleIdx: 100 }
  const run = skus => splitProductRate({ skus, isSale: sale0, nDays: N, shIdx: SH, rules: R })
  it('a SKU with < 45 known in-stock days gets a share of the product rate; its zero-sale out-of-stock days are not zero demand', () => {
    const r = run([A, B]), b = r.perSku.get('B'), a = r.perSku.get('A')
    expect(a.source).toBe('own'); expect(b.source).toBe('split')
    // product now = last 30 days: (10 * 10 + 20 * 20) / 30 ... product daily 10 (days 90-99) and 20 (100-119)
    expect(r.product.now).toBeCloseTo((10 * 10 + 20 * 20) / 30)
    // weights over the Now window: B = 10 / 20 = 0.5 (days it was in stock), A = 300 / 500 = 0.6 -> B gets 0.5 / 1.1 of the product rate
    expect(b.now).toBeCloseTo(r.product.now * 0.5 / 1.1, 5)
    // own own-rate B would have been 10 * 20 / 120-ish (zero days counted) - the split rate is far above a zero-diluted own rate
    expect(b.now).toBeGreaterThan(7)
  })
  it('product rate = sum of SKU rates when every SKU is split', () => {
    const mkS = (key, f, ins) => ({ key, daily: mk(f), ins: insOf(ins), firstSaleIdx: 0 })
    const s = [mkS('X', () => 3, () => 1), mkS('Y', i => (i % 2 ? 2 : 0), i => (i % 2 ? 1 : 0))]
    // both < 45 known in-stock days -> use shIdx so that only 30 known days exist
    const r = splitProductRate({ skus: s.map(x => ({ ...x, ins: Int8Array.from(x.ins, (v, i) => (i < 90 ? STOCK_UNKNOWN : v)) })), isSale: sale0, nDays: N, shIdx: 90, rules: R })
    const x = r.perSku.get('X'), y = r.perSku.get('Y')
    expect(x.source).toBe('split'); expect(y.source).toBe('split')
    expect(x.normal + y.normal).toBeCloseTo(r.product.normal, 6)
    expect(x.now + y.now).toBeCloseTo(r.product.now, 6)
    for (const d of ['d7', 'd15', 'd30']) {   // r15: thin SKUs split the product's best window (est: true); shares add up to the product's window rate
      expect(x.bestW[d].est).toBe(true)
      expect(x.bestW[d].rate + y.bestW[d].rate).toBeCloseTo(r.product.bestW[d].rate, 6)
    }
  })
})

describe('r15 best sales windows (7 / 15 / 30 days, 12 months)', () => {
  const n = 200
  const nosale = new Uint8Array(n)
  it('window rate = units / in-stock days; pre-stock-data days all count as in stock', () => {
    const daily = Float32Array.from({ length: n }, (_, i) => (i < 100 ? 4 : 6))
    const ins = Int8Array.from({ length: n }, (_, i) => (i < 100 ? STOCK_UNKNOWN : 1))
    const w = bestSalesWindows(daily, ins, nosale, n)
    expect(w.d30.rate).toBe(6); expect(w.d30.e).toBe(n - 1); expect(w.d30.days).toBe(30)   // latest window wins ties
    expect(w.d7.rate).toBe(6); expect(w.d15.rate).toBe(6)
  })
  it('known out-of-stock days do not count; a window needs 5 / 10 / 20 in-stock days', () => {
    const daily = Float32Array.from({ length: n }, (_, i) => (i >= 150 ? 10 : 2))
    // only 4 / 9 / 19 in-stock days at the end -> the late high window does not qualify for any size
    const ins = Int8Array.from({ length: n }, (_, i) => (i >= 150 && i < n - 4 ? 0 : 1))
    for (let i = 150; i < n - 4; i++) daily[i] = 0
    const w = bestSalesWindows(daily, ins, nosale, n)
    expect(w.d7.rate).toBeLessThan(10)   // window ending n-1 has 4 in-stock days (< 5)
    expect(bestSalesWindow(new Float32Array(n), new Int8Array(n), nosale, n, 7)).toBeNull()
  })
  it('a known out-of-stock day with a sale counts as in stock', () => {
    const daily = new Float32Array(n).fill(3), ins = new Int8Array(n).fill(0)
    expect(bestSalesWindow(daily, ins, nosale, n, 7).rate).toBe(3)
  })
  it('excludeSale drops sale-event days from days and units', () => {
    const daily = Float32Array.from({ length: n }, (_, i) => (i >= 120 && i < 130 ? 100 : 5))
    const sale = new Uint8Array(n); for (let i = 120; i < 130; i++) sale[i] = 1
    const ins = new Int8Array(n).fill(1)
    expect(bestSalesWindow(daily, ins, sale, n, 15).rate).toBeGreaterThan(5)
    const x = bestSalesWindow(daily, ins, sale, n, 15, { excludeSale: true })
    expect(x.rate).toBe(5); expect(x.days).toBeGreaterThanOrEqual(10)
    expect(bestSalesWindow(daily, ins, sale, n, 7, { excludeSale: true }).rate).toBe(5)
  })
})
