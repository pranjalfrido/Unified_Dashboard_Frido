import { describe, it, expect } from 'vitest'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'

// Courier allocation reads public/alloc/*.json. Same key as Logistics > Cost Analytics (logistics:cost*), so whoever can open
// Cost can open Courier allocation; everyone else gets 401/403 from the middleware.
const PEOPLE = {
  admin: { admin: true, tabs: [] },
  costUser: { admin: false, tabs: ['logistics:cost:all'] },
  costB2cOnly: { admin: false, tabs: ['logistics:cost:b2c'] },
  perfOnly: { admin: false, tabs: ['logistics'] },
  none: { admin: false, tabs: [] },
  salesOnly: { admin: false, tabs: ['sales:all'] },
}
const FILES = ['/alloc/index.json', '/alloc/accounts/Delhivery.json', '/alloc/accounts/Bluedart_b2c.json']
const ok = (who, path) => isAllowed(requirementFor(path, 'GET').specs, PEOPLE[who])

describe('/alloc/*.json access', () => {
  it('uses the same requirement as the Cost Analytics data and /api/courier-allocation', () => {
    const cost = requirementFor('/logistics-cost-data.json', 'GET').specs
    expect(cost).toEqual(['logistics:cost*'])
    for (const f of FILES) expect(requirementFor(f, 'GET').specs).toEqual(cost)
    expect(requirementFor('/api/courier-allocation', 'POST').specs).toEqual(cost)
  })
  it('admin: every file', () => { for (const f of FILES) expect(ok('admin', f)).toBe(true) })
  it('logistics (Cost) user: every file, also with only one Cost sub-tab', () => {
    for (const f of FILES) { expect(ok('costUser', f)).toBe(true); expect(ok('costB2cOnly', f)).toBe(true) }
  })
  it('a user without access (no key, Performance only, other pages): refused', () => {
    for (const w of ['none', 'perfOnly', 'salesOnly']) for (const f of FILES) expect(ok(w, f)).toBe(false)
  })
  it('other files under /alloc/ that are not .json stay admin only', () => {
    expect(ok('costUser', '/alloc/x.csv')).toBe(false)
  })
})
