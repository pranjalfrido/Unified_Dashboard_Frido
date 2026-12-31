// @vitest-environment jsdom
// r17 follow-ups: one "below normal" basis, 1 yr+ cover, half-z safety at Best, Investigate >= 5/day, stale-value / stale-chunk safety.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import ProductPanel from './ui/ProductPanel.jsx'
import { defaultControls, planAll, safetyStock, orderBreakdown, coverText, daysText, coverDaysText, BEST_Z_FACTOR } from './plan.js'
import { rollupProducts, summaryKpis, supplyDemandLists } from './product.js'
import { supplyDemandView, supplyDemandTarget } from './choiceRates.js'
import { withChoice, defaultChoice, cleanChoice, loadChoice, resolveSkuRate } from './rateChoice.js'
import { investigateRule, INVESTIGATE_RULE, isInvestigate } from './investigate.js'
import { reloadOnceForChunk, isChunkError } from '../lazyRetry.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null; document.body.innerHTML = '' })

describe('r17 item 1: below normal = Now vs Normal everywhere', () => {
  const plan = planAll(S, defaultControls(), TODAY)
  it('Supply vs demand demand-limited rupees equal Summary > Why sales are below normal (demand)', () => {
    const k = summaryKpis(plan, rollupProducts(plan, S), S, TODAY)
    for (const method of ['forecast', 'best']) {
      const choice = { ...defaultChoice(), method, window: 7 }
      const v = supplyDemandView(supplyDemandLists(plan.rows, S), S, plan, choice)
      const sum = v.demand.reduce((a, r) => a + r.gapRs, 0)
      expect(sum).toBeCloseTo(k.whyBelowNormal.demand, 4)
      for (const r of v.demand) expect(r.target).toBeCloseTo(S.skus.find(s => s.sku === r.sku).rates.normal, 6)
    }
  })
  it('a typed custom rate or the Best window does not change the comparison', () => {
    const sk = S.skus.find(s => s.why === 'demand') || S.skus[0]
    const a = supplyDemandTarget(sk, { ...defaultChoice(), method: 'best', window: 7 }), b = supplyDemandTarget(sk, { ...defaultChoice(), custom: { product: {}, sku: { [sk.sku]: 99 } } })
    expect(a.rate).toBe(sk.rates.normal); expect(b.rate).toBe(sk.rates.normal); expect(b.custom).toBe(false)
  })
})

describe('r17 item 2: cover above a year shows 1 yr+', () => {
  it('coverText / coverDaysText / daysText', () => {
    expect(coverText({ coverDays: 15400, stock: 5 })).toBe('1 yr+')
    expect(coverText({ coverDays: 366 })).toBe('1 yr+')
    expect(coverText({ coverDays: 365 })).toBe('365 d')
    expect(coverText({ coverDays: 12.4 })).toBe('12 d')
    expect(coverText({ coverDays: Infinity })).toBe('1 yr+')
    expect(coverText({ coverDays: null, stock: 0 })).toBe('–')
    expect(coverDaysText(400)).toBe('1 yr+'); expect(coverDaysText(null)).toBe('–')
    expect(daysText(900)).toBe('1 yr+'); expect(daysText(30)).toBe('30 days')
  })
})

describe('r17 item 4: Best planning uses half z; Investigate needs Best >= 5/day', () => {
  it('safetyStock halves z only', () => {
    const base = { rate: 10, sigma: 40, lt: 30, abc: 'A', source: 'Domestic', floorTable: { Domestic: 0, Import: 0, 'In-house': 0 } }
    const full = safetyStock(base), half = safetyStock({ ...base, halfZ: true })
    expect(half.units).toBeCloseTo(full.units * BEST_Z_FACTOR, 6); expect(half.halfZ).toBe(true)
    const withFloor = safetyStock({ ...base, halfZ: true, floorTable: { Domestic: 100 } })
    expect(withFloor.units).toBe(1000)   // the floor days are untouched
  })
  it('only a Best planning rate gets halfZ, and Why order says so', () => {
    const f = planAll(S, defaultControls(), TODAY), b = planAll(S, withChoice(defaultControls(), { ...defaultChoice(), method: 'best', window: 30 }), TODAY)
    expect(f.rows.some(r => r.safetyHalfZ)).toBe(false)
    const rb = b.rows.filter(r => r.safetyHalfZ)
    expect(rb.length).toBeGreaterThan(0)
    expect(orderBreakdown(rb[0]).lines.find(l => l.key === 'safety').label).toMatch(/half z/i)
    expect(orderBreakdown(f.rows[0]).lines.find(l => l.key === 'safety')?.label ?? 'Safety stock').toBe('Safety stock')
  })
  it('Investigate floor is 5 units/day on Best 30-day, also for payloads built with the old rule', () => {
    expect(INVESTIGATE_RULE.minBest).toBe(5)
    expect(investigateRule(4.9, 0, 30, false)).toBe(false); expect(investigateRule(5, 0, 30, false)).toBe(true)
    expect(isInvestigate({ investigate: true, rates: { best: 3, now: 0 } })).toBe(false)
    expect(isInvestigate({ investigate: true, rates: { best: 8, now: 0 } })).toBe(true)
  })
})

describe('r17 item 5: stale values and stale chunks never crash', () => {
  it('unknown saved choice falls back to Forecast / 30 d', () => {
    expect(cleanChoice({ method: 'peak', window: 99, excludeSale: 'yes', custom: { product: { a: 'x', b: 5 }, sku: null } })).toEqual({ method: 'forecast', window: 30, excludeSale: false, custom: { product: { b: 5 }, sku: {} } })
    expect(cleanChoice('junk')).toEqual(defaultChoice())
    const store = { v: JSON.stringify({ date: '2026-12-31', choice: { method: 'peak', window: 12 } }), getItem() { return this.v }, setItem() {}, removeItem() {} }
    const c = loadChoice('2026-12-31', '?rm=peak&bw=99', store)
    expect(c.method).toBe('forecast'); expect(c.window).toBe(30)
    expect(loadChoice('2026-12-31', '', store).method).toBe('forecast')
  })
  it('resolver: unknown method or missing rates give a number, never throw', () => {
    const r = resolveSkuRate({ sku: 'X' }, { method: 'peak', window: 30 }); expect(r.type).toBe('forecast'); expect(r.rate).toBe(0)
    expect(resolveSkuRate({ sku: 'X', rates: { normal: 4 } }, { method: 'best' }).rate).toBe(4)
    expect(resolveSkuRate(null, null).rate).toBe(0)
  })
  it('product page opens with a stale method and with SKUs that have no rates', async () => {
    const stale = withChoice(defaultControls(), { ...defaultChoice(), method: 'peak' })
    const sum = { ...S, skus: S.skus.map((s, i) => (i % 3 === 0 ? { ...s, rates: undefined } : s)) }
    const plan = planAll(sum, { ...stale, method: 'peak' }, TODAY)
    expect(plan.rows.every(r => Number.isFinite(r.rate))).toBe(true)
    const products = rollupProducts(plan, sum)
    const p = products[0]
    const d = { summary: sum, plan, products, controls: stale, today: TODAY, tab: 'planner', openKey: p.key, closeProduct: vi.fn(), loadHistory: () => Promise.resolve({ weeks: [] }), setProductOverride: vi.fn(), setSkuOverride: vi.fn(), setRateChoice: vi.fn(), rateChoice: cleanChoice({ method: 'peak' }), openProduct: vi.fn(), setControls: vi.fn() }
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
    expect(() => act(() => root.render(createElement(ProductPanel, { d, phone: true })))).not.toThrow()
    await act(async () => { await new Promise(r => setTimeout(r, 60)) })
    expect(document.querySelector('.dp-pp')).toBeTruthy()
  })
  it('chunk failure reloads once, then lets the error show', () => {
    const store = (() => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v } } })()
    const reload = vi.fn()
    expect(reloadOnceForChunk(store, reload, 1000000)).toBe(true); expect(reload).toHaveBeenCalledTimes(1)
    expect(reloadOnceForChunk(store, reload, 1000000 + 30000)).toBe(false); expect(reload).toHaveBeenCalledTimes(1)
    expect(reloadOnceForChunk(store, reload, 1000000 + 61000)).toBe(true); expect(reload).toHaveBeenCalledTimes(2)
    for (const m of ["Cannot read properties of undefined (reading 'default')", 'Failed to fetch dynamically imported module: https://x/assets/a.js', 'error loading dynamically imported module']) expect(isChunkError(new Error(m))).toBe(true)
    expect(isChunkError(new Error('x is not a function'))).toBe(false)
  })
})
