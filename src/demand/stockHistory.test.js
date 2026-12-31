import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { KNOWN_DAYS_MIN, knownInStockDays, stockMode, unknownRule, sanityFlags, FLAG_RULE, mean, std, STOCK_UNKNOWN, stockStatus, knownCalendar, dayTypes, dayLabel, stockDayCounts, rateDayIdx, winStats, productInStock, demandAcc, pushUplift } from '../../scripts/demandPure.mjs'

// r9: stock status is tri-state (1 known in stock / 0 known out / -1 unknown = before STOCK_HISTORY_START or a gap day with no page data)
const idxOf = d => Math.round((Date.parse(d) - Date.parse('2026-10-16')) / 864e5)
describe('stock calendar', () => {
  const N = 12
  const known = knownCalendar(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-23', '2026-10-26'], '2026-10-20', idxOf, N)
  it('days before the start and days without page rows are unknown', () => {
    expect([...known]).toEqual([0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0])   // 16..27 Oct: 19 Oct is before the start, 22 Oct is a gap, 24 / 25 Oct no rows
  })
  it('stockStatus: known days default to out, stocked days to in, the rest unknown', () => {
    const s = stockStatus(known, [idxOf('2026-10-20'), idxOf('2026-10-23'), idxOf('2026-10-19'), 99, -3])
    expect([...s]).toEqual([-1, -1, -1, -1, 1, 0, -1, 1, -1, -1, 0, -1])   // 19 Oct (before start) and out-of-range indices are ignored
    expect(STOCK_UNKNOWN).toBe(-1)
    expect([...stockStatus(known, null)].filter(v => v === 1)).toHaveLength(0)
  })
})
describe('dayTypes with unknown days', () => {
  const N = 8
  //            0  1  2  3  4  5  6  7
  const daily = Float32Array.from([2, 0, 3, 0, 0, 4, 0, 1])
  const ins = Int8Array.from([-1, -1, -1, 1, 0, 0, -1, 1])
  const t = dayTypes(daily, ins, 0, N)
  it('unknown day with a sale counts as in stock (eligible), never as out of stock', () => {
    expect(t.elig[0]).toBe(1); expect(t.zero[0]).toBe(0); expect(t.swo[0]).toBe(0); expect(t.unk[0]).toBe(1); expect(t.stocked[0]).toBe(0)
  })
  it('unknown day without a sale is left out: not eligible, not zero-demand, not out of stock', () => {
    expect(t.elig[1]).toBe(0); expect(t.zero[1]).toBe(0); expect(t.swo[1]).toBe(0); expect(t.unk[1]).toBe(1)
  })
  it('known days behave as before', () => {
    expect([t.elig[3], t.zero[3], t.stocked[3]]).toEqual([1, 0, 1])            // known in stock, no sale: counts as a zero-demand day
    expect([t.elig[4], t.zero[4], t.swo[4]]).toEqual([0, 1, 0])               // known out, no sale
    expect([t.elig[5], t.zero[5], t.swo[5]]).toEqual([1, 1, 1])               // sold while known out of stock
  })
  it('no sold-while-out-of-stock is inferred on unknown days', () => { expect(t.swo[0]).toBe(0); expect(t.swo[2]).toBe(0); expect(t.swo[6]).toBe(0) })
  it('rate days = known in-stock days + unknown days with a sale (sale days of the unknown past, zero days of the unknown past are dropped)', () => {
    const none = new Uint8Array(N)
    expect(rateDayIdx(t.elig, none, 0, N)).toEqual([0, 2, 3, 5, 7])
    // rate over those days = (2 + 3 + 0 + 4 + 1) / 5, NOT / 8 (unknown zero-sale days 1 and 6 are not zero demand)
    const r = rateDayIdx(t.elig, none, 0, N).map(i => daily[i]); expect(r.reduce((a, b) => a + b, 0) / r.length).toBeCloseTo(2, 6)
  })
  it('stockDayCounts counts known days only', () => {
    expect(stockDayCounts(t, 0, N, 0)).toEqual({ ins: 2, oos: 2, known: 4, unknown: 4 })
    expect(stockDayCounts(t, 4, N, 0)).toEqual({ ins: 1, oos: 2, known: 3, unknown: 1 })
  })
  it('labels: unknown day without a sale is "nodata"', () => {
    const sale = new Uint8Array(N)
    expect(dayLabel(1, t, sale)).toBe('nodata'); expect(dayLabel(0, t, sale)).toBe('instock'); expect(dayLabel(4, t, sale)).toBe('oos'); expect(dayLabel(5, t, sale)).toBe('soldOos')
  })
  it('window stats, push baselines and product-in-stock only see eligible days', () => {
    const none = new Uint8Array(N)
    const w = winStats(daily, t.elig, none, 0, N, 4, 3)
    expect(w.map(x => x.e)).toEqual([5, 3])        // windows of 4 days with >= 3 eligible days
    const w5 = w.find(x => x.e === 3); expect(w5.rate).toBeCloseTo((2 + 3 + 0) / 3, 6)      // days 0..3: eligible 0, 2, 3 (1 is unknown, no sale)
    expect([...productInStock([{ elig: t.elig }], N)]).toEqual([...t.elig])
    expect(pushUplift({ daily, elig: new Uint8Array(N), isSale: none, ad: new Float32Array(N), from: 0, to: N })).toBe(null)
  })
  it('demandAcc rate = units / eligible days (unknown zero-sale days are not in the denominator)', () => {
    const acc = demandAcc([{ daily, elig: t.elig }], N, { a0: 0, a1: N, b0: 0, b1: N }, { minShare: 0, minDaysFloor: 1 })
    expect(acc.all.T).toBeCloseTo(10 / 5, 6)
  })
  it('legacy: no stock array = every day known out of stock', () => {
    const x = dayTypes(daily, undefined, 0, N); expect([...x.zero].every(v => v === 1)).toBe(true); expect(x.unk.some(Boolean)).toBe(false)
  })
})

const root = path.resolve(import.meta.dirname || '.', '../../api/data/demand')
const sumPath = path.join(root, 'summary.json.gz')
const S = fs.existsSync(sumPath) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(sumPath))) : null
describe.skipIf(!(S && S.stockHistoryStart))('real payload: stock history contract', () => {
  it('stockHistoryStart / gap days / data-from', () => {
    expect(S.stockHistoryStart).toBe('2026-10-20'); expect(S.stockDataFrom).toBe(S.stockHistoryStart)
    expect(S.stockGapDays).toEqual(expect.arrayContaining(['2026-11-29', '2026-11-30']))
    for (const d of S.stockGapDays) expect(d >= S.stockHistoryStart).toBe(true)
  })
  it('Trends "Days in stock" uses only known days', () => {
    const known = 90 - [...Array(90)].filter((_, i) => { const d = new Date(Date.parse(S.asOf) - i * 864e5).toISOString().slice(0, 10); return d < S.stockHistoryStart || S.stockGapDays.includes(d) }).length
    expect(S.growth.stockKnownDays90).toBe(known)
    expect(S.growth.inStockDaysShare90).toBeGreaterThanOrEqual(0); expect(S.growth.inStockDaysShare90).toBeLessThanOrEqual(1)
  })
  it('per-SKU counts: in-stock + out-of-stock days = known days, never more than the known days', () => {
    for (const s of S.skus) { expect(s.inStockDays90 + s.oosDays90).toBe(s.stockKnownDays90); expect(s.stockKnownDays90).toBeLessThanOrEqual(S.growth.stockKnownDays90) }
  })
  it('history weeks: nothing is out of stock before the start; unkDays marks the unknown days', () => {
    const dir = path.join(root, 'history'); const files = fs.readdirSync(dir).slice(0, 40)
    let early = 0
    for (const f of files) {
      const h = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))))
      for (const w of h.weeks) {
        expect(w.unkDays).toBeGreaterThanOrEqual(0); expect(w.unkDays).toBeLessThanOrEqual(7)
        if (w.w < '2026-10-13') { early++; expect(w.unkDays).toBe(7); expect(w.oosDays).toBe(0); expect(w.inStockDays).toBe(0); expect(w.soldWhileOos).toBe(0) }
        expect(w.oosDays + w.unkDays).toBeLessThanOrEqual(7)
      }
    }
    expect(early).toBeGreaterThan(0)
  })
  it('the gap days 29 Nov (Sunday) and 30 Nov (Monday) are unknown: one day in each of the two weeks', () => {
    const dir = path.join(root, 'history'); let seen = 0
    for (const f of fs.readdirSync(dir).slice(0, 10)) {
      const h = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))))
      for (const w of h.weeks) if (w.w === '2026-11-23' || w.w === '2026-11-30') { seen++; expect(w.unkDays).toBe(1) }
    }
    expect(seen).toBeGreaterThan(0)
  })
})

// r10: unknown-day rule by number of KNOWN in-stock days (KNOWN_DAYS_MIN = 45)
describe('r10 unknown-day rule', () => {
  it('threshold is 45 known in-stock days; mode picks the unknown-day rule', () => {
    expect(KNOWN_DAYS_MIN).toBe(45)
    expect(stockMode(45)).toBe('known'); expect(stockMode(44)).toBe('legacy'); expect(stockMode(0)).toBe('legacy')
    expect(unknownRule('known')).toBe('drop'); expect(unknownRule('legacy')).toBe('in')
  })
  it('knownInStockDays counts only known stocked days in the range', () => {
    const ins = Int8Array.from([-1, -1, 1, 1, 0, 1, -1, 1])
    expect(knownInStockDays(ins, 0, 8)).toBe(4); expect(knownInStockDays(ins, 3, 6)).toBe(2); expect(knownInStockDays(null, 0, 8)).toBe(0)
  })
  //            0   1   2  3  4   5  6   7
  const ins = Int8Array.from([-1, -1, 1, 1, 0, 1, -1, 1])
  const daily = Float32Array.from([0, 6, 2, 0, 0, 4, 0, 0])   // day 1 is an unknown day WITH a sale (6 units), day 0 / 6 unknown without
  it('known mode (drop): unknown days never count, a sale on an unknown day is ignored too', () => {
    const t = dayTypes(daily, ins, 0, 8, { unknown: unknownRule('known') })
    expect([...t.elig]).toEqual([0, 0, 1, 1, 0, 1, 0, 1])
    const idx = rateDayIdx(t.elig, new Uint8Array(8), t.startIdx, 8)
    expect(mean(idx.map(i => daily[i]))).toBeCloseTo(6 / 4, 6)   // 6 units over the 4 known in-stock days
    expect([...t.swo].some(Boolean)).toBe(false)
  })
  it('legacy mode (in): unknown days count as in-stock zero-demand days; no sold-while-out-of-stock / lost sales on unknown days', () => {
    const t = dayTypes(daily, ins, 0, 8, { unknown: unknownRule('legacy') })
    expect([...t.elig]).toEqual([1, 1, 1, 1, 0, 1, 1, 1])
    const idx = rateDayIdx(t.elig, new Uint8Array(8), t.startIdx, 8)
    expect(mean(idx.map(i => daily[i]))).toBeCloseTo(12 / 7, 6)   // 12 units over 7 days (the 3 unknown days included)
    expect([...t.swo].some(Boolean)).toBe(false); expect([...t.zero]).toEqual([0, 0, 0, 0, 1, 0, 0, 0])
  })
  it('sigma and rate come from exactly the same days (both read rateDayIdx of elig)', () => {
    for (const unknown of ['drop', 'in']) {
      const t = dayTypes(daily, ins, 0, 8, { unknown })
      const idx = rateDayIdx(t.elig, new Uint8Array(8), t.startIdx, 8), vals = idx.map(i => daily[i])
      expect(vals.length).toBe(unknown === 'drop' ? 4 : 7)
      expect(std(vals)).toBeGreaterThan(0)
    }
  })
  it('default stays the r9 rule (an unknown day counts only with a sale)', () => {
    expect([...dayTypes(daily, ins, 0, 8).elig]).toEqual([0, 1, 1, 1, 0, 1, 0, 1])
  })
})
describe('r10 look-back windows keep unknown days as in-stock days', () => {
  // 20 days all unknown (before the stock history); last year's window is entirely there
  const N = 20, ins = new Int8Array(N).fill(STOCK_UNKNOWN), daily = new Float32Array(N).fill(1)
  it('known mode (drop) would empty an all-unknown window, legacy / look-back mode (in) keeps it with zero-demand days', () => {
    const drop = dayTypes(daily, ins, 0, N, { unknown: 'drop' }), inn = dayTypes(daily, ins, 0, N, { unknown: 'in' })
    expect(drop.elig.some(Boolean)).toBe(false)
    expect(inn.elig.every(Boolean)).toBe(true)
    const W = { a0: 10, a1: 20, b0: 0, b1: 10 }
    expect(demandAcc([{ daily, elig: drop.elig }], N, W).all.L).toBe(0)
    expect(demandAcc([{ daily, elig: inn.elig }], N, W).all.L).toBeCloseTo(1, 6)
  })
})
describe('r10 sanity flags', () => {
  it('flags order qty > 5x the reference and forecast / now rate > 3x Normal; never flags small quantities or ratios without Normal', () => {
    expect(FLAG_RULE).toMatchObject({ qtyMult: 5, rateMult: 3 })
    expect(sanityFlags({ orderQty: 2518, refQty: 9, now: 0.87, normal: 1.03, forecast: 0.94 })).toEqual(['qty'])
    expect(sanityFlags({ orderQty: 45, refQty: 8, now: 1, normal: 1, forecast: 1 })).toEqual(['qty'])   // 45 > 5 x 8 and >= 20 units
    expect(sanityFlags({ orderQty: 45, refQty: 9, now: 1, normal: 1, forecast: 1 })).toEqual([])      // exactly 5x is not above
    expect(sanityFlags({ orderQty: 10, refQty: 0, now: 1, normal: 1, forecast: 1 })).toEqual([])           // below minQty
    expect(sanityFlags({ orderQty: 100, refQty: null, now: 1, normal: 1, forecast: 1 })).toEqual([])        // no reference supplied
    expect(sanityFlags({ orderQty: 0, refQty: 0, now: 4, normal: 1, forecast: 1 })).toEqual(['rate'])
    expect(sanityFlags({ orderQty: 0, refQty: 0, now: 3, normal: 1, forecast: 3 })).toEqual([])              // exactly 3x is not above
    expect(sanityFlags({ orderQty: 0, refQty: 0, now: 5, normal: 0, forecast: 5 })).toEqual([])              // no Normal rate: no ratio
  })
})
