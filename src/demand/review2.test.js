import { describe, it, expect } from 'vitest'
import { defaultControls, planSku, orderBreakdown } from './plan.js'
import { stockoutBeforeInbound, productGrowth } from './product.js'
import { trimSummary, trimHistory, demandAccess, moneyAllowed } from './access.js'
import handler from '../../api/demand-plan.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

const C = defaultControls()
const sk = (o = {}) => ({
  sku: 'T1', product: 'Cat::Prod', name: 'Prod', category: 'Cat', subCategory: 'Prod', source: 'Domestic', carton: 25, lt: 20, ltFrom: 'master',
  stock: 100, putaway: 20, openPo: 0, backlog: 10, sigma: 3, abc: 'A', xyz: 'X', lifecycle: 'Stable', asp: 1000, unitCost: 400,
  rates: { now: 10, normal: 10, best: 14, forecast: 10 }, notForSale: false, ...o,
})

describe('orderBreakdown', () => {
  it('raw equals the sum of the signed lines; qty is carton rounded', () => {
    const row = planSku(sk({ openPoSuspect: true, openPoSuspectQty: 99990 }), C, TODAY)
    const b = orderBreakdown(row)
    expect(row.orderQtyRaw).toBeGreaterThan(0)
    expect(b.raw).toBeCloseTo(b.lines.reduce((a, l) => a + (l.sign === '+' ? l.value : -l.value), 0))
    expect(b.qty % 25).toBe(0); expect(b.qty).toBeGreaterThanOrEqual(b.raw); expect(b.qty - b.raw).toBeLessThan(25)
    expect(b.suspectPo).toBe(99990)
    expect(b.rateTimesDays).toBeCloseTo(b.lines[0].value + b.safetyUnits)
  })
  it('valid inbound PO reduces the order', () => {
    const b = orderBreakdown(planSku(sk({ openPo: 60 }), C, TODAY))
    expect(b.inbound).toBe(60); expect(b.raw).toBeCloseTo(b.lines.reduce((a, l) => a + (l.sign === '+' ? l.value : -l.value), 0))
  })
  it('overridden target days: no separate safety line', () => {
    const row = planSku(sk(), { ...C, overrides: { T1: { targetDoi: 90 } } }, TODAY)
    const b = orderBreakdown(row)
    expect(b.safetyUnits).toBe(0); expect(b.lines.find(l => l.key === 'safety')).toBeUndefined()
    expect(b.raw).toBeCloseTo(b.lines.reduce((a, l) => a + (l.sign === '+' ? l.value : -l.value), 0))
  })
})

describe('stockoutBeforeInbound', () => {
  it('lists SKUs that run out before the inbound ETA, biggest loss first', () => {
    const eta = d => new Date(Date.parse(TODAY) + d * 864e5).toISOString().slice(0, 10)
    const a = planSku(sk({ sku: 'A', stock: 50, putaway: 0, backlog: 0, openPo: 500, openPoEta: eta(30) }), C, TODAY)   // 5 d of stock, PO in 30 d (lt 20 caps)
    const b = planSku(sk({ sku: 'B', stock: 1000, putaway: 0, backlog: 0, openPo: 500, openPoEta: eta(10) }), C, TODAY)
    const c = planSku(sk({ sku: 'C', stock: 50, putaway: 0, backlog: 0, openPo: 0 }), C, TODAY)
    const l = stockoutBeforeInbound([a, b, c])
    expect(l.map(x => x.sku)).toEqual(['A'])
    expect(l[0].gapDays).toBeGreaterThan(0); expect(l[0].lostRupees).toBeGreaterThan(0)
    expect(l[0].inboundEta).toBe(eta(30)); expect(l[0].stockoutDate).toBe(a.runsOutDate)
  })
})

describe('productGrowth', () => {
  const s = { skus: [
    sk({ sku: 'A', rates: { now: 10, normal: 10 }, yoy30: 1, yoyQ: 0 }),       // LY 5 / 10
    sk({ sku: 'B', rates: { now: 6, normal: 6 }, yoy30: 0, yoyQ: 0.5 }),       // LY 6 / 4
    sk({ sku: 'N', rates: { now: 4, normal: 4 }, yoy30: null, yoyQ: null }),   // new
    sk({ sku: 'X', product: 'Other', rates: { now: 99, normal: 99 }, yoy30: 5, yoyQ: 5 }),
  ] }
  it('combines variants: like-for-like excludes new SKUs, total includes them', () => {
    const g = productGrowth(s, 'Cat::Prod')
    expect(g.lfl.last30).toBeCloseTo(16 / 11 - 1)
    expect(g.total.last30).toBeCloseTo(20 / 11 - 1)
    expect(g.lfl.lastQuarter).toBeCloseTo(16 / 14 - 1)
    expect(g.lfl.trend12m).toBeNull()
  })
  it('12-month trend from history', () => {
    const weeks = Array.from({ length: 104 }, (_, i) => ({ units: i < 52 ? 10 : 15, inStockDays: i < 52 ? 7 : 5 }))
    const g = productGrowth(s, 'Cat::Prod', { weeks })
    expect(g.total.trend12m).toBeCloseTo(0.5); expect(g.lfl.trend12m).toBeCloseTo((15 / 5) / (10 / 7) - 1)
  })
})

const keysOf = o => JSON.stringify(o)
const BAD = ['unitCost', 'cm1PerUnit', 'cm2PerUnit', 'costFrom', 'costEstimate', 'costNote', 'orderCost', 'cm1', 'cm2', 'marginPct']
const mkAdmin = ({ isAdmin = false, tabs = [] } = {}) => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  from: t => ({ select: () => ({ eq: () => (t === 'user_profiles' ? { maybeSingle: async () => ({ data: { is_admin: isAdmin, is_active: true } }) } : Promise.resolve({ data: tabs.map(tab => ({ tab })) })) }) }),
})
const hist = { key: 'k', weeks: [{ w: '2026-01-05', units: 1, price: 5, unitCost: 2, cm1: 1 }], nested: { cm2PerUnit: 1 } }
const run = async (admin, part) => {
  let out = {}
  const res = { setHeader() {}, status: c => ({ json: b => { out = { c, b } } }) }
  await handler({ method: 'GET', headers: { authorization: 'Bearer x' }, query: { part, product: 'k' } }, res, { admin, load: f => (f.startsWith('history') ? hist : S) })
  return out
}
describe('no cost / CM in responses without access', () => {
  for (const tabs of [['inventory:demand'], ['inventory:demand', 'sales', 'overview'], ['inventory:demand', 'pnl:product-cost:import']]) {
    it(`summary + history clean for ${tabs.join(',')}`, async () => {
      for (const part of ['summary', 'history']) {
        const r = await run(mkAdmin({ tabs }), part)
        expect(r.c).toBe(200)
        const j = keysOf(r.b)
        for (const k of BAD) expect(j.includes(`"${k}"`), `${part} leaks ${k}`).toBe(false)
        if (part === 'summary') { expect(r.b.access).toEqual({ cost: false, margin: false }); expect(r.b.skus.length).toBeGreaterThan(5) }
      }
    })
  }
  it('pnl, inventory:cost and admin: still no cost or CM Rs, only CM1 % + price thresholds', async () => {
    for (const a of [{ tabs: ['inventory:demand', 'pnl:amazon'] }, { tabs: ['inventory:demand', 'inventory:cost'] }, { isAdmin: true }]) {
      const r = await run(mkAdmin(a), 'summary')
      for (const k of BAD) expect(keysOf(r.b).includes(`"${k}"`), `summary leaks ${k}`).toBe(false)
      expect(r.b.skus[0].cm1Pct).not.toBeUndefined(); expect(r.b.access).toEqual({ cost: false, margin: true })
      const h = await run(mkAdmin(a), 'history')
      for (const k of BAD) expect(keysOf(h.b).includes(`"${k}"`), `history leaks ${k}`).toBe(false)
    }
  })
  it('trimSummary drops cost-text warnings and moneyAllowed reads access', () => {
    const t = trimSummary({ skus: [], warnings: ['unit cost from rate card', 'Lead_Time blank'] }, { cost: false, margin: false })
    expect(t.warnings).toEqual(['Lead_Time blank'])
    expect(moneyAllowed(t)).toEqual({ cost: false, margin: false, any: false })
    expect(moneyAllowed(demandAccess({ isAdmin: true })).any).toBe(true)
    expect(keysOf(trimHistory(hist, { cost: false, margin: false }))).not.toContain('unitCost')
  })
})
