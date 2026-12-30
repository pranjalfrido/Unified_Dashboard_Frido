import { describe, it, expect } from 'vitest'
import { saleDaySet, SALE_WINDOWS } from '../config/demandSaleWindows.js'
import {
  dayTypes, dayLabel, saleMask, rateDayIdx, winStats, pct, trimmed, mean, std,
  isSuspectPoQty, isRoundPlaceholder, splitPoLines, likeForLike, totalGrowth, costEstimate, pushUplift, windowUplift, resolvePush, resolveAttrs, parseAttrs, PO_RULE,
} from '../../scripts/demandPure.mjs'

const N = 10
const arr = a => Float32Array.from(a)
const flags = a => Uint8Array.from(a)

describe('generator: day typing', () => {
  const daily = arr([0, 2, 0, 3, 0, 1, 0, 0, 4, 0])
  const ins = flags([0, 1, 1, 0, 0, 1, 1, 1, 0, 0])
  const t = dayTypes(daily, ins, 1, N)   // first sale on day 1
  it('days before the first sale are not typed', () => { expect(t.startIdx).toBe(1); expect(t.elig[0]).toBe(0); expect(t.zero[0]).toBe(0) })
  it('in stock = eligible, not zero', () => { expect(t.elig[2]).toBe(1); expect(t.zero[2]).toBe(0) })
  it('sold while out of stock: eligible (counts as demand), zero and swo', () => { expect(t.elig[3]).toBe(1); expect(t.zero[3]).toBe(1); expect(t.swo[3]).toBe(1) })
  it('out of stock and no orders: not eligible, zero, not swo', () => { expect(t.elig[4]).toBe(0); expect(t.zero[4]).toBe(1); expect(t.swo[4]).toBe(0) })
  it('no first sale: nothing typed', () => { const x = dayTypes(daily, ins, null, N); expect(x.startIdx).toBe(N); expect([...x.elig].some(Boolean)).toBe(false) })
  it('no stock history: every day is zero stock', () => { const x = dayTypes(daily, undefined, 0, N); expect(x.zero.every(Boolean) || [...x.zero].every(v => v === 1)).toBe(true); expect(x.swo[1]).toBe(1) })
  it('labels', () => {
    const sale = flags([0, 0, 1, 0, 0, 0, 0, 0, 0, 0])
    expect(dayLabel(2, t, sale)).toBe('sale'); expect(dayLabel(3, t, sale)).toBe('soldOos'); expect(dayLabel(4, t, sale)).toBe('oos'); expect(dayLabel(5, t, sale)).toBe('instock'); expect(dayLabel(0, t, sale)).toBe('pre')
  })
})

describe('generator: sale windows and rate windows', () => {
  it('the proposed list produces whole-day sets', () => {
    const s = saleDaySet(); expect(s.has('2026-11-23')).toBe(true); expect(s.has('2026-11-30')).toBe(true); expect(s.has('2026-12-01')).toBe(false)
    expect(s.size).toBeGreaterThan(SALE_WINDOWS.length)
  })
  it('extra windows are honoured', () => expect(saleDaySet([{ name: 'x', start: '2026-03-01', end: '2026-03-02' }]).has('2026-03-02')).toBe(true))
  it('saleMask follows the calendar', () => {
    const dateAt = i => new Date(Date.UTC(2026, 10, 22 + i)).toISOString().slice(0, 10)
    const m = saleMask(saleDaySet(), dateAt, 10)
    expect([...m]).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1, 0])   // 23..30 Nov
  })
  it('rate days drop sale days and ineligible days', () => {
    const elig = flags([0, 1, 1, 1, 1]), sale = flags([0, 0, 1, 0, 0])
    expect(rateDayIdx(elig, sale, 1, 5)).toEqual([1, 3, 4])
  })
  it('rolling windows need enough eligible non-sale days', () => {
    const daily = arr(Array(30).fill(2)), elig = flags(Array(30).fill(1)), sale = flags(Array(30).fill(0))
    for (let i = 10; i < 20; i++) sale[i] = 1
    const w = winStats(daily, elig, sale, 0, 30, 15, 10)
    expect(w.every(x => x.rate === 2)).toBe(true)
    expect(winStats(daily, elig, sale, 0, 30, 15, 14).length).toBeLessThan(w.length)
  })
})

describe('generator: percentile and trimmed windows', () => {
  it('percentile interpolates', () => { expect(pct([1, 2, 3, 4, 5], 0.5)).toBe(3); expect(pct([1, 2, 3, 4], 0.5)).toBe(2.5); expect(pct([], 0.8)).toBe(0) })
  it('trimmed mean cuts both tails', () => { expect(trimmed([1, 2, 3, 4, 5, 6, 7, 8, 9, 1000], 0.1)).toBe(5.5); expect(trimmed([5], 0.1)).toBe(5); expect(trimmed([], 0.1)).toBe(0) })
  it('mean / std', () => { expect(mean([2, 4])).toBe(3); expect(std([2, 4])).toBeCloseTo(1.414, 2); expect(std([5])).toBe(0) })
})

describe('generator: placeholder open PO filter', () => {
  it('99,990 is excluded even when sales are huge', () => { expect(isSuspectPoQty(99990, 500000)).toBe(true); expect(isSuspectPoQty(99999, 500000)).toBe(true) })
  it('round placeholders at or above 10,000', () => { expect(isRoundPlaceholder(100000)).toBe(true); expect(isRoundPlaceholder(50000)).toBe(true); expect(isRoundPlaceholder(11111)).toBe(true); expect(isRoundPlaceholder(104520)).toBe(false) })
  it('a normal PO is kept', () => { expect(isSuspectPoQty(500, 4000)).toBe(false); expect(isSuspectPoQty(104520, 92199)).toBe(false) })
  it('boundary: exactly max(2000, 3 x sales) is kept, one more is suspect', () => {
    expect(isSuspectPoQty(3000, 1000)).toBe(false); expect(isSuspectPoQty(3001, 1000)).toBe(true)
    expect(isSuspectPoQty(2000, 0)).toBe(false); expect(isSuspectPoQty(2001, 0)).toBe(true)      // absolute floor for slow SKUs
    expect(isSuspectPoQty(9990, 10)).toBe(true)                                                    // below the placeholder minimum, but far above sales
    expect(PO_RULE.placeholderMinQty).toBe(10000)
  })
  it('zero or missing qty is never suspect', () => { expect(isSuspectPoQty(0, 10)).toBe(false); expect(isSuspectPoQty(null, 10)).toBe(false) })
  it('splitPoLines keeps valid lines and reports the suspect ones', () => {
    const r = splitPoLines([{ po: 'P1', qty: 400, eta: '2027-02-01' }, { po: 'P2', qty: 99990, eta: '2027-01-05' }, { po: 'P3', qty: 100, eta: '2027-03-01' }], 3000)
    expect(r.openPo).toBe(500); expect(r.openPoSuspect).toBe(true); expect(r.openPoSuspectQty).toBe(99990); expect(r.openPoRaw).toBe(100490)
    expect(r.openPoEta).toBe('2027-02-01')                       // earliest of the VALID lines only (suspect eta 2027-01-05 ignored)
    expect(r.suspect).toEqual([{ po: 'P2', qty: 99990, eta: '2027-01-05' }])
  })
  it('no lines / only suspect lines', () => {
    expect(splitPoLines([], 100)).toMatchObject({ openPo: 0, openPoEta: null, openPoSuspect: false, openPoRaw: 0 })
    expect(splitPoLines(undefined, 100).openPo).toBe(0)
    expect(splitPoLines([{ po: 'X', qty: 99990, eta: '2027-01-01' }], 20)).toMatchObject({ openPo: 0, openPoEta: null, openPoSuspect: true })
  })
})

describe('generator: like-for-like vs total growth', () => {
  const days = 60
  const mk = (cur, ly, elig = null) => { const d = new Float32Array(days); for (let i = 0; i < 30; i++) { d[i] = ly; d[30 + i] = cur } return { daily: d, elig: elig || new Uint8Array(days).fill(1) } }
  it('like-for-like counts only SKUs eligible in both windows; a new SKU does not inflate it', () => {
    const old = mk(8, 10)
    const nu = mk(5, 0, Uint8Array.from({ length: days }, (_, i) => (i >= 30 ? 1 : 0)))      // launched this year: no last-year days
    const r = likeForLike([old, nu], 30, 60, 0, 30)
    expect(r.n).toBe(1); expect(r.g).toBeCloseTo(-0.2, 5)
  })
  it('total includes new SKUs and can be positive while like-for-like is negative', () => {
    const lfl = likeForLike([mk(8, 10)], 30, 60, 0, 30).g
    expect(lfl).toBeLessThan(0)
    expect(totalGrowth(8 * 30 + 5 * 30, 10 * 30)).toBeGreaterThan(0)
  })
  it('windows under 10 eligible days are skipped; zero base gives null', () => {
    expect(likeForLike([mk(5, 5, new Uint8Array(days).fill(0))], 30, 60, 0, 30)).toEqual({ g: null, n: 0 })
    expect(totalGrowth(10, 0)).toBeNull()
  })
})

describe('generator: cost estimate flag', () => {
  it('maintained dim_product cost is not an estimate', () => expect(costEstimate('dim_product', 100).costEstimate).toBe(false))
  it('rate card / PO price / master cost are estimates', () => { for (const f of ['rate-card', 'po-price+band', 'master+band']) { const c = costEstimate(f, 100); expect(c.costEstimate).toBe(true); expect(c.costNote).toMatch(/Estimate/) } })
  it('rate card note says stale', () => expect(costEstimate('rate-card', 100).costNote).toMatch(/stale/i))
  it('no cost = null flag and a plain note', () => { const c = costEstimate(null, null); expect(c.costEstimate).toBeNull(); expect(c.costNote).toMatch(/No unit cost/) })
})

describe('generator: size / colour priority', () => {
  it('master wins over Shopify and SKU parse', () => expect(resolveAttrs({ master: { size: 'L', colour: 'Black' }, shopify: { option1: 'M', option2: 'Red', optnames: 'Size|Color' }, sku: 'FR-X-XL-B1' })).toMatchObject({ size: 'L', colour: 'Black', attrFrom: 'master', sizeKnown: true }))
  it('falls back to Shopify options per field', () => expect(resolveAttrs({ master: { colour: 'Black' }, shopify: { option1: 'M', option2: 'Red', optnames: 'Size|Color' }, sku: 'FR-X-XL-B1' })).toMatchObject({ size: 'M', colour: 'Black', attrFrom: 'shopify' }))
  it('falls back to the SKU code', () => expect(resolveAttrs({ master: {}, shopify: null, sku: 'FR-ABC-XL-B1' })).toMatchObject({ size: 'XL', colour: 'B1', attrFrom: 'sku', sizeKnown: true }))
  it('unknown size is flagged', () => expect(resolveAttrs({ master: { colour: 'Grey' }, sku: 'FR-ABC' })).toMatchObject({ size: null, sizeKnown: false, attrFrom: 'master' }))
  it('nothing known', () => expect(resolveAttrs({ master: {}, sku: 'ZZ' })).toMatchObject({ size: null, colour: null, sizeKnown: false, attrFrom: 'none' }))
  it('parseAttrs ignores the first two parts', () => expect(parseAttrs('FR-ORTHO-L-G1')).toEqual({ size: 'L', colour: 'G1' }))
})

describe('pushUplift', () => {
  const n = 60
  const ones = v => new Array(n).fill(v)
  // days 0-29: ad 100 (on), days 30-59: ad 0 (off); units 20 on, 10 off
  const base = () => ({
    daily: arr([...ones(20).slice(0, 30), ...ones(10).slice(0, 30)]),
    elig: flags(ones(1)), isSale: flags(ones(0)),
    ad: arr([...ones(100).slice(0, 30), ...ones(0).slice(0, 30)]),
    from: 0, to: n,
  })
  it('splits on/off days and returns the ratio of mean units', () => {
    const r = pushUplift(base())
    expect(r.x).toBeCloseTo(2, 5); expect(r.daysOn).toBe(30); expect(r.daysOff).toBe(30)
    expect(r.onRate).toBe(20); expect(r.offRate).toBe(10); expect(r.adPerDay).toBe(100)
  })
  it('threshold is the median of the POSITIVE ad days (zero days ignored)', () => {
    const b = base(); b.ad = arr([...Array.from({ length: 30 }, (_, i) => i + 1), ...ones(0).slice(0, 30)])
    expect(pushUplift(b).threshold).toBeCloseTo(15.5, 5)
  })
  it('excludes sale days and out-of-stock days', () => {
    const b = base(); const sale = new Array(n).fill(0), el = new Array(n).fill(1)
    for (let i = 0; i < 5; i++) sale[i] = 1; for (let i = 30; i < 35; i++) el[i] = 0
    b.isSale = flags(sale); b.elig = flags(el)
    const r = pushUplift(b); expect(r.daysOn).toBe(25); expect(r.daysOff).toBe(25)
  })
  it('returns null with too few positive-ad, on or off days', () => {
    const b = base(); b.ad = arr([...ones(100).slice(0, 5), ...ones(0).slice(0, 55)])
    expect(pushUplift(b)).toBeNull()                       // 5 positive days < 10
    expect(pushUplift({ ...base(), ad: null })).toBeNull()
    const c = base(); c.ad = arr(ones(100)); expect(pushUplift(c)).toBeNull()   // no off days
    const d = base(); d.daily = arr([...ones(20).slice(0, 30), ...ones(0).slice(0, 30)]); expect(pushUplift(d)).toBeNull() // off mean 0
  })
  it('clamps x to [0.5, 5]', () => {
    const hi = base(); hi.daily = arr([...ones(100).slice(0, 30), ...ones(1).slice(0, 30)]); expect(pushUplift(hi).x).toBe(5)
    const lo = base(); lo.daily = arr([...ones(1).slice(0, 30), ...ones(100).slice(0, 30)]); expect(pushUplift(lo).x).toBe(0.5)
  })
  it('only looks inside [from, to)', () => {
    const b = base(); b.from = 20; b.to = 40
    const r = pushUplift(b); expect(r.daysOn).toBe(10); expect(r.daysOff).toBe(10)
  })
  it('windowUplift: push window vs prior 28 in-stock non-sale days, null if < 7 days', () => {
    const daily = arr([...ones(10).slice(0, 40), ...ones(30).slice(0, 10)])
    const el = flags(ones(1)), sl = flags(ones(0))
    expect(windowUplift({ daily, elig: el, isSale: sl, ws: 40, we: 49 })).toBeCloseTo(3, 5)
    expect(windowUplift({ daily, elig: el, isSale: sl, ws: 3, we: 12 })).toBeNull()
  })
  it('fallback chain sku -> subcategory -> default', () => {
    const own = { x: 2, daysOn: 20, daysOff: 40, threshold: 5, adPerDay: 7 }, sub = { x: 1.3, daysOn: 90, daysOff: 200, threshold: 9, adPerDay: 12 }
    expect(resolvePush(own, sub)).toMatchObject({ x: 2, from: 'sku' })
    expect(resolvePush(null, sub)).toMatchObject({ x: 1.3, from: 'subcategory', threshold: 9 })
    expect(resolvePush(null, null)).toMatchObject({ x: 1.5, from: 'default', daysOn: 0, adPerDay: null })
  })
})
