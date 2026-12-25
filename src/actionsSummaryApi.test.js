import { describe, it, expect } from 'vitest'
import handler, { filterSummary } from '../api/actions-summary.js'
import { makeCan } from './actions/actionModel.js'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'

const SUMMARY = {
  asOf: '2026-12-24T01:00:00Z',
  coverage: { included: ['sales', 'inventory-health'], missing: { pnl: 'built in the browser' } },
  actions: [
    { id: 'a-sales', severity: 'bad', owner: 'Sales', problem: 'p', action: 'x', perm: 'sales:amazon', impactInr: 5 },
    { id: 'a-inv', severity: 'bad', owner: 'Supply', problem: 'p', action: 'x', perm: ['inventory', 'inventory:sales'], impactInr: 4 },
    { id: 'a-log', severity: 'warn', owner: 'Logistics', problem: 'p', action: 'x', perm: 'logistics', impactInr: 3 },
    { id: 'a-open', severity: 'warn', owner: 'Ops', problem: 'p', action: 'x', perm: null, impactInr: 2 },
  ],
}
const adminClient = ({ user = { id: 'u1' }, prof = { is_admin: false, is_active: true }, tabs = [] } = {}) => ({
  auth: { getUser: async t => (t === 'good' ? { data: { user }, error: null } : { data: null, error: { message: 'bad' } }) },
  from: table => ({ select: () => ({ eq: () => (table === 'user_profiles' ? { maybeSingle: async () => ({ data: prof, error: null }) } : Promise.resolve({ data: tabs.map(tab => ({ tab })), error: null })) }) }),
})
const mkRes = () => { const r = { code: 0, body: null, headers: {}, setHeader(k, v) { r.headers[k] = v }, status(c) { r.code = c; return r }, json(b) { r.body = b; return r } }; return r }
const call = async (headers, client, read = async () => SUMMARY, method = 'GET') => { const res = mkRes(); await handler({ method, headers }, res, { admin: client, readStatic: read }); return res }

describe('/api/actions-summary access', () => {
  it('no session -> 401, bad token -> 401, nothing returned', async () => {
    expect((await call({}, adminClient())).code).toBe(401)
    const r = await call({ authorization: 'Bearer nope' }, adminClient()); expect(r.code).toBe(401); expect(r.body.actions).toBeUndefined()
  })
  it('inactive user -> 403', async () => {
    expect((await call({ authorization: 'Bearer good' }, adminClient({ prof: { is_admin: false, is_active: false } }))).code).toBe(403)
  })
  it('returns only the cards the access keys allow (admin: all)', async () => {
    const ids = r => r.body.actions.map(a => a.id)
    expect(ids(await call({ authorization: 'Bearer good' }, adminClient({ prof: { is_admin: true, is_active: true } })))).toEqual(['a-sales', 'a-inv', 'a-log', 'a-open'])
    expect(ids(await call({ authorization: 'Bearer good' }, adminClient({ tabs: ['sales:amazon'] })))).toEqual(['a-sales'])
    expect(ids(await call({ authorization: 'Bearer good' }, adminClient({ tabs: ['inventory:sales', 'logistics'] })))).toEqual(['a-inv', 'a-log'])
    expect(ids(await call({ authorization: 'Bearer good' }, adminClient({ tabs: ['overview'] })))).toEqual([]) // 'a-open' has no key: admins only
  })
  it('a missing / broken file -> 503, not an empty 200', async () => {
    expect((await call({ authorization: 'Bearer good' }, adminClient(), async () => { throw new Error('x') })).code).toBe(503)
    expect((await call({ authorization: 'Bearer good' }, adminClient(), async () => ({ nope: 1 }))).code).toBe(503)
  })
  it('never cached, only GET / POST', async () => {
    const r = await call({ authorization: 'Bearer good' }, adminClient()); expect(r.headers['Cache-Control']).toBe('no-store')
    expect((await call({}, adminClient(), undefined, 'DELETE')).code).toBe(405)
  })
  it('filterSummary keeps coverage and drops unreadable cards', () => {
    const o = filterSummary(SUMMARY, makeCan({ tabs: ['logistics'] }))
    expect(o.actions.map(a => a.id)).toEqual(['a-log']); expect(o.coverage.missing.pnl).toBeTruthy()
  })
})

describe('the raw file is not served to the browser', () => {
  it('/actions-summary.json is admin only (the middleware: no session 401, non-admin refused); the route is open to Overview users', () => {
    const file = requirementFor('/actions-summary.json', 'GET').specs
    expect(file).toEqual(['admin'])
    expect(isAllowed(file, { admin: false, tabs: ['overview', 'sales', 'inventory'] })).toBe(false)
    expect(isAllowed(file, { admin: false, tabs: [] })).toBe(false)
    expect(isAllowed(file, { admin: true, tabs: [] })).toBe(true)
    const route = requirementFor('/api/actions-summary', 'GET').specs
    expect(isAllowed(route, { admin: false, tabs: ['overview'] })).toBe(true)
    expect(isAllowed(route, { admin: false, tabs: ['pnl:shopify'] })).toBe(false)
  })
})
