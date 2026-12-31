// r15 (U15b): Supply vs demand, Variant balance, Slow & dead and Marketing follow the ONE shared rate choice (Forecast / Best window / Custom).
import { describe, it, expect } from 'vitest'
import { fixtureSummary, fixtureToday as TODAY } from './fixtures.js'
import { defaultControls, planAll } from './plan.js'
import { defaultChoice, withChoice, resolveSkuRate } from './rateChoice.js'
import { planningSummary, supplyDemandRow, supplyDemandView, supplyDemandTarget } from './choiceRates.js'
import { supplyDemandLists } from './product.js'
import { variantProductList } from './variantProducts.js'
import { slowDeadRollup } from './slowdead.js'
import { marketingRows, monthFromKey, baseRateOf } from './marketing.js'
import { BEST_INFO } from './rateChoice.js'
import { INFO2, SD_INFO } from './ui/infoText2.js'
import { KPI_INFO } from './ui/infoText.js'
import { MK_INFO } from './ui/marketingInfo.js'

const win = (rate, d) => ({ rate, start: '2026-10-01', end: '2026-10-07', days: d })
const S = { ...fixtureSummary, skus: fixtureSummary.skus.map(s => ({ ...s, bestW: { d7: win(s.rates.normal * 2.0, 6), d15: win(s.rates.normal * 1.7, 12), d30: win(s.rates.normal * 1.4, 25) }, bestWx: null })) }
const plan = c => planAll(S, c, TODAY)
const ctl = patch => withChoice(defaultControls(), { ...defaultChoice(), ...patch })
const ch = patch => ({ ...defaultChoice(), ...patch })
const month = monthFromKey('2027-01')

describe('Supply vs demand follows the choice', () => {
  const sk = S.skus.find(s => s.rates.normal > 1 && s.rates.now > 0)
  it('compares Now with Best at the SELECTED window whatever the planning method is', () => {
    const r7 = supplyDemandRow(sk, ch({ window: 7 }), { summary: S }), r30 = supplyDemandRow(sk, ch({ window: 30 }), { summary: S })
    expect(r7.target).toBeCloseTo(sk.rates.normal * 2.0); expect(r30.target).toBeCloseTo(sk.rates.normal * 1.4)
    expect(r7.targetType).toBe('best'); expect(r7.targetWindow.size).toBe(7)
    // Forecast / Now / Normal / Best planning methods give the same comparison
    for (const method of ['forecast', 'now', 'normal', 'best']) expect(supplyDemandRow(sk, ch({ method, window: 15 }), { summary: S }).target).toBeCloseTo(sk.rates.normal * 1.7)
  })
  it('a custom SKU or product rate replaces Best for that SKU', () => {
    const c = ch({ custom: { product: {}, sku: { [sk.sku]: 12 } } })
    const r = supplyDemandRow(sk, c, { summary: S })
    expect(r.target).toBe(12); expect(r.targetCustom).toBe(true)
    const p = ch({ custom: { product: { [sk.product]: 100 }, sku: {} } })
    expect(supplyDemandTarget(sk, p, { summary: S }).custom).toBe(true)
  })
  it('lists: gap rupees follow the window, membership stays the payload why; plan figures carried', () => {
    const pl = plan(ctl({ method: 'best', window: 30 }))
    const lists = supplyDemandLists(pl.rows, S)
    const v7 = supplyDemandView(lists, S, pl, ch({ window: 7 })), v30 = supplyDemandView(lists, S, pl, ch({ window: 30 }))
    expect(v7.demand.map(r => r.sku).sort()).toEqual(v30.demand.map(r => r.sku).sort())
    const sum = v => v.demand.reduce((a, r) => a + r.gapRs, 0)
    if (v7.demand.length) expect(sum(v7)).toBeGreaterThan(sum(v30))
    const any = [...v30.supply, ...v30.demand, ...v30.both][0]
    if (any) { const row = pl.bySku[any.sku]; expect(any.rate).toBe(row.rate); expect(any.orderQty).toBe(row.orderQty); expect(any.coverDays).toBe(row.coverDays) }
  })
})

describe('planningSummary feeds the plan rate to variants / slow & dead', () => {
  it('default Forecast vs Best 30d vs custom: rates.normal = plan row rate', () => {
    for (const c of [defaultControls(), ctl({ method: 'best', window: 30 }), ctl({ method: 'best', window: 7 })]) {
      const pl = plan(c), ps = planningSummary(S, pl)
      for (const s of ps.skus) expect(s.rates.normal).toBe(pl.bySku[s.sku].rate)
    }
    const s0 = S.skus.find(s => s.rates.normal > 0)
    const pl = plan(ctl({ custom: { product: {}, sku: { [s0.sku]: 33 } } }))
    expect(planningSummary(S, pl).skus.find(s => s.sku === s0.sku).rates.normal).toBe(33)
  })
  it('Variant balance: availability / days to clear change with the choice', () => {
    const f = variantProductList(planningSummary(S, plan(defaultControls())), {}, { margin: false })
    const b = variantProductList(planningSummary(S, plan(ctl({ method: 'best', window: 7 }))), {}, { margin: false })
    const sigF = JSON.stringify(f.map(r => [r.key, r.availability, r.daysToClear])), sigB = JSON.stringify(b.map(r => [r.key, r.availability, r.daysToClear]))
    expect(sigB).not.toBe(sigF)
  })
  it('Variant balance: a custom product rate changes that product only', () => {
    const base = plan(defaultControls()), key = S.skus[0].product
    const cust = plan(ctl({ custom: { product: { [key]: 500 }, sku: {} } }))
    const a = planningSummary(S, base), b = planningSummary(S, cust)
    for (const s of b.skus) if (s.product !== key) expect(s.rates.normal).toBe(a.skus.find(x => x.sku === s.sku).rates.normal)
    expect(b.skus.filter(s => s.product === key && !s.notForSale).reduce((t, s) => t + s.rates.normal, 0)).toBeGreaterThan(a.skus.filter(s => s.product === key).reduce((t, s) => t + s.rates.normal, 0))
  })
  it('Slow & dead: days to clear follow the rate; slow / dead labels stay sales-based', () => {
    const pF = plan(defaultControls()), pB = plan(ctl({ method: 'best', window: 7 }))
    const rF = slowDeadRollup(planningSummary(S, pF).skus), rB = slowDeadRollup(planningSummary(S, pB).skus)
    expect(rB.rows.map(r => [r.sku, r.kind])).toEqual(rF.rows.map(r => [r.sku, r.kind]))
    expect(rB.totals).toEqual(rF.totals)
    for (const p of rB.products) { const rate = p.rows.reduce((a, r) => a + r.rate, 0); expect(p.coverDays).toBe(rate > 0 ? p.units / rate : null) }
    const cf = rF.products.filter(p => p.coverDays != null), cb = rB.products.filter(p => p.coverDays != null)
    if (cf.length && cb.length) expect(JSON.stringify(cb.map(p => p.coverDays))).not.toBe(JSON.stringify(cf.map(p => p.coverDays)))
    // without a plan the old 30-day sales rate is still used
    expect(slowDeadRollup(S.skus).products.every(p => p.rate === p.rate30)).toBe(true)
  })
})

describe('Marketing follows the choice', () => {
  const base = (c, id) => { const pl = plan(c); const r = marketingRows(S, pl.rows, { month, today: TODAY, entries: {} }).find(x => x.sku === id); return { r, pl } }
  const id = S.skus.find(s => !s.notForSale && s.rates.forecast > 3)?.sku
  it('base units use the planning rate (Forecast default = old behaviour)', () => {
    const f = base(defaultControls(), id), b = base(ctl({ method: 'best', window: 30 }), id)
    expect(f.r.baseUnits).toBeGreaterThan(0)
    expect(b.r.baseUnits / f.r.baseUnits).toBeCloseTo(b.pl.bySku[id].rate / f.pl.bySku[id].rate, 5)
  })
  it('custom SKU rate drives the projection; push uplift is not double counted', () => {
    const c = base(ctl({ custom: { product: {}, sku: { [id]: 40 } } }), id)
    expect(c.r.baseUnits / 31).toBeGreaterThan(30)
    expect(baseRateOf({ rates: { forecast: 9 } }, { rate: 5, marketingApplied: true })).toBe(9)
    expect(baseRateOf({ rates: { forecast: 9 } }, { rate: 5, marketingApplied: true, baseRate: 4 })).toBe(4)
    expect(baseRateOf({ rates: { forecast: 9 } }, { rate: 5, marketingApplied: false })).toBe(5)
  })
})

describe('info texts of these tabs', () => {
  it('no Peak / percentile / old Best wording', () => {
    const all = [...Object.values(INFO2), ...Object.values(SD_INFO), ...Object.values(MK_INFO || {}), KPI_INFO.supplyList, KPI_INFO.demandList, KPI_INFO.bothList].join('\n')
    expect(all).not.toMatch(/percentile|\bPeak\b|strong 30-day/i)
    expect(SD_INFO.compare).toContain('highest average daily sale in any 7/15/30-day window')
    expect(BEST_INFO).toContain('highest average daily sale in any 7/15/30-day window in the last 12 months (in-stock days only)')
  })
  it('resolver is the only Best source (sanity)', () => {
    const s = S.skus[0]
    expect(resolveSkuRate(s, ch({ method: 'best', window: 15 }), { summary: S }).rate).toBeCloseTo(s.rates.normal * 1.7)
  })
})
