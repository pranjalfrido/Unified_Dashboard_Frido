import { describe, it, expect } from 'vitest'
import { overviewSections, mayReadAdsData, stripAdsPayload } from '../../api/_overviewSections.js'
import { gateAdsPayload } from '../../api/_overviewGate.js'
import { requirementFor, isAllowed } from '../../api/_permissionMap.js'
import { PERMISSION_TREE, getAllLeafKeys } from '../permissionTree.js'
import { overviewSectionsFor } from './sectionAccess.js'

const S = (tabs, admin = false) => overviewSections({ admin, tabs })
const ON = (o) => Object.keys(o).filter(k => o[k])

describe('Overview section defaults (code only)', () => {
  it('admin sees everything', () => expect(ON(S([], true))).toEqual(['sales', 'ads', 'customers', 'inventory', 'logistics']))
  it('overview only: Sales + Logistics', () => expect(ON(S(['overview']))).toEqual(['sales', 'logistics']))
  it('no overview key: nothing', () => expect(ON(S(['sales:all', 'overview:ads']))).toEqual([]))
  it('ads, customers need their key', () => expect(ON(S(['overview', 'overview:ads', 'overview:customers']))).toEqual(['sales', 'ads', 'customers', 'logistics']))
  it('inventory: Inventory page access or own key', () => {
    expect(S(['overview', 'inventory']).inventory).toBe(true)
    expect(S(['overview', 'inventory:inward']).inventory).toBe(true)
    expect(S(['overview', 'overview:inventory']).inventory).toBe(true)
    expect(S(['overview', 'ads:all']).inventory).toBe(false)
  })
  it('app wrapper: null tabs = all, admin = all', () => {
    expect(ON(overviewSectionsFor({ isAdmin: false, tabs: null }))).toHaveLength(5)
    expect(ON(overviewSectionsFor({ isAdmin: true, tabs: ['overview'] }))).toHaveLength(5)
    expect(ON(overviewSectionsFor({ isAdmin: false, tabs: ['overview'] }))).toEqual(['sales', 'logistics'])
  })
  it('the permission screen lists every section key', () => {
    const keys = getAllLeafKeys(PERMISSION_TREE.find(n => n.key === 'overview'))
    expect(keys).toEqual(['overview', 'overview:sales', 'overview:ads', 'overview:customers', 'overview:inventory', 'overview:logistics', 'overview:targets'])
  })
})

describe('server: files and routes of each section', () => {
  const can = (path, tabs, method = 'GET') => isAllowed(requirementFor(path, method).specs, { admin: false, tabs })
  it('customers data needs overview:customers (or the Customer page)', () => {
    for (const p of ['/api/customer', '/customer-data.json']) {
      const m = p.startsWith('/api') ? 'POST' : 'GET'
      expect(can(p, ['overview'], m)).toBe(false)
      expect(can(p, ['overview', 'overview:customers'], m)).toBe(true)
      expect(can(p, ['customer'], m)).toBe(true)
    }
  })
  it('inventory snapshot files need an Inventory page or overview:inventory', () => {
    for (const p of ['/inv-data-7d.json', '/sales-alloc-data.json']) {
      expect(can(p, ['overview'])).toBe(false)
      expect(can(p, ['overview', 'overview:inventory'])).toBe(true)
      expect(can(p, ['overview', 'inventory'])).toBe(true)
    }
  })
  it('ads cache needs overview:ads or an Ads page', () => {
    expect(can('/ads-data.json', ['overview'])).toBe(false)
    expect(can('/ads-data.json', ['overview', 'overview:ads'])).toBe(true)
    expect(can('/ads-data.json', ['ads:all'])).toBe(true)
  })
  it('sales and logistics stay open with the Overview key', () => {
    expect(can('/api/logistics', ['overview'], 'POST')).toBe(true)
    expect(can('/logistics-data.json', ['overview'])).toBe(true)
    expect(isAllowed(requirementFor('/api/bq', 'POST', { phase: 'fast' }).specs, { admin: false, tabs: ['overview'] })).toBe(true)
  })
})

describe('server: ad spend leaves /api/bq only for people who may read it', () => {
  const payload = { totalRev: 10, chMap: { Shopify: { rev: 1 } }, cred: { totals: {} }, ads: { totals: [{ platform: 'Meta', spend: 5 }] }, pnlAdSpendMap: { a: 1 }, pnlRawAdSpend: [1] }
  it('mayReadAdsData', () => {
    expect(mayReadAdsData({ tabs: ['overview'] })).toBe(false)
    expect(mayReadAdsData({ tabs: ['overview', 'sales:all', 'customer'] })).toBe(false)
    expect(mayReadAdsData({ tabs: ['overview', 'overview:ads'] })).toBe(true)
    expect(mayReadAdsData({ tabs: ['ads:amazon'] })).toBe(true)
    expect(mayReadAdsData({ tabs: ['pnl:all'] })).toBe(true)
    expect(mayReadAdsData({ tabs: ['pnl:product-cost:domestic'] })).toBe(false)
    expect(mayReadAdsData({ admin: true, tabs: [] })).toBe(true)
  })
  it('stripAdsPayload keeps the rest and leaves the cached original untouched', () => {
    const out = stripAdsPayload(payload)
    expect(out.ads).toBeUndefined(); expect(out.pnlAdSpendMap).toBeUndefined(); expect(out.pnlRawAdSpend).toBeUndefined()
    expect(out.totalRev).toBe(10); expect(out.cred).toEqual({ totals: {} }); expect(out.adsWithheld).toBe(true)
    expect(payload.ads).toBeDefined()
  })
  const fakeDb = (admin, tabs, ok = true) => ({
    auth: { getUser: async () => ({ data: { user: ok ? { id: 'u1' } : null }, error: ok ? null : new Error('bad') }) },
    from: t => ({ select: () => (t === 'user_profiles'
      ? { eq: () => ({ maybeSingle: async () => ({ data: { is_admin: admin, is_active: true } }) }) }
      : { eq: async () => ({ data: tabs.map(tab => ({ tab })) }) }) }),
  })
  const run = async db => { let sent = null; const res = { json: b => { sent = b; return res } }; await gateAdsPayload({ headers: { authorization: 'Bearer x' } }, res, db); res.json(payload); return sent }
  it('Overview-only person: no ad fields in the response', async () => { const r = await run(fakeDb(false, ['overview'])); expect(r.ads).toBeUndefined(); expect(r.totalRev).toBe(10) })
  it('with overview:ads: full response', async () => { const r = await run(fakeDb(false, ['overview', 'overview:ads'])); expect(r.ads).toBeDefined() })
  it('admin: full response', async () => { const r = await run(fakeDb(true, [])); expect(r.ads).toBeDefined() })
  it('unidentifiable caller: fails closed', async () => { const r = await run(fakeDb(false, ['overview', 'overview:ads'], false)); expect(r.ads).toBeUndefined() })
})

describe('CRED ad spend inside the cred block', () => {
  const cred = { totals: { rev: 5, orders: 2 }, additionalSpend: 9000, additionalSpendByProduct: { Pillow: { '2026-12-01': 10 } }, dailyByCategory: [{ date: '2026-12-01', category: 'Pillows', rev: 5, spend: 3 }], byCategory: [{ category: 'Pillows', rev: 5 }] }
  const full = { totalRev: 10, cred, ads: { totals: [] } }
  it('stripped copy has no CRED ad fields and keeps CRED sales', () => {
    const out = stripAdsPayload(full)
    expect('additionalSpend' in out.cred).toBe(false)
    expect('additionalSpendByProduct' in out.cred).toBe(false)
    expect(out.cred.dailyByCategory[0]).toEqual({ date: '2026-12-01', category: 'Pillows', rev: 5 })
    expect(out.cred.totals).toEqual({ rev: 5, orders: 2 })
    expect(out.cred.byCategory).toEqual(cred.byCategory)
    expect(JSON.stringify(out).includes('additionalSpend')).toBe(false)
  })
  it('a cred-only phase answer is stripped too, and the original is untouched', () => {
    const out = stripAdsPayload({ cred })
    expect('additionalSpend' in out.cred).toBe(false)
    expect(cred.additionalSpend).toBe(9000); expect(cred.dailyByCategory[0].spend).toBe(3)
  })
  it('people with ad rights get the full cred block (same object, nothing removed)', async () => {
    const db = { auth: { getUser: async () => ({ data: { user: { id: 'u' } }, error: null }) }, from: t => ({ select: () => (t === 'user_profiles' ? { eq: () => ({ maybeSingle: async () => ({ data: { is_admin: false, is_active: true } }) }) } : { eq: async () => ({ data: [{ tab: 'overview' }, { tab: 'overview:ads' }] }) }) }) }
    let sent = null; const res = { json: b => { sent = b; return res } }
    await gateAdsPayload({ headers: { authorization: 'Bearer x' } }, res, db); res.json(full)
    expect(sent.cred.additionalSpend).toBe(9000); expect(sent.cred.dailyByCategory[0].spend).toBe(3)
  })
})
