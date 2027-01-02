// r13: supply mix card whenever imbalanced (even at order 0), Expedite action for Critical order-0 SKUs, blocked stock admin-only.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { defaultControls, planSku, planAll, expeditePo } from './plan.js'
import { rollupProducts, productOrderMix, expediteLine, productExpedite, mixHeading, mixText } from './product.js'
import { trimSummary, demandAccess } from './access.js'
import { fixtureToday as TODAY } from './fixtures.js'

const R = (sku, o) => ({ sku, rate: 10, targetDoi: 30, stock: 0, putaway: 0, openPo: 0, backlog: 0, orderQty: 0, notForSale: false, ...o })
const eta = n => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10)
const base = (o = {}) => ({
  sku: 'T1', product: 'Cat::Prod', name: 'Prod', category: 'Cat', subCategory: 'Prod', source: 'Domestic', vendor: 'V', carton: 1, lt: 20, ltFrom: 'master',
  stock: 100, putaway: 0, openPo: 0, backlog: 0, sigma: 3, abc: 'C', xyz: 'X', lifecycle: 'Stable', asp: 1000, unitCost: 400,
  rates: { now: 10, normal: 10, best: 14, forecast: 10 }, notForSale: false, ...o,
})

describe('supply mix card', () => {
  it('imbalanced with order 0: shown, "No order needed" text, Supply mix heading', () => {
    const m = productOrderMix([R('A', { stock: 100, openPo: 0 }), R('B', { stock: 900 })])   // A need 300 have 100 (short 200), B need 300 have 900 (extra 600)
    expect(m.total).toBe(0); expect(m.imbalanced).toBe(true); expect(m.mixOff).toBe(true)
    expect(mixHeading(m)).toBe('Supply mix'); expect(mixText(m)).toMatch(/No order needed, but the mix is off/)
  })
  it('total enough and orders > 0 keeps the r12 wording and heading', () => {
    const m = productOrderMix([R('A', { openPo: 50, orderQty: 250 }), R('B', { stock: 600 })])
    expect(m.enough).toBe(true); expect(mixText(m)).toMatch(/^Total stock \+ inbound covers the product; the mix is off/); expect(mixHeading(m)).toBe('Why order 250')
  })
  it('tiny differences are not an imbalance', () => {
    expect(productOrderMix([R('A', { stock: 296 }), R('B', { stock: 305 })]).imbalanced).toBe(false)   // -4 / +5 on a need of 300
    expect(productOrderMix([R('A', { stock: 300 }), R('B', { stock: 900 })]).imbalanced).toBe(false)   // nobody short
  })
  it('short until the inbound lands counts as short even when the full need is covered', () => {
    const m = productOrderMix([R('A', { stock: 100, openPo: 1000, shortUntilInbound: 250, inboundEtaUsed: '2027-03-17' }), R('B', { stock: 900 })])
    expect(m.lines.find(l => l.sku === 'A').extra).toBeGreaterThan(0); expect(m.imbalanced).toBe(true)
    expect(productOrderMix([R('A', { stock: 100, openPo: 1000 }), R('B', { stock: 900 })]).imbalanced).toBe(false)
  })
  it('order column adds up to the headline', () => {
    const m = productOrderMix([R('A', { orderQty: 40 }), R('B', { stock: 900 })]); expect(m.lines.reduce((a, l) => a + l.order, 0)).toBe(m.total)
  })
})

describe('Expedite PO for a Critical SKU with order 0', () => {
  it('late inbound, stock covers lead + review target: Critical, order 0, expedite line with PO code and gap', () => {
    const s = base({ stock: 100, openPo: 5000, openPoEta: eta(25), carton: 1, rates: { now: 1, normal: 1, best: 1, forecast: 10 },
      openPoLines: [{ po: 'PO-LATE', pending: 1000, eta: eta(40), counted: true }, { po: 'PO-1', pending: 4000, eta: eta(25), counted: true }, { po: 'PO-X', pending: 99999, eta: eta(10), counted: false }] })
    const r = planSku(s, { ...defaultControls(), method: 'forecast' }, TODAY)
    expect(r.status).toBe('Critical')
    if (r.orderQty === 0) { expect(r.expedite.po).toBe('PO-1'); expect(expediteLine(r, d => d)).toBe(`Expedite PO PO-1 (ETA ${eta(25)})${Math.round(r.gapDays) > 0 ? ` — gap ${Math.round(r.gapDays)} d` : ''}`) }
    else expect(r.expedite).toBe(null)
  })
  it('earliest counted ETA wins; no ETA -> largest pending; none -> generic text', () => {
    expect(expeditePo({ openPoLines: [{ po: 'B', pending: 9, eta: '2027-02-01', counted: true }, { po: 'A', pending: 1, eta: '2027-01-01', counted: true }] }).po).toBe('A')
    expect(expeditePo({ openPoLines: [{ po: 'S', pending: 5, eta: null, counted: true }, { po: 'L', pending: 50, eta: null, counted: true }] }).po).toBe('L')
    expect(expeditePo({ openPoLines: [] })).toBe(null)
    const r = { expedite: { po: null, eta: null }, inboundEtaUsed: '2027-01-10', inboundGapDays: 6.2, gapDays: 6.2 }
    expect(expediteLine(r, d => d)).toBe('Expedite the open PO (ETA 2027-01-10) — gap 6 d')
  })
  it('product level: one PO -> its line; several -> "N POs to expedite"', () => {
    const a = { sku: 'FR-A', expedite: { po: 'P1' }, inboundEtaUsed: '2027-01-10', inboundGapDays: 5, gapDays: 5, notForSale: false }, b = { sku: 'FR-B', expedite: { po: 'P2' }, inboundEtaUsed: '2027-01-12', inboundGapDays: 9, gapDays: 9, notForSale: false }
    expect(productExpedite([a], d => d).text).toMatch(/^Expedite PO P1/)
    expect(productExpedite([a, b], d => d).text).toMatch(/^2 POs to expedite \(worst: B, gap 9 d\)/)
    expect(productExpedite([{ sku: 'C', notForSale: false }], d => d)).toBe(null)
  })
})

describe('blocked stock is admin-only', () => {
  const S = { skus: [{ sku: 'A', blockedStock: 12, blockedOnlyDays90: 3, stock: 5 }] }
  it('kept for admins, removed for everyone else', () => {
    expect(trimSummary(S, demandAccess({ isAdmin: true })).skus[0].blockedStock).toBe(12)
    expect(trimSummary(S, demandAccess({ isAdmin: false, tabs: ['inventory:demand'] })).skus[0]).toEqual({ sku: 'A', stock: 5, ml: null })
  })
  it('plan rows carry blockedStock', () => { expect(planSku(base({ blockedStock: 7 }), defaultControls(), TODAY).blockedStock).toBe(7) })
})

const P = globalThis.process?.env?.DP_PAYLOAD || 'api/data/demand/summary.json.gz'
describe.skipIf(!fs.existsSync(P))('Anti-Slip Bath Mat on the real payload', () => {
  const S = fs.existsSync(P) ? JSON.parse(gunzipSync(fs.readFileSync(P)).toString('utf8')) : null
  const today = S?.asOf || S?.today || S?.generatedAt?.slice(0, 10)
  it('mix card is shown: 6060-WB1 extra, the 8040 sizes short; lines add up', () => {
    const plan = planAll(S, defaultControls(), today)
    const bg = rollupProducts(plan, S).find(p => p.rows.some(r => r.sku.startsWith('FR-IMP-BGBM-')))
    const m = productOrderMix(bg.rows)
    expect(m.lines.reduce((a, l) => a + l.order, 0)).toBe(bg.orderUnits)
    // Lead decision: SKUs that run out before their inbound arrives count as short even when the full need is covered.
    expect(m.imbalanced).toBe(true); expect(m.total).toBe(0); expect(mixHeading(m)).toBe('Supply mix')
    const L = k => m.lines.find(l => l.sku === `FR-IMP-BGBM-${k}`)
    expect(L('6060-WB1').extra).toBeGreaterThan(0); expect(L('6060-WB1').shortUntil).toBe(0)
    for (const k of ['8040-SG1', '8040-WB1', '6060-SG1']) { expect(L(k).shortUntil).toBeGreaterThan(0); expect(L(k).inboundEta).toBe('2027-03-17') }
    // Critical because the single PO arrives after the stock runs out, and nothing to order: Expedite action with the PO code
    const crit = bg.rows.filter(r => r.status === 'Critical' && r.orderQty === 0 && r.inboundGapDays > 0)
    for (const r of crit) { expect(r.expedite).toBeTruthy(); expect(expediteLine(r, d => d)).toMatch(/^Expedite (PO \S+|the open PO) \(ETA .*\)( — gap \d+ d)?$/) }
    expect(bg.bucket).toBe('critical')
  })
})
