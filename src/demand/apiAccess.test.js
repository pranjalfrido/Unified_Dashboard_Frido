import { describe, it, expect } from 'vitest'
import handler from '../../api/demand-plan.js'
import { demandAccess, trimSummary } from './access.js'
import { requirementFor } from '../../api/_permissionMap.js'

const mkAdmin = ({ isAdmin = false, tabs = [], active = true, user = true } = {}) => ({
  auth: { getUser: async () => (user ? { data: { user: { id: 'u1' } } } : { data: {}, error: {} }) },
  from: t => ({ select: () => ({ eq: () => (t === 'user_profiles' ? { maybeSingle: async () => ({ data: { is_admin: isAdmin, is_active: active } }) } : Promise.resolve({ data: tabs.map(tab => ({ tab })) })) }) }),
})
const call = async (admin, req = {}) => { let out = {}; const res = { setHeader() {}, status: c => ({ json: b => { out = { c, b } } }) }; await handler({ method: 'GET', headers: { authorization: 'Bearer x' }, query: { part: 'summary' }, ...req }, res, { admin, load: () => ({ skus: [{ sku: 'A', unitCost: 5, cm1PerUnit: 1, cm2PerUnit: 1 }] }) }); return out }

describe('demand plan access', () => {
  it('needs inventory:demand; admins always', () => {
    expect(demandAccess({ tabs: ['inventory'] }).page).toBe(false)
    expect(demandAccess({ tabs: ['inventory:demand'] }).page).toBe(true)
    expect(demandAccess({ isAdmin: true }).page).toBe(true)
  })
  it('cost is never allowed; CM1 % behind P&L / inventory:cost / admin', () => {
    const a = demandAccess({ tabs: ['inventory:demand'] }); expect(a.cost).toBe(false); expect(a.margin).toBe(false)
    expect(demandAccess({ tabs: ['inventory:demand', 'inventory:cost'] }).cost).toBe(false)
    expect(demandAccess({ tabs: ['inventory:demand', 'inventory:cost'] }).margin).toBe(true)
    expect(demandAccess({ tabs: ['inventory:demand', 'pnl:amazon'] }).margin).toBe(true)
    expect(demandAccess({ tabs: ['inventory:demand', 'pnl:product-cost:import'] }).margin).toBe(false)
  })
  it('server removes fields the person may not see', () => {
    const t = trimSummary({ skus: [{ sku: 'A', unitCost: 5, cm1PerUnit: 1, cm2PerUnit: 2 }] }, { cost: false, margin: false }).skus[0]
    expect(t.unitCost).toBeUndefined(); expect(t.cm1PerUnit).toBeUndefined(); expect(t.cm2PerUnit).toBeUndefined()
  })
})
describe('marketing access', () => {
  const A = (isAdmin, tabs) => demandAccess({ isAdmin, tabs })
  it('admin: everything', () => { const a = A(true, []); expect(a.page).toBe(true); expect(a.marketing).toEqual({ view: true, edit: true }); expect(a.marketingOnly).toBe(false); expect(a.margin).toBe(true); expect(a.cost).toBe(false) })
  it('demand-only: sees the tab read-only', () => { const a = A(false, ['inventory:demand']); expect(a.page).toBe(true); expect(a.marketing).toEqual({ view: true, edit: false }); expect(a.marketingOnly).toBe(false) })
  it('marketing-only: this tab only, can edit, no page', () => { const a = A(false, ['inventory:demand:marketing']); expect(a.page).toBe(false); expect(a.marketing).toEqual({ view: true, edit: true }); expect(a.marketingOnly).toBe(true); expect(a.margin).toBe(false) })
  it('neither: nothing', () => { const a = A(false, ['inventory']); expect(a.marketing).toEqual({ view: false, edit: false }); expect(a.marketingOnly).toBe(false) })
  it('marketing + P&L sees CM; marketing without P&L / cost does not', () => {
    expect(A(false, ['inventory:demand:marketing', 'pnl:amazon']).margin).toBe(true)
    expect(A(false, ['inventory:demand:marketing', 'inventory:cost']).margin).toBe(true)
    const a = A(false, ['inventory:demand:marketing']); expect(a.cost || a.margin).toBe(false)
  })
})
describe('/api/demand-plan for marketing users', () => {
  const rich = { skus: [{ sku: 'A', asp: 100, unitCost: 5, cm1PerUnit: 1, cm2PerUnit: 1, push: { x: 1.5, from: 'default' }, lastPush: { adSpend: 10, x: 1.2 } }], warnings: ['CM1 note'] }
  const run = async (admin, query = { part: 'summary' }) => { let out = {}; const res = { setHeader() {}, status: c => ({ json: b => { out = { c, b } } }) }; await handler({ method: 'GET', headers: { authorization: 'Bearer x' }, query }, res, { admin, load: () => rich }); return out }
  it('marketing-only: 200 summary, no cost / CM anywhere; history also served', async () => {
    const r = await run(mkAdmin({ tabs: ['inventory:demand:marketing'] }))
    expect(r.c).toBe(200)
    expect(JSON.stringify(r.b)).not.toMatch(/unitCost|cm1|cm2|CM1/)
    expect(r.b.skus[0].push.x).toBe(1.5); expect(r.b.access).toEqual({ cost: false, margin: false })
    expect((await run(mkAdmin({ tabs: ['inventory:demand:marketing'] }), { part: 'history', product: 'x' })).c).toBe(200)
  })
  it('marketing + P&L sees CM1; neither key gets 403', async () => {
    const r = await run(mkAdmin({ tabs: ['inventory:demand:marketing', 'pnl:amazon'] }))
    expect(r.b.skus[0].cm1PerUnit).toBeUndefined(); expect(r.b.skus[0].cm1Pct).toBe(0.01)
    expect((await run(mkAdmin({ tabs: ['inventory:cost', 'inventory:sales'] }))).c).toBe(403)
  })
})
describe('/api/demand-plan', () => {
  it('401 without a session, 403 without the key, 200 with it', async () => {
    expect((await call(mkAdmin(), { headers: {} })).c).toBe(401)
    expect((await call(mkAdmin({ user: false }))).c).toBe(401)
    expect((await call(mkAdmin({ tabs: ['inventory'] }))).c).toBe(403)
    const ok = await call(mkAdmin({ tabs: ['inventory:demand'] })); expect(ok.c).toBe(200); expect(ok.b.skus[0].unitCost).toBeUndefined()
    const adm = await call(mkAdmin({ isAdmin: true })); expect(adm.b.skus[0].cm2PerUnit).toBeUndefined()
  })
  it('rejects a bad product slug', async () => { expect((await call(mkAdmin({ isAdmin: true }), { query: { part: 'history', product: '../x' } })).c).toBe(400) })
  it('permission map: its own key only', () => { expect(requirementFor('/api/demand-plan').specs).toEqual(['inventory:demand', 'inventory:demand:marketing']) })
})

describe('real nightly files (when built)', () => {
  it('summary + history load through the API handler and history is addressed by slug', async () => {
    const fs = await import('node:fs')
    if (!fs.existsSync('api/data/demand/summary.json.gz')) return
    const admin = mkAdmin({ isAdmin: true })
    const run = async query => { let out = {}; const res = { setHeader() {}, status: c => ({ json: b => { out = { c, b } } }) }; await handler({ method: 'GET', headers: { authorization: 'Bearer x' }, query }, res, { admin }); return out }
    const s = await run({ part: 'summary' }); expect(s.c).toBe(200); expect(s.b.skus.length).toBeGreaterThan(100)
    const p = s.b.products.find(x => x.slug); const h = await run({ part: 'history', product: p.slug })
    expect(h.c).toBe(200); expect(Array.isArray(h.b.weeks)).toBe(true)
    expect((await run({ part: 'history', product: p.key })).c).toBe(400)   // a raw key (with ::) is not a valid file name
  })
})
