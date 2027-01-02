import { describe, it, expect } from 'vitest'
import handler, { loadTargetsFile } from '../api/targets.js'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'
import { existsSync } from 'node:fs'

const client = ({ prof = { is_admin: false, is_active: true }, tabs = [] } = {}) => ({
  auth: { getUser: async t => (t === 'good' ? { data: { user: { id: 'u1' } }, error: null } : { data: null, error: { message: 'bad' } }) },
  from: table => ({ select: () => ({ eq: () => (table === 'user_profiles' ? { maybeSingle: async () => ({ data: prof, error: null }) } : Promise.resolve({ data: tabs.map(tab => ({ tab })), error: null })) }) }),
})
const mkRes = () => { const r = { code: 0, body: null, headers: {}, setHeader(k, v) { r.headers[k] = v }, status(c) { r.code = c; return r }, json(b) { r.body = b; return r } }; return r }
const call = async (headers, c) => { const res = mkRes(); await handler({ method: 'GET', headers }, res, { admin: c }); return res }

describe('/api/targets', () => {
  it('no session / bad token -> 401, no numbers', async () => {
    expect((await call({}, client())).code).toBe(401)
    const r = await call({ authorization: 'Bearer nope' }, client()); expect(r.code).toBe(401); expect(r.body.months).toBeUndefined()
  })
  it('signed in without a P&L tab -> 403 (Overview Sales alone, or the retired overview:targets key, is not enough)', async () => {
    for (const tabs of [[], ['overview'], ['overview', 'overview:sales'], ['sales:all'], ['overview', 'ask'], ['overview', 'overview:targets'], ['overview', 'overview:sales', 'overview:targets']]) {
      const r = await call({ authorization: 'Bearer good' }, client({ tabs })); expect(r.code).toBe(403); expect(r.body.months).toBeUndefined()
    }
  })
  it('inactive -> 403; admin and a P&L tab holder get the months', async () => {
    expect((await call({ authorization: 'Bearer good' }, client({ prof: { is_admin: false, is_active: false } }))).code).toBe(403)
    for (const c of [client({ prof: { is_admin: true, is_active: true } }), client({ tabs: ['overview', 'pnl:amazon'] })]) {
      const r = await call({ authorization: 'Bearer good' }, c)
      expect(r.code).toBe(200); expect(r.headers['Cache-Control']).toBe('no-store')
      expect(Object.keys(r.body.months)).toHaveLength(13); expect(r.body.months['2027-01']).toBeGreaterThan(5e8); expect(r.body.months['2026-12']).toBe(541700000)
    }
  })
  it('the FY total is ₹774.5 Cr and the file is not in public/', () => {
    const f = loadTargetsFile(), total = Object.entries(f.months).filter(([k]) => k.startsWith('2027')).reduce((s, [, v]) => s + v, 0)
    expect(total / 1e7).toBeCloseTo(774.46, 1); expect(f.months['2026-12']).toBe(541700000)
    expect(f.notes).toMatch(/netRevenueCalc/)
    expect(existsSync(new URL('../public/net_revenue_2027.json', import.meta.url))).toBe(false)
  })
  it('the permission map ties the route to P&L tabs only', () => {
    const { specs } = requirementFor('/api/targets')
    expect(specs).toEqual(['pnl-channel'])
    expect(isAllowed(specs, { admin: false, tabs: ['pnl:myntra'] })).toBe(true)
    expect(isAllowed(specs, { admin: false, tabs: ['pnl:product-cost:domestic'] })).toBe(false)
    expect(isAllowed(specs, { admin: false, tabs: ['overview', 'overview:sales'] })).toBe(false)
    expect(isAllowed(specs, { admin: false, tabs: ['overview:targets'] })).toBe(false)
    expect(isAllowed(specs, { admin: true, tabs: [] })).toBe(true)
  })
})
