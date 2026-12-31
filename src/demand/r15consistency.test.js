// r15: ONE rate choice for the whole page. For 10 products (Anti-Slip Bath Mat BGBM + 9 picked deterministically) the same SKU gives the same
// rate, cover, run-out, gap and order qty on Summary inputs, Planner, Critical, Supply vs demand, product page and export, for Forecast and Best 30d.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { defaultControls, planAll } from './plan.js'
import { withChoice, defaultChoice, resolveSkuRate } from './rateChoice.js'
import { rollupProducts, orderCalendar, supplyDemandLists, productOrderLines, summaryKpis, topCritical } from './product.js'
import { poDraftRows } from './exports.js'
import { flatItems, effQty } from './ui/plannerModel.js'
import { fixtureSummary, fixtureToday } from './fixtures.js'

const P = globalThis.process?.env?.DP_PAYLOAD || 'api/data/demand/summary.json.gz'
const real = fs.existsSync(P) ? JSON.parse(gunzipSync(fs.readFileSync(P)).toString('utf8')) : null
// Old payloads have no bestW: give every SKU deterministic windows so Best 30d differs from Forecast (d30 = rates.best, shorter windows higher).
function withWindows(S) {
  const skus = S.skus.map(s => (s.bestW ? s : { ...s, bestW: { d7: { rate: s.rates.best * 1.3, start: '2026-10-05', end: '2026-10-11', days: 7 }, d15: { rate: s.rates.best * 1.15, start: '2026-10-01', end: '2026-10-15', days: 15 }, d30: { rate: s.rates.best, start: '2026-09-01', end: '2026-09-30', days: 30 } } }))
  return { ...S, skus }
}
const S = withWindows(real || fixtureSummary)
const today = real ? (S.asOf || S.generatedAt?.slice(0, 10)) : fixtureToday
const keys = [...new Set(S.skus.map(s => s.product))].sort()
const bgbm = S.skus.find(s => s.sku.startsWith('FR-IMP-BGBM-'))?.product
const pick = [...(bgbm ? [bgbm] : []), ...keys.filter(k => k !== bgbm).filter((_, i) => i % Math.max(1, Math.floor(keys.length / 9)) === 0)].slice(0, 10)

for (const [label, choice] of [['Forecast', defaultChoice()], ['Best 30d', { ...defaultChoice(), method: 'best', window: 30 }], ['Best 7d, no sale days', { ...defaultChoice(), method: 'best', window: 7, excludeSale: true }]]) {
  describe(`one rate everywhere: ${label}`, () => {
    const controls = withChoice(defaultControls(), choice)
    const plan = planAll(S, controls, today)
    const products = rollupProducts(plan, S)
    const skuIdx = new Map(S.skus.map(s => [s.sku, s]))
    const cal = orderCalendar(plan.rows, today)
    const calItems = [...cal.overdue.bySource.Import, ...cal.overdue.bySource.Domestic, ...cal.overdue.bySource['In-house'], ...cal.weeks.flatMap(w => Object.values(w.bySource).flat())]
    const sd = supplyDemandLists(plan.rows, S, choice)
    const sdBySku = new Map(Object.values(sd).flat().map(x => [x.sku, x]))
    const exp = new Map(poDraftRows(plan.rows, {}).map(r => [r.SKU, r]))
    it('picked at least 5 products incl. BGBM when present', () => { expect(pick.length).toBeGreaterThanOrEqual(5); if (real && bgbm) expect(pick[0]).toBe(bgbm) })
    it.each(pick.map(k => [k]))('%s: same numbers on every tab model', key => {
      const p = products.find(x => x.key === key)
      const planner = flatItems([p], new Set([key]), skuIdx).filter(i => i.t === 'v').map(i => i.r)
      for (const r of p.rows) {
        const own = plan.bySku[r.sku]
        const want = resolveSkuRate(skuIdx.get(r.sku), choice, { summary: S })
        expect(r.rate).toBeCloseTo(want.rate, 9)        // the plan row = the shared resolver
        for (const other of [planner.find(x => x.sku === r.sku), own]) {
          expect(other.rate).toBe(r.rate); expect(other.coverDays).toBe(r.coverDays); expect(other.runsOutDate).toBe(r.runsOutDate); expect(other.gapDays).toBe(r.gapDays); expect(effQty(other, {})).toBe(r.orderQty)
        }
        const c = calItems.find(x => x.sku === r.sku)   // order-by calendar (Critical tab)
        if (r.orderQty > 0 && r.orderBy && !r.notForSale) { expect(c.qty).toBe(r.orderQty); expect(c.orderBy).toBe(r.orderBy); expect(c.gapDays).toBe(r.gapDays) }
        const e = exp.get(r.sku)                       // export
        if (r.orderQty > 0 && !r.notForSale) { expect(e['Order qty']).toBe(r.orderQty); expect(e['Rate (units/day)']).toBeCloseTo(r.rate, 2); expect(e['Rate type']).toBe(label.startsWith('Best') ? 'Best' : 'Forecast'); expect(e['Custom rate']).toBe('No') }
        const s = sdBySku.get(r.sku)                   // Supply vs demand: same SKU row, Best at the chosen window
        if (s) { expect(s.status).toBe(r.status); expect(s.best).toBeCloseTo(resolveSkuRate(skuIdx.get(r.sku), { ...choice, method: 'best' }, { summary: S }).rate, 9) }
      }
      // product page: lines and order total come from the same rows
      expect(productOrderLines(p.rows).qty).toBeGreaterThanOrEqual(0)
      expect(p.orderUnits).toBe(p.rows.reduce((a, r) => a + r.orderQty, 0))   // product order = sum of SKU orders
    })
    it('Summary KPIs are sums of the same rows', () => {
      const k = summaryKpis(plan, products, S, today)
      expect(k.toOrderNow.units).toBe(plan.rows.filter(r => !r.notForSale && (r.status === 'Critical' || r.status === 'Overdue' || r.status === 'Order now') && r.orderQty > 0).reduce((a, r) => a + r.orderQty, 0))
      expect(k.gapLossTotal).toBeCloseTo(plan.rows.filter(r => !r.notForSale).reduce((a, r) => a + r.gapLoss, 0), 6)
      expect(topCritical(products, 5).length).toBeLessThanOrEqual(5)
    })
  })
}

describe('the choice changes the plan, custom beats it', () => {
  const k = pick[0]
  const sk = S.skus.filter(s => s.product === k && !s.notForSale)
  const base = planAll(S, withChoice(defaultControls(), defaultChoice()), today)
  it('Best differs from Forecast; window 7 >= 15 >= 30 on the test windows; exclude sale days uses bestWx when present', () => {
    const r = w => planAll(S, withChoice(defaultControls(), { ...defaultChoice(), method: 'best', window: w }), today).bySku[sk[0].sku].rate
    expect(r(7)).toBeGreaterThanOrEqual(r(15)); expect(r(15)).toBeGreaterThanOrEqual(r(30))
    expect(r(30)).toBeCloseTo(sk[0].bestW.d30.rate, 9)
    const S2 = { ...S, skus: S.skus.map(s => (s.sku === sk[0].sku ? { ...s, bestWx: { d7: { rate: 1.5, start: 'a', end: 'b', days: 7 }, d15: { rate: 1.2, start: 'a', end: 'b', days: 15 }, d30: { rate: 1.1, start: 'a', end: 'b', days: 30 } } } : s)) }
    const rx = planAll(S2, withChoice(defaultControls(), { ...defaultChoice(), method: 'best', window: 15, excludeSale: true }), today).bySku[sk[0].sku]
    expect(rx.rate).toBe(1.2); expect(rx.rateWindow.size).toBe(15)
  })
  it('product custom total spreads over SKUs by Normal share and applies on every tab model', () => {
    const total = 20
    const c = withChoice(defaultControls(), { ...defaultChoice(), custom: { product: { [k]: total }, sku: {} } })
    const plan = planAll(S, c, today)
    const rows = plan.rows.filter(r => r.product === k && !r.notForSale)
    expect(rows.reduce((a, r) => a + r.rate, 0)).toBeCloseTo(total, 6)
    expect(rows.every(r => r.rateCustom && r.rateType === 'custom')).toBe(true)
    const products = rollupProducts(plan, S)
    expect(products.find(p => p.key === k).rows.reduce((a, r) => a + (r.notForSale ? 0 : r.rate), 0)).toBeCloseTo(total, 6)
    expect(poDraftRows(plan.rows, {}).filter(r => r.SKU && plan.bySku[r.SKU].product === k).every(r => r['Custom rate'] === 'Yes')).toBe(true)
    expect(base.rows.length).toBe(plan.rows.length)
  })
  it('a SKU custom rate overrides that SKU only; lead / review / safety edits still work with it', () => {
    const c0 = withChoice(defaultControls(), { ...defaultChoice(), custom: { product: {}, sku: { [sk[0].sku]: 7 } } })
    const p = planAll(S, c0, today)
    expect(p.bySku[sk[0].sku].rate).toBe(7); expect(p.bySku[sk[0].sku].rateCustom).toBe(true)
    if (sk[1]) expect(p.bySku[sk[1].sku].rateCustom).toBe(false)
    const c1 = { ...c0, productOverrides: { ...c0.productOverrides, [k]: { lt: 200, safetyDays: 30 } } }
    const q = planAll(S, c1, today).bySku[sk[0].sku]
    expect(q.rate).toBe(7); expect(q.lt).toBe(200); expect(q.safetyDays).toBe(30); expect(q.orderQty).toBeGreaterThanOrEqual(p.bySku[sk[0].sku].orderQty)
  })
})
