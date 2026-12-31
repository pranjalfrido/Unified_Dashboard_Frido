import { describe, it, expect } from 'vitest'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'

// Courier allocation reads public/alloc/*.json. Own key ('logistics:courier-alloc'), granted independently of
// Logistics > Cost Analytics; everyone else gets 401/403 from the middleware.
const PEOPLE = {
  admin: { admin: true, tabs: [] },
  allocUser: { admin: false, tabs: ['logistics:courier-alloc'] },
  costOnly: { admin: false, tabs: ['logistics:cost:all'] },
  perfOnly: { admin: false, tabs: ['logistics'] },
  none: { admin: false, tabs: [] },
  salesOnly: { admin: false, tabs: ['sales:all'] },
}
const FILES = ['/alloc/index.json', '/alloc/accounts/Delhivery.json', '/alloc/accounts/Bluedart_b2c.json']
const ok = (who, path) => isAllowed(requirementFor(path, 'GET').specs, PEOPLE[who])

describe('/alloc/*.json access', () => {
  it('uses its own requirement, separate from Cost Analytics', () => {
    const alloc = requirementFor('/logistics-cost-data.json', 'GET').specs
    expect(alloc).toEqual(['logistics:cost*'])
    const courierAlloc = ['logistics:courier-alloc']
    for (const f of FILES) expect(requirementFor(f, 'GET').specs).toEqual(courierAlloc)
    expect(requirementFor('/api/courier-allocation', 'POST').specs).toEqual(courierAlloc)
  })
  it('admin: every file', () => { for (const f of FILES) expect(ok('admin', f)).toBe(true) })
  it('courier-alloc user: every file', () => {
    for (const f of FILES) expect(ok('allocUser', f)).toBe(true)
  })
  it('a user without the courier-alloc key (Cost only, Performance only, other pages): refused', () => {
    for (const w of ['none', 'perfOnly', 'salesOnly', 'costOnly']) for (const f of FILES) expect(ok(w, f)).toBe(false)
  })
  it('other files under /alloc/ that are not .json stay admin only', () => {
    expect(ok('allocUser', '/alloc/x.csv')).toBe(false)
  })
})
