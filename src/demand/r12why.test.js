// r12: Why-order per-SKU lines, run-out-before-inbound = Critical, Forecast is the default rate, Anti-Slip Bath Mat on the real payload.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { defaultControls, planSku, planAll, withProductOverride } from './plan.js'
import { rollupProducts, productOrderMix } from './product.js'
import { fixtureSummary as FS, fixtureToday as TODAY } from './fixtures.js'

const base = (o = {}) => ({
  sku: 'T1', product: 'Cat::Prod', name: 'Prod', category: 'Cat', subCategory: 'Prod', source: 'Domestic', vendor: 'V', carton: 1, lt: 20, ltFrom: 'master',
  stock: 100, putaway: 0, openPo: 0, backlog: 0, sigma: 3, abc: 'A', xyz: 'X', lifecycle: 'Stable', asp: 1000, unitCost: 400,
  rates: { now: 10, normal: 10, best: 14, forecast: 10 }, notForSale: false, ...o,
})
const C = defaultControls()

describe('default planning rate', () => {
  it('is forecast', () => { expect(C.method).toBe('forecast'); expect(planSku(base({ rates: { now: 1, normal: 2, best: 3, forecast: 4 } }), C, TODAY).method).toBe('forecast') })
  it('a product override changes only that product', () => {
    const c = withProductOverride(C, 'Cat::Prod', { method: 'best' })
    expect(planSku(base(), c, TODAY).method).toBe('best'); expect(planSku(base({ product: 'Cat::Other' }), c, TODAY).method).toBe('forecast')
  })
})

describe('run out before the inbound arrives = Critical', () => {
  const eta = n => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10)
  it('stock lasts 10 days, inbound in 25 days: Critical, gap 15 d', () => {
    const r = planSku(base({ abc: 'C', stock: 100, openPo: 500, openPoEta: eta(25) }), C, TODAY)
    expect(r.status).toBe('Critical'); expect(r.inboundGapDays).toBe(15); expect(r.inboundEtaUsed).toBe(eta(25)); expect(r.inboundEtaAssumed).toBe(false)
  })
  it('stock outlasts the inbound: not flagged', () => {
    const r = planSku(base({ abc: 'C', stock: 400, openPo: 500, openPoEta: eta(25) }), C, TODAY)
    expect(r.inboundGapDays).toBe(0); expect(r.status).not.toBe('Critical')
  })
  it('no ETA: assumes today + lead time and says so', () => {
    const r = planSku(base({ abc: 'C', stock: 100, openPo: 500, lt: 30 }), C, TODAY)
    expect(r.inboundGapDays).toBe(20); expect(r.inboundEtaAssumed).toBe(true); expect(r.inboundEtaUsed).toBe(eta(30)); expect(r.status).toBe('Critical')
  })
  it('no sales rate or no open PO or not for sale: never Critical because of this rule', () => {
    const z = { rates: { now: 0, normal: 0, best: 0, forecast: 0 } }
    expect(planSku(base({ abc: 'C', ...z, openPo: 500, openPoEta: eta(25) }), C, TODAY).inboundGapDays).toBe(0)
    expect(planSku(base({ abc: 'C', ...z, openPo: 500, openPoEta: eta(25) }), C, TODAY).status).not.toBe('Critical')
    expect(planSku(base({ abc: 'C', stock: 100, openPo: 0 }), C, TODAY).inboundGapDays).toBe(0)
    expect(planSku(base({ abc: 'C', stock: 0, openPo: 500, openPoEta: eta(25), notForSale: true }), C, TODAY).status).toBe('Not for sale')
  })
})

describe('productOrderMix', () => {
  it('fixture: lines add up to the headline for every product, with and without edits', () => {
    const plan = planAll(FS, C, TODAY)
    for (const p of rollupProducts(plan, FS)) {
      const m = productOrderMix(p.rows)
      expect(m.lines.reduce((a, l) => a + l.order, 0)).toBe(m.total)
      expect(m.total).toBe(p.orderUnits)
      for (const l of m.lines) expect(l.order).toBeCloseTo(Math.max(0, l.need - l.have) + l.rounding, 6)
      const sku = p.rows.find(r => !r.notForSale)?.sku
      if (sku) { const e = productOrderMix(p.rows, { [sku]: { qty: 7 } }); expect(e.lines.reduce((a, l) => a + l.order, 0)).toBe(e.total); expect(e.lines.find(l => l.sku === sku).order).toBe(7) }
    }
  })
  it('product covered in total but mix off', () => {
    const rows = [
      { sku: 'A', rate: 10, targetDoi: 30, stock: 0, putaway: 0, openPo: 50, backlog: 0, orderQty: 250, notForSale: false },
      { sku: 'B', rate: 1, targetDoi: 30, stock: 600, putaway: 0, openPo: 0, backlog: 0, orderQty: 0, notForSale: false },
    ]
    const m = productOrderMix(rows)
    expect(m.enough).toBe(true); expect(m.mixOff).toBe(true); expect(m.total).toBe(250)
    expect(m.lines.map(l => [l.sku, Math.round(l.need), Math.round(l.extra)])).toEqual([['A', 300, -250], ['B', 30, 570]])
  })
  it('product not covered in total: mix message is off', () => {
    const rows = [{ sku: 'A', rate: 10, targetDoi: 30, stock: 0, putaway: 0, openPo: 50, backlog: 0, orderQty: 250, notForSale: false }]
    expect(productOrderMix(rows).mixOff).toBe(false)
  })
})

const P = 'api/data/demand/summary.json.gz'
describe.skipIf(!fs.existsSync(P))('Anti-Slip Bath Mat on the real payload', () => {
  const S = fs.existsSync(P) ? JSON.parse(gunzipSync(fs.readFileSync(P)).toString('utf8')) : null
  const today = S?.asOf || S?.today || S?.generatedAt?.slice(0, 10)
  it('plans with the Forecast rate by default and the Why-order lines add up', () => {
    const plan = planAll(S, defaultControls(), today)
    const rows = plan.rows.filter(r => r.sku.startsWith('FR-IMP-BGBM-'))
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) { const s = S.skus.find(x => x.sku === r.sku); expect(r.method).toBe('forecast'); expect(r.rate).toBeCloseTo(s.rates.forecast, 9) }
    const prods = rollupProducts(plan, S)
    const bg = prods.find(p => p.rows.some(r => r.sku.startsWith('FR-IMP-BGBM-')))
    const m = productOrderMix(bg.rows)
    expect(m.lines.reduce((a, l) => a + l.order, 0)).toBe(bg.orderUnits)
    for (const p of prods) { const x = productOrderMix(p.rows); expect(x.lines.reduce((a, l) => a + l.order, 0)).toBe(p.orderUnits) }
  })
})
