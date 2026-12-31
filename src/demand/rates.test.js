import { describe, it, expect } from 'vitest'
import {
  typeDay, typeDays, trimmedMean, percentile, nowRate, normalRate, bestRate, bestWindow, seasonalityIndex, trendOf, trendFactor, forecastRate,
  planningRate, coefVar, xyzClass, abcClasses, lifecycleOf, whyBelowNormal, stdDev,
} from './rates.js'
import { addDays } from './plan.js'

const mkDays = (n, f, start = '2026-01-01') => Array.from({ length: n }, (_, i) => ({ date: addDays(start, i), ...f(i) }))

describe('day typing', () => {
  it('zero stock and no orders = oos (excluded)', () => expect(typeDay({ stock: 0, units: 0 })).toBe('oos'))
  it('zero stock but orders = sold while out of stock (counts as demand)', () => expect(typeDay({ stock: 0, units: 3 })).toBe('soldOos'))
  it('sale-event day = sale (excluded from Normal and Best)', () => expect(typeDay({ stock: 10, units: 9, isSaleDay: true })).toBe('sale'))
  it('normal day', () => expect(typeDay({ stock: 10, units: 2 })).toBe('instock'))
  it('typeDays maps a series', () => expect(typeDays([{ stock: 0, units: 0 }, { stock: 5, units: 1 }]).map(d => d.type)).toEqual(['oos', 'instock']))
})

describe('stats helpers', () => {
  it('trimmed mean removes top and bottom 10%', () => {
    const v = [1, 5, 5, 5, 5, 5, 5, 5, 5, 100]
    expect(trimmedMean(v, 0.1)).toBe(5)
  })
  it('percentile interpolates', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.8)).toBeCloseTo(4.2)
    expect(percentile([10], 0.8)).toBe(10)
    expect(percentile([], 0.8)).toBe(0)
  })
  it('stdDev', () => expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 2))
})

describe('Now / Normal / Best', () => {
  it('Now = average of last 30 in-stock days, skipping out-of-stock days', () => {
    const days = mkDays(60, i => (i < 30 ? { stock: 5, units: 1 } : i % 2 ? { stock: 0, units: 0 } : { stock: 5, units: 6 }))
    // last 30 in-stock days: 15 days with 6 from the second block + the last 15 days with 1 -> window skips oos days
    const usable = days.filter(d => !(d.stock === 0 && d.units === 0)).slice(-30)
    expect(nowRate(days)).toBeCloseTo(usable.reduce((a, d) => a + d.units, 0) / 30)
  })
  it('Normal excludes sale days and trims spikes', () => {
    const days = mkDays(100, i => ({ stock: 9, units: 5, isSaleDay: i >= 90 }))
    days[10].units = 300 // spike
    days[11].units = 0
    expect(normalRate(days)).toBeCloseTo(5, 5)
  })
  it('Normal counts days sold while out of stock', () => {
    const days = mkDays(20, i => (i % 2 ? { stock: 0, units: 4 } : { stock: 9, units: 4 }))
    expect(normalRate(days, { normalDays: 90, trimPct: 0 })).toBe(4)
  })
  it('Best 30-day = highest qualifying 30-day window (units / in-stock days)', () => {
    const days = mkDays(60, i => ({ stock: 9, units: i < 30 ? 2 : 10 }))
    const b = bestRate(days)
    expect(b.rate).toBeCloseTo(10, 5); expect(b.start).toBe(days[30].date); expect(b.days).toBe(30)
  })
  it('a window needs enough in-stock days; out-of-stock days do not dilute the rate', () => {
    const days = mkDays(30, i => (i < 12 ? { stock: 0, units: 0 } : { stock: 9, units: 6 }))
    expect(bestWindow(days, 30).rate).toBe(0)   // 18 in-stock days < 20: not qualifying
    const d2 = mkDays(30, i => (i < 6 ? { stock: 0, units: 0 } : { stock: 9, units: 6 }))
    expect(bestWindow(d2, 30).rate).toBeCloseTo(6, 5)   // 24 in-stock days: units 144 / 24
  })
  it('Best respects the 365 day lookback', () => {
    const days = mkDays(500, i => ({ stock: 9, units: i < 100 ? 50 : 3 }))
    expect(bestRate(days).rate).toBeCloseTo(3, 5)
  })
  it('bestWindow returns the single best 7/15/30 day window with dates', () => {
    const days = mkDays(40, i => ({ stock: 9, units: i >= 20 && i < 27 ? 12 : 1 }))
    const w = bestWindow(days, 7)
    expect(w.rate).toBe(12); expect(w.start).toBe(days[20].date); expect(w.end).toBe(days[26].date)
    expect(bestWindow(days, 30).rate).toBeLessThan(12)
  })
})

describe('seasonality, trend, forecast', () => {
  it('index averages years per month and normalises to mean 1.00', () => {
    const rows = []
    for (const y of [2025, 2026]) for (let m = 1; m <= 12; m++) rows.push({ year: y, month: m, rate: m === 12 ? 20 : 10 })
    const idx = seasonalityIndex(rows)
    expect(idx).toHaveLength(12)
    expect(idx.reduce((a, b) => a + b, 0) / 12).toBeCloseTo(1)
    expect(idx[11]).toBeGreaterThan(idx[0])
  })
  it('empty history = flat 1.00', () => expect(seasonalityIndex([])).toEqual(Array(12).fill(1)))
  it('trend is damped and capped', () => {
    expect(trendOf(4.1, 7.6)).toBeCloseTo(-0.4605, 3)
    expect(trendFactor(0.06)).toBeCloseTo(1.03)
    expect(trendFactor(5)).toBe(1.6); expect(trendFactor(-5)).toBe(0.6)
  })
  it('forecast = normal x season x damped trend, with a range', () => {
    const f = forecastRate({ normal: 7.6, seasonIdx: 1.12, trend: 0.06, sigma: 3 })
    expect(f.rate).toBeCloseTo(7.6 * 1.12 * 1.03)
    expect(f.low).toBeLessThan(f.rate); expect(f.high).toBeGreaterThan(f.rate)
  })
})

describe('planning rate by method', () => {
  const sku = { rates: { now: 4.1, normal: 7.6, best: 9.8, forecast: 9.0 } }
  it.each([['forecast', 9.0], ['now', 4.1], ['normal', 7.6], ['best', 9.8]])('%s', (m, v) => expect(planningRate(sku, m)).toBe(v))
  it('custom uses the typed number (and falls back to forecast when blank)', () => {
    expect(planningRate(sku, 'custom', 12)).toBe(12)
    expect(planningRate(sku, 'custom', null)).toBe(9.0)
    expect(planningRate(sku, 'custom', -3)).toBe(0)
  })
})

describe('ABC / XYZ / lifecycle', () => {
  it('ABC: top 80% revenue = A, next 15% = B, last 5% = C', () => {
    const c = abcClasses([{ id: 'a', rev: 70 }, { id: 'b', rev: 15 }, { id: 'c', rev: 8 }, { id: 'd', rev: 5 }, { id: 'e', rev: 2 }])
    expect(c).toEqual({ a: 'A', b: 'A', c: 'B', d: 'B', e: 'C' })
  })
  it('ABC: zero revenue is C', () => expect(abcClasses([{ id: 'x', rev: 0 }]).x).toBe('C'))
  it('XYZ: CV < 0.5 X, 0.5-1 Y, > 1 Z', () => {
    expect(xyzClass(0.3)).toBe('X'); expect(xyzClass(0.5)).toBe('Y'); expect(xyzClass(1)).toBe('Y'); expect(xyzClass(1.4)).toBe('Z')
    expect(coefVar([10, 10, 10])).toBe(0)
  })
  const base = { daysSinceFirstSale: 400, now: 10, normal: 10, yoy: 0.05, abc: 'A', stock: 100, lastSaleDays: 1 }
  it('Stable / New / Dormant', () => {
    expect(lifecycleOf(base)).toBe('Stable')
    expect(lifecycleOf({ ...base, daysSinceFirstSale: 40 })).toBe('New')
    expect(lifecycleOf({ ...base, lastSaleDays: 120 })).toBe('Dormant')
    expect(lifecycleOf({ ...base, normal: 0 })).toBe('Dormant')
  })
  it('Fallen star: strong (A/B), in stock, 40%+ below normal', () => {
    expect(lifecycleOf({ ...base, now: 5.9 })).toBe('Fallen star')
    expect(lifecycleOf({ ...base, now: 6.1 })).not.toBe('Fallen star')
    expect(lifecycleOf({ ...base, now: 2, abc: 'C' })).not.toBe('Fallen star')
    expect(lifecycleOf({ ...base, now: 2, stock: 0 })).not.toBe('Fallen star')
  })
  it('Growing / Declining / Seasonal', () => {
    expect(lifecycleOf({ ...base, yoy: 0.4 })).toBe('Growing')
    expect(lifecycleOf({ ...base, yoy: -0.3, now: 9 })).toBe('Declining')
    expect(lifecycleOf({ ...base, seasonAmp: 0.6 })).toBe('Seasonal')
  })
})

describe('why below normal', () => {
  it('supply, demand, both, none', () => {
    expect(whyBelowNormal({ now: 8, normal: 8, stock: 0 })).toBe('supply')
    expect(whyBelowNormal({ now: 3, normal: 8, stock: 500 })).toBe('demand')
    expect(whyBelowNormal({ now: 3, normal: 8, stock: 20 })).toBe('both')
    expect(whyBelowNormal({ now: 8, normal: 8, stock: 500 })).toBe(null)
  })
})
