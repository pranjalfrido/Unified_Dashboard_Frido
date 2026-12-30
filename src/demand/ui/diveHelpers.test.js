import { describe, it, expect } from 'vitest'
import { heatColor, buildHistorySeries, niceMax, axisTicks, whatIfs, airShip, growthText, demoHistory, splitShares, categoryYoy } from './diveHelpers.js'
import { defaultControls, planSku } from '../plan.js'
import { fixtureSummary, fixtureToday } from '../fixtures.js'
import { effectText, evaluateProduct, skusOf } from './variantUi.jsx'

describe('heatColor', () => {
  it('goes darker as the index rises and flips text to white', () => {
    const lum = c => c.bg.match(/\d+/g).map(Number).reduce((a, b) => a + b, 0)
    expect(lum(heatColor(0.6))).toBeGreaterThan(lum(heatColor(1.0)))
    expect(lum(heatColor(1.0))).toBeGreaterThan(lum(heatColor(1.6)))
    expect(heatColor(0.7).fg).toBe('#1d2520')
    expect(heatColor(1.64).fg).toBe('#ffffff')
  })
  it('handles missing values and clamps', () => {
    expect(heatColor(null).bg).toBe('#f6f7f6')
    expect(heatColor(9).bg).toBe(heatColor(1.7).bg)
    expect(heatColor(-1).bg).toBe(heatColor(0.5).bg)
  })
})

describe('buildHistorySeries', () => {
  const weeks = [{ w: '2026-11-02', units: 50, oosDays: 0 }, { w: '2026-11-09', units: 5, oosDays: 6 }, { w: '2026-11-16', units: 40, oosDays: 3 }]
  it('marks out-of-stock weeks (4+ zero-stock days) and adds 13 forecast weeks', () => {
    const s = buildHistorySeries(weeks, { forecast: 9, low: 7, high: 11 })
    expect(s.bars.map(b => b.oos)).toEqual([false, true, false])
    expect(s.fc).toHaveLength(13)
    expect(s.fc[0].w).toBe('2026-11-23')
    expect(s.fc[0].mid).toBe(63); expect(s.fc[0].low).toBe(49); expect(s.fc[0].high).toBe(77)
    expect(s.max).toBeGreaterThanOrEqual(77)
  })
  it('handles empty history', () => {
    const s = buildHistorySeries([], { forecast: 3 })
    expect(s.bars).toEqual([]); expect(s.fc).toEqual([]); expect(s.max).toBe(1)
  })
  it('niceMax and ticks', () => {
    expect(niceMax(77)).toBe(100); expect(niceMax(130)).toBe(200); expect(niceMax(0)).toBe(1)
    expect(axisTicks(weeks, 5).length).toBeGreaterThan(0)
  })
})

describe('what-ifs wiring', () => {
  const sku = fixtureSummary.skus.find(s => s.sku === 'VAJRA-GC-BLK')
  const controls = defaultControls()
  it('Best rate orders at least as much as Normal, longer lead time orders more', () => {
    const w = whatIfs(sku, controls, fixtureToday)
    expect(w.base).toBe(planSku(sku, controls, fixtureToday).orderQty)
    expect(w.best).toBeGreaterThanOrEqual(w.normal)
    expect(w.longLt).toBeGreaterThanOrEqual(w.base)
    expect(w.longLtDays).toBeGreaterThan(sku.lt)
  })
  it('air-ship covers the gap days only, capped at 15 days', () => {
    expect(airShip({ gapDays: 0, rate: 5, asp: 100 })).toEqual({ units: 0, days: 0, saves: 0 })
    const a = airShip({ gapDays: 40, forecastRate: 9, asp: 1000 })
    expect(a.days).toBe(15); expect(a.units).toBe(135); expect(a.saves).toBe(135000)
  })
})

describe('misc helpers', () => {
  it('growthText', () => { expect(growthText(0.41)).toBe('+41%'); expect(growthText(-0.62)).toBe('−62%'); expect(growthText(null)).toBe('–') })
  it('demoHistory gives weekly series; splitShares sorts', () => {
    const h = demoHistory(fixtureSummary.skus[0].product, fixtureSummary, fixtureToday)
    expect(h.weeks.length).toBe(110)
    expect(splitShares({ a: 1, b: 3 })[0]).toMatchObject({ k: 'b', pct: 0.75 })
  })
  it('categoryYoy weights by revenue', () => { expect(Object.keys(categoryYoy(fixtureSummary)).length).toBeGreaterThan(2) })
})

describe('variant evaluation wiring', () => {
  const key = fixtureSummary.skus.find(s => s.sku === 'KNEE-BLK-M').product
  const skus = skusOf(fixtureSummary, key)
  it('CM2 never goes below zero whatever the floor slider says; manual price below the floor is lifted', () => {
    for (const cm1Floor of [0, 0.25, 0.5]) {
      const ev = evaluateProduct(skus, { cm1Floor, switchShare: 0.25, elasticity: null, pricesBySku: {} })
      for (const r of ev.rows) if (r.cm2After != null) expect(r.cm2After).toBeGreaterThanOrEqual(0)
    }
    const ev = evaluateProduct(skus, { cm1Floor: 0.25, switchShare: 0.25, elasticity: null, pricesBySku: { 'KNEE-BEI-M': 1 } })
    const r = ev.rows.find(x => x.sku === 'KNEE-BEI-M')
    expect(r.newPrice).toBeGreaterThan(1)
    expect(r.cm1PctAfter).toBeGreaterThanOrEqual(0.25 - 1e-9)
  })
  it('a higher floor never lowers a price further', () => {
    const lo = evaluateProduct(skus, { cm1Floor: 0.1, switchShare: 0.25, elasticity: null, pricesBySku: {} }).rows.find(x => x.sku === 'KNEE-BEI-M')
    const hi = evaluateProduct(skus, { cm1Floor: 0.4, switchShare: 0.25, elasticity: null, pricesBySku: {} }).rows.find(x => x.sku === 'KNEE-BEI-M')
    expect(hi.newPrice).toBeGreaterThanOrEqual(lo.newPrice)
  })
  it('effectText shows the below-floor rule verbatim', () => {
    expect(effectText({ belowFloor: true, role: 'slow' })).toBe('Below floor: liquidate via B2B or marketplace deal')
  })
})
