import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { saleDaySet, SALE_WINDOWS } from '../config/demandSaleWindows.js'
import {
  dayTypes, dayLabel, saleMask, rateDayIdx, winStats, pct, trimmed, mean, std,
  isSuspectPoQty, isRoundPlaceholder, splitPoLines, likeForLike, totalGrowth, costEstimate, pushUplift, windowUplift, resolvePush, resolveAttrs, parseAttrs, PO_RULE,
  yoyWindows, productInStock, yoyAcc, yoyMerge, yoyFinish, productSeasonality, YOY_RULE,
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

// ---------- ONE YoY method ----------
describe('generator: YoY windows', () => {
  it('last 12 complete months before the as-of month vs the same months a year earlier', () => {
    expect(yoyWindows('2026-12-29')).toEqual({ thisStart: '2025-12-01', thisEnd: '2026-11-30', lastStart: '2024-12-01', lastEnd: '2025-11-30' })
  })
  it('as-of in January: window ends in December of the previous year; leap-year February end', () => {
    expect(yoyWindows('2027-01-05')).toEqual({ thisStart: '2026-01-01', thisEnd: '2026-12-31', lastStart: '2025-01-01', lastEnd: '2025-12-31' })
    expect(yoyWindows('2024-03-10').thisEnd).toBe('2024-02-29')
    expect(yoyWindows('2024-03-10').lastEnd).toBe('2023-02-28')
  })
})

describe('generator: YoY like-for-like vs total, mixChanged', () => {
  const N = 200, W = { a0: 100, a1: 200, b0: 0, b1: 100 }
  const sku = (last, now, stockedAll = true) => {
    const daily = new Float32Array(N); for (let i = 0; i < 100; i++) { daily[i] = last; daily[100 + i] = now }
    const elig = new Uint8Array(N).fill(stockedAll ? 1 : 0)
    return { daily, elig }
  }
  it('rate = units per in-stock day; growth = this rate / last rate - 1', () => {
    const Y = yoyFinish(yoyAcc([sku(2, 3)], N, W))
    expect(Y.rateThis).toBeCloseTo(3); expect(Y.rateLast).toBeCloseTo(2); expect(Y.total).toBeCloseTo(0.5); expect(Y.lfl).toBeCloseTo(0.5)
    expect(Y.daysThis).toBe(100); expect(Y.daysLast).toBe(100); expect(Y.mixChanged).toBe(false)
  })
  it('a new SKU lifts Total but not like-for-like', () => {
    const newSku = sku(0, 4); newSku.elig.fill(0); for (let i = 100; i < 200; i++) newSku.elig[i] = 1   // launched in the window
    const Y = yoyFinish(yoyAcc([sku(2, 2), newSku], N, W))
    expect(Y.lfl).toBeCloseTo(0, 6)                        // the old SKU is flat
    expect(Y.total).toBeCloseTo(2, 6)        // (2+4)/2 - 1 = +2
    expect(Y.skusBoth).toBe(1); expect(Y.skusAll).toBe(2)
  })
  it('days without stock and without sales are left out of the day count', () => {
    const s = sku(2, 2); for (let i = 0; i < 50; i++) { s.elig[i] = 0; s.daily[i] = 0 }   // last year: 50 empty days with no orders
    const Y = yoyFinish(yoyAcc([s], N, W))
    expect(Y.daysLast).toBe(50); expect(Y.rateLast).toBeCloseTo(2)
  })
  it('mixChanged only above 50% of this year units from SKUs that did not sell last year', () => {
    const mk = share => { const a = sku(1, 10 * (1 - share)), b = sku(0, 10 * share); return yoyFinish(yoyAcc([a, b], N, W)) }
    expect(mk(0.5).mixChanged).toBe(false)       // exactly 50% is not "more than half"
    expect(mk(0.51).mixChanged).toBe(true)
    expect(mk(0.8).newUnitShare).toBeCloseTo(0.8, 5)
    expect(YOY_RULE.mixMax).toBe(0.5)
  })
  it('null when fewer than 30 in-stock days in either window; lfl null when the lfl set is too thin', () => {
    const s = sku(2, 2); s.elig.fill(0); for (let i = 0; i < 29; i++) s.elig[i] = 1; for (let i = 100; i < 200; i++) s.elig[i] = 1
    expect(yoyFinish(yoyAcc([s], N, W))).toBeNull()
    const nothingLast = yoyFinish(yoyAcc([sku(0, 2)], N, W)); expect(nothingLast).toBeNull()
  })
  it('categories pool their products (units and days add up before the division)', () => {
    const a = yoyAcc([sku(1, 2)], N, W), b = yoyAcc([sku(3, 3)], N, W)
    const Y = yoyFinish(yoyMerge([a, b]))
    expect(Y.unitsThis).toBe(500); expect(Y.daysThis).toBe(200); expect(Y.rateThis).toBeCloseTo(2.5); expect(Y.rateLast).toBeCloseTo(2); expect(Y.total).toBeCloseTo(0.25)
    expect(Y.skusBoth).toBe(2)
  })
  it('a product is in stock on a day when ANY of its SKUs is', () => {
    const e1 = Uint8Array.from([1, 0, 0, 0]), e2 = Uint8Array.from([0, 0, 1, 0])
    expect([...productInStock([{ elig: e1 }, { elig: e2 }], 4)]).toEqual([1, 0, 1, 0])
  })
})

describe('generator: per-product seasonality (18-month rule)', () => {
  const rows = n => Array.from({ length: n }, (_, k) => { const y = 2023 + Math.floor(k / 12), m = (k % 12) + 1; return { ym: `${y}-${String(m).padStart(2, '0')}`, u: 100 * (m === 12 ? 2 : 1), d: 30 } })
  it('17 qualifying months: no entry (UI falls back to the category pattern)', () => { const r = productSeasonality(rows(17)); expect(r.months).toBe(17); expect(r.idx).toBeNull() })
  it('18 qualifying months: 12 indices, mean 1, December peak, 2 decimals', () => {
    const r = productSeasonality(rows(18)); expect(r.idx).toHaveLength(12)
    expect(r.idx.reduce((s, x) => s + x, 0) / 12).toBeCloseTo(1, 1)
    expect(r.idx[11]).toBe(Math.max(...r.idx)); expect(r.idx.every(x => x === Math.round(x * 100) / 100)).toBe(true)
  })
  it('months with fewer than 7 in-stock days do not count', () => {
    const r = rows(20); r[0].d = 6; r[1].d = 6; r[2].d = 0
    expect(productSeasonality(r).months).toBe(17); expect(productSeasonality(r).idx).toBeNull()
  })
  it('flat demand gives flat indices', () => { const r = productSeasonality(rows(24).map(x => ({ ...x, u: 300 }))); expect(r.idx.every(x => x === 1)).toBe(true) })
})

// ---------- stored payload vs an independent recomputation from the weekly history files ----------
const DIR = fileURLToPath(new URL('../../api/data/demand', import.meta.url))
const HAVE = existsSync(join(DIR, 'summary.json.gz')) && existsSync(join(DIR, 'history'))
describe.skipIf(!HAVE)('real payload: summary.yoy equals a recomputation from history weeks', () => {
  const S = HAVE ? JSON.parse(gunzipSync(readFileSync(join(DIR, 'summary.json.gz'))).toString('utf8')) : null
  const hist = p => JSON.parse(gunzipSync(readFileSync(join(DIR, 'history', p.slug + '.json.gz'))).toString('utf8'))
  const w = HAVE ? S.yoy.windows : null
  const inR = (ym, a, b) => ym >= a.slice(0, 7) && ym <= b.slice(0, 7)
  const recompute = cat => {
    const t = { uT: 0, dT: 0, uL: 0, dL: 0 }
    for (const p of S.products.filter(p => p.category === cat)) for (const x of hist(p).weeks) {
      const ym = x.w.slice(0, 7)
      if (inR(ym, w.thisStart, w.thisEnd)) { t.uT += x.units; t.dT += x.eligDays } else if (inR(ym, w.lastStart, w.lastEnd)) { t.uL += x.units; t.dL += x.eligDays }
    }
    return (t.uT / t.dT) / (t.uL / t.dL) - 1
  }
  it('windows are the last 12 complete months', () => { expect(w.thisStart.endsWith('-01')).toBe(true); expect(w.lastEnd < w.thisStart).toBe(true) })
  for (const cat of ['Cushions', 'Insoles', 'Mobility', 'Personal Care', 'Pillows']) {
    it(`${cat}: Total within 1 point (2% when growth is above 50%; weeks are cut at month starts)`, () => {
      const stored = S.yoy.byCategory[cat].total, re = recompute(cat)
      expect(Math.abs(stored - re)).toBeLessThanOrEqual(Math.max(0.01, 0.02 * Math.abs(re)))
    })
  }
  it('seasonalityYoY, growth.byCategory and summary.yoy agree', () => {
    for (const [cat, Y] of Object.entries(S.yoy.byCategory)) {
      if (!Y) continue
      expect(S.seasonalityYoY[cat]).toBeCloseTo(1 + Y.total, 2)
      expect(S.growth.byCategory[cat].yoyTotal).toBe(Y.total); expect(S.growth.byCategory[cat].yoyLfl).toBe(Y.lfl)
    }
  })
  it('every Y has the documented fields; mixChanged follows the 50% rule', () => {
    for (const Y of [...Object.values(S.yoy.byProduct), ...Object.values(S.yoy.byCategory)]) {
      if (!Y) continue
      expect(Y.mixChanged).toBe(Y.newUnitShare > 0.5)
      for (const k of ['lfl', 'total', 'rateThis', 'rateLast', 'unitsThis', 'unitsLast', 'daysThis', 'daysLast', 'skusBoth', 'skusAll']) expect(k in Y).toBe(true)
      expect(Y.daysThis).toBeGreaterThanOrEqual(30); expect(Y.daysLast).toBeGreaterThanOrEqual(30)
    }
  })
  it('per-product seasonality only for products with >= 18 months; 12 indices', () => {
    for (const [p, idx] of Object.entries(S.seasonalityByProduct)) { expect(idx).toHaveLength(12); expect(S.productHistory[p].monthsInStock).toBeGreaterThanOrEqual(18); expect(p in S.trend12ByProduct).toBe(true) }
    for (const [p, h] of Object.entries(S.productHistory)) if (h.monthsInStock < 18) expect(p in S.seasonalityByProduct).toBe(false)
  })
})