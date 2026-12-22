import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import { statusFor, statusColor } from './config/metricTargets.js'
import { SALES_MOBILE } from './sales/mobileChannelConfig.js'
import { gateAdsPayload, callerAccess } from '../api/_overviewGate.js'
import { accessMarker, withAccessMarker, ADMIN_CHECK_FAILURES } from '../api/_overviewSections.js'
import { accessFailedFor } from './overview/accessFailure.js'
import { overviewSectionsFor } from './overview/sectionAccess.js'

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')

describe('item 2: DOI and RTO colours moved into statusFor, same thresholds as the old inline rules', () => {
  const dois = [-1, 0, 1, 2, 2.01, 10, 14.99, 15, 15.01, 16, 45, 45.5, 120]
  it('doiTile = old "doi <= 15 is red" (phone tile + desktop page)', () => {
    for (const d of dois) expect([d, statusFor('doiTile', d) === 'bad']).toEqual([d, d <= 15])
  })
  it('doiBand = old <=2 red / <=15 amber / else green', () => {
    const old = d => (d <= 2 ? 'bad' : d <= 15 ? 'warn' : 'good')
    for (const d of dois) expect([d, statusFor('doiBand', d)]).toEqual([d, old(d)])
    expect(statusColor(statusFor('doiBand', 1))).toBeTruthy()
  })
  it('rtoPctAllShipments = old "rto % > 15 is red", never amber', () => {
    for (const v of [0, 5, 10, 14.99, 15, 15.01, 22]) { const s = statusFor('rtoPctAllShipments', v); expect([v, s === 'bad']).toEqual([v, v > 15]); expect(s).not.toBe('warn') }
  })
  it('the desktop RTO key and other targets are untouched', () => {
    expect(statusFor('rtoPct', 9.4)).toBe('warn'); expect(statusFor('rtoPct', 9.6)).toBe('bad'); expect(statusFor('returnPct', 16.5)).toBe('good')
    expect(statusFor('delPct', 89.5)).toBe('warn')   // exclusive comparisons still exclusive
  })
  it('phone, desktop and the old Logistics page read the one function (no inline 15 left)', () => {
    expect(read('./inventory/mobile/InventoryHealthMobile.jsx')).toMatch(/statusFor\('doiTile', doi\)/)
    expect(read('./inventory/InventoryHealthPage.jsx')).toMatch(/statusFor\('doiTile', data\.summary\.doi\)/)
    expect(read('./App.jsx')).toMatch(/statusFor\('doiBand', top30SkuDoi\.doi\)/)
    expect(read('./App.jsx')).toMatch(/statusFor\('rtoPctAllShipments'/)
    expect(read('./inventory/mobile/InventoryHealthMobile.jsx')).not.toMatch(/doi <= 15/)
    expect(read('./inventory/InventoryHealthPage.jsx')).not.toMatch(/summary\.doi <= 15/)
  })
})

describe('item 1: quick commerce tiles', () => {
  it('Blinkit, Instamart, Zepto: Units swapped out (Orders = units), Avg net/day kept, GST in, even count', () => {
    for (const k of ['blinkit', 'instamart', 'zepto']) {
      const t = SALES_MOBILE[k].tiles
      expect(t).not.toContain('units'); expect(t).toContain('dailyNet'); expect(t).toContain('gst'); expect(t.length % 2).toBe(0)
    }
  })
  it('Vendor Central keeps its tiles (no other desktop metric to pair with)', () => { expect(SALES_MOBILE['amazon:vc'].tiles).toContain('units'); expect(SALES_MOBILE['amazon:vc'].tiles.length % 2).toBe(0) })
  it('every config is still even', () => { for (const [k, c] of Object.entries(SALES_MOBILE)) if (c.tiles) expect([k, c.tiles.length % 2]).toEqual([k, 0]) })
})

describe('item 4: phone tile label', () => {
  it('phone says Ship-ready cover, desktop keeps Ready-to-ship cover', () => {
    expect(read('./inventory/mobile/InventoryHealthMobile.jsx')).toMatch(/label: 'Ship-ready cover'/)
    expect(read('./inventory/desktop/health/HealthDesktopV2.jsx')).toMatch(/label="Ready-to-ship cover"/)
  })
})

describe('item 5: server marker', () => {
  const run = async (prof, { perms = [], profErr = null, permErr = null, userOk = true } = {}) => {
    const db = { auth: { getUser: async () => (userOk ? { data: { user: { id: 'u-1' } }, error: null } : { data: null, error: { message: 'x' } }) },
      from: t => ({ select: () => ({ eq: t === 'user_profiles' ? () => ({ maybeSingle: async () => ({ data: prof, error: profErr }) }) : async () => ({ data: perms, error: permErr }) }) }) }
    let sent = null; const res = { json: b => { sent = b; return res } }
    await gateAdsPayload({ headers: { authorization: 'Bearer x' } }, res, db)
    res.json({ totalRev: 10, ads: { a: 1 }, pnlAdSpendMap: {}, pnlRawAdSpend: [] })
    return sent
  }
  it('active admin: nothing stripped, no marker', async () => {
    const out = await run({ is_admin: true, is_active: true })
    expect(out.ads).toBeTruthy(); expect(out._access).toBeUndefined(); expect(out.adsWithheld).toBeUndefined()
  })
  it('profile missing -> stripped + marker profile_missing, ad/customer both flagged, warning logs reason and uid only', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const out = await run(null)
    expect(out.ads).toBeUndefined(); expect(out.adsWithheld).toBe(true); expect(out._access).toEqual({ stripped: ['ads', 'customers'], reason: 'profile_missing' })
    const line = String(warn.mock.calls.at(-1)[0]); expect(line).toMatch(/^\[permission\]/); expect(line).toContain('profile_missing'); expect(line).toContain('u-1'); expect(line).not.toMatch(/@|Bearer|token/i)
    warn.mockRestore()
  })
  it('admin but inactive -> inactive', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const out = await run({ is_admin: true, is_active: null }); expect(out._access.reason).toBe('inactive'); expect(out.ads).toBeUndefined(); warn.mockRestore()
  })
  it('read error -> profile_read_error (still fail closed)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const out = await run(null, { profErr: { message: 'boom' } }); expect(out._access.reason).toBe('profile_read_error'); expect(out.ads).toBeUndefined(); warn.mockRestore()
  })
  it('a plain person without the key: stripped as before, reason not_admin_no_key, ads only', async () => {
    const out = await run({ is_admin: false, is_active: true }, { perms: [{ tab: 'overview' }] })
    expect(out.ads).toBeUndefined(); expect(out._access).toEqual({ stripped: ['ads'], reason: 'not_admin_no_key' })
  })
  it('a person who may read ads (overview:ads) gets everything and no marker', async () => {
    const out = await run({ is_admin: false, is_active: true }, { perms: [{ tab: 'overview' }, { tab: 'overview:ads' }] })
    expect(out.ads).toBeTruthy(); expect(out._access).toBeUndefined()
  })
  it('additive only: every other field of the answer is unchanged', () => {
    const b = { totalRev: 5, chMap: { a: 1 } }; const o = withAccessMarker(b, { reason: 'inactive' })
    expect({ ...o, _access: undefined }).toEqual({ ...b, _access: undefined }); expect(b._access).toBeUndefined()
  })
  it('callerAccess reports the reason for each failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mk = prof => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } }, error: null }) }, from: t => ({ select: () => ({ eq: t === 'user_profiles' ? () => ({ maybeSingle: async () => ({ data: prof }) }) : async () => ({ data: [] }) }) }) })
    expect((await callerAccess({ headers: {} }, mk(null))).reason).toBe('profile_missing')
    expect((await callerAccess({ headers: {} }, mk({ is_admin: true, is_active: false }))).reason).toBe('inactive')
    expect((await callerAccess({ headers: {} }, mk({ is_admin: true, is_active: true }))).admin).toBe(true)
    warn.mockRestore()
  })
})

describe('item 5: client card rule, every role row', () => {
  const rows = [
    { name: 'admin, check ok', isAdmin: true, tabs: null, marker: undefined, ads: false, customers: false },
    { name: 'admin, profile missing on server', isAdmin: true, tabs: null, marker: accessMarker({ reason: 'profile_missing' }), ads: true, customers: true },
    { name: 'admin, inactive on server', isAdmin: true, tabs: null, marker: accessMarker({ reason: 'inactive' }), ads: true, customers: true },
    { name: 'admin, read error', isAdmin: true, tabs: null, marker: accessMarker({ reason: 'profile_read_error' }), ads: true, customers: true },
    { name: 'admin, server says not admin', isAdmin: true, tabs: null, marker: accessMarker({ reason: 'not_admin_no_key' }), ads: true, customers: false },
    { name: 'overview only (not permitted: card hidden)', isAdmin: false, tabs: ['overview'], marker: accessMarker({ reason: 'not_admin_no_key' }), ads: false, customers: false },
    { name: 'overview + ads key, server read error', isAdmin: false, tabs: ['overview', 'overview:ads'], marker: accessMarker({ reason: 'profile_read_error' }), ads: true, customers: false },
    { name: 'overview + customers key, profile missing', isAdmin: false, tabs: ['overview', 'overview:customers'], marker: accessMarker({ reason: 'profile_missing' }), ads: false, customers: true },
    { name: 'all keys, check ok', isAdmin: false, tabs: ['overview', 'overview:ads', 'overview:customers'], marker: undefined, ads: false, customers: false },
    { name: 'no overview key at all', isAdmin: false, tabs: ['sales:all'], marker: accessMarker({ reason: 'profile_missing' }), ads: false, customers: false },
  ]
  for (const r of rows) it(r.name, () => {
    const sections = overviewSectionsFor({ isAdmin: r.isAdmin, tabs: r.tabs })
    expect(accessFailedFor('ads', { marker: r.marker, isAdmin: r.isAdmin, sections })).toBe(r.ads)
    expect(accessFailedFor('customers', { marker: r.marker, isAdmin: r.isAdmin, sections })).toBe(r.customers)
  })
  it('failure list is the three spec reasons', () => { expect(ADMIN_CHECK_FAILURES).toEqual(['profile_missing', 'inactive', 'profile_read_error']) })
  it('phone and desktop both draw the message and the card text is the one string', () => {
    expect(read('./App.jsx')).toMatch(/accessFailed\?\.ads/); expect(read('./overview/desktop/MarketingCustomers.jsx')).toMatch(/accessFailed\?\.ads/)
    expect(read('./overview/accessFailure.js')).toContain('Access check failed. Contact admin')
  })
})
