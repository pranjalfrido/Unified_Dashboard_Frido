import { describe, it, expect } from 'vitest'
import { skuNeedModel, methodLabel } from './skuNeed.js'
import { defaultControls, planAll } from './plan.js'
import { rollupProducts, productOrderMix } from './product.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

const mk = (o) => ({ notForSale: false, rate: 10, lt: 60, review: 30, targetDoi: 100, safetyDays: 10, safetyUnits: 100, stock: 0, putaway: 0, openPo: 0, backlog: 0, orderQty: 0, ...o })
const sumWork = l => l.work.reduce((a, w) => a + w.sign * w.v, 0)

describe('skuNeedModel', () => {
  const rows = [
    mk({ sku: 'FR-A-1', colour: 'Grey', size: '800', abc: 'A', orderQty: 500, stock: 300, openPo: 200, inboundEtaUsed: '2027-03-17', shortUntilInbound: 40, inboundGapDays: 5, expedite: { po: 'P1' }, runsOutDate: '2027-01-09' }),
    mk({ sku: 'FR-A-2', colour: 'Beige', size: '600', orderQty: 0, stock: 2000, rate: 5, targetDoi: 100 }),
    mk({ sku: 'FR-A-3', orderQty: 1000, stock: 0, runsOutDate: '2027-01-02' }),
    mk({ sku: 'FR-A-4', orderQty: 50, notForSale: true }),
  ]
  const m = skuNeedModel(rows, null, d => d)
  it('sorts by order desc, leaves out not-for-sale SKUs, and the orders equal the headline', () => {
    expect(m.lines.map(l => l.sku)).toEqual(['FR-A-3', 'FR-A-1', 'FR-A-2'])
    expect(m.lines.reduce((a, l) => a + l.order, 0)).toBe(m.total)
    expect(m.total).toBe(productOrderMix(rows).total)
    expect(m.total).toBe(1500)
  })
  it('edited qty flows into the row and the total', () => {
    const e = skuNeedModel(rows, { 'FR-A-1': { qty: 700 } }, d => d)
    expect(e.total).toBe(1700); expect(e.lines.find(l => l.sku === 'FR-A-1').order).toBe(700)
  })
  it('coverage label and bar', () => {
    const l = id => m.lines.find(x => x.sku === id)
    expect(l('FR-A-2').coverText).toBe('covered'); expect(l('FR-A-2').pct).toBe(100)
    expect(l('FR-A-3').coverText).toBe('0% covered')
    expect(l('FR-A-1').coverText).toBe('50% covered')
  })
  it('detail line: PO eta, runs-out, red lost text only when ordering', () => {
    const a = m.lines.find(l => l.sku === 'FR-A-1'), c = m.lines.find(l => l.sku === 'FR-A-3'), b = m.lines.find(l => l.sku === 'FR-A-2')
    expect(a.detail.base).toBe('Need 1,000 · has 500 · PO 2027-03-17'); expect(a.detail.red).toBe('40 lost till then')
    expect(c.detail.base).toContain('runs out ~2027-01-02'); expect(c.detail.red).toBe('600 lost')
    expect(b.detail.red).toBe(null)
  })
  it('working rows add up to the SKU order', () => {
    for (const l of m.lines) expect(Math.round(sumWork(l))).toBe(l.order)
    expect(m.lines.find(l => l.sku === 'FR-A-1').work[0].label).toBe('10 /day × 90 days')
  })
  it('summary sentence', () => {
    expect(m.note).toBe('PO of 200 lands 2027-03-17. 2 of 3 SKUs are still short after it.')
    expect(skuNeedModel([mk({ sku: 'FR-B', stock: 5000, orderQty: 0 })], null, d => d).note).toBe('All SKUs covered.')
    expect(skuNeedModel([mk({ sku: 'FR-B', orderQty: 10 })], null, d => d).note).toBe('No PO on the way. 1 of 1 SKU is still short.')
  })
  it('never mentions cost or margin', () => { expect(JSON.stringify(m)).not.toMatch(/COGS|CM1|CM2|unit cost|margin/i) })
  it('method label', () => { expect(methodLabel({ window: 30 }, 'best')).toBe('Best 30-day'); expect(methodLabel({}, 'normal')).toBe('Normal') })
})

describe('skuNeedModel on the fixture plan', () => {
  const plan = planAll(S, defaultControls(), TODAY), products = rollupProducts(plan, S)
  it('every product: SKU orders = headline, every SKU working adds up', () => {
    for (const p of products) {
      const m = skuNeedModel(p.rows, null, d => d)
      expect(m.total).toBe(p.orderUnits)
      for (const l of m.lines) expect(Math.abs(sumWork(l) - l.order)).toBeLessThan(0.51)
    }
  })
})
