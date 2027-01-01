import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { statusFor, metricStatus, desktopStatus, channelReturnStatus, METRIC_TARGETS, DESKTOP_METRIC_TARGETS, returnPctByChannel } from './config/metricTargets.js'
import { returnStatus } from './overview/desktop/productsStatesData.js'
import { SALES_MOBILE } from './sales/mobileChannelConfig.js'
import { overviewSectionsFor } from './overview/sectionAccess.js'
import { overviewSections } from '../api/_overviewSections.js'
import { logisticsPhoneTabs, hasCostAccess, hasCourierAllocAccess } from './responsive/logisticsTabs.js'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'
import { gateAdsPayload } from '../api/_overviewGate.js'

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

describe('item 2: one status rule per metric', () => {
  it('Return % 16.5 is the same colour on every page (Overview phone, Sales Overall, desktop cards, product rows)', () => {
    const all = [metricStatus('returnPct', 16.5), desktopStatus('returnPct', 16.5), statusFor('returnPct', 16.5), returnStatus(16.5)]
    expect(new Set(all).size).toBe(1)
    expect(all[0]).toBe('good') // approved desktop bars: amber 19.5, red 22
  })
  it('the rule is the limit table, direction aware, both edges', () => {
    const t = DESKTOP_METRIC_TARGETS.returnPct
    expect(statusFor('returnPct', t.amber)).toBe('good'); expect(statusFor('returnPct', t.amber + 0.1)).toBe('warn')
    expect(statusFor('returnPct', t.red)).toBe('warn'); expect(statusFor('returnPct', t.red + 0.1)).toBe('bad')
    const d = DESKTOP_METRIC_TARGETS.delPct // higher is better
    expect(statusFor('delPct', d.amber + 1)).toBe('good'); expect(statusFor('delPct', d.red - 1)).toBe('bad'); expect(statusFor('delPct', (d.amber + d.red) / 2)).toBe('warn')
  })
  it('no target / no value is neutral', () => {
    expect(statusFor('rasr', 50)).toBe(null); expect(statusFor('deadStockUnits', 5)).toBe(null)
    expect(statusFor('returnPct', null)).toBe(null); expect(statusFor('returnPct', NaN)).toBe(null); expect(statusFor('nope', 3)).toBe(null)
  })
  it('channel context: the same value reads against that channel limit, on phone and desktop alike', () => {
    for (const [ch, lim] of Object.entries(returnPctByChannel)) {
      expect(statusFor('returnPct', lim.red + 0.5, { channel: ch })).toBe('bad')
      expect(statusFor('returnPct', lim.amber + 0.1, { channel: ch })).toBe('warn')
      expect(statusFor('returnPct', lim.amber - 0.1, { channel: ch })).toBe('good')
      expect(channelReturnStatus(ch, lim.red + 0.5)).toBe(statusFor('returnPct', lim.red + 0.5, { channel: ch }))
    }
    expect(statusFor('returnPct', 16.5, { channel: 'Flipkart' })).toBe('bad')
    expect(statusFor('returnPct', 16.5, { channel: 'Shopify' })).toBe('good')
  })
  it('every metric key resolves the same through the phone and desktop entry points', () => {
    for (const k of new Set([...Object.keys(METRIC_TARGETS), ...Object.keys(DESKTOP_METRIC_TARGETS)])) for (const v of [0, 1, 5, 9, 12, 18, 21, 30, 60, 85, 95, 300]) expect(metricStatus(k, v)).toBe(desktopStatus(k, v))
  })
  it('no page keeps its own Return % thresholds (15 / 8 colours) any more', () => {
    const app = read('./App.jsx')
    expect(app).not.toMatch(/ReturnPct > 15/); expect(app).not.toMatch(/v > 15 \? C\.red/); expect(app).not.toMatch(/chReturnPct > 15/)
    for (const f of ['./overview/ChannelScorecardMobile.jsx', './overview/desktop/productsStatesData.js']) expect(read(f)).not.toMatch(/> ?15\b/)
  })
})

describe('item 1: even tile counts', () => {
  it('every Sales phone channel config has an even tile count', () => {
    for (const [k, c] of Object.entries(SALES_MOBILE)) if (c.tiles) expect([k, c.tiles.length % 2]).toEqual([k, 0])
  })
  it('Units was added to the channels that had an odd count', () => { for (const k of ['all', 'shopify', 'ebo', 'amazon:all', 'amazon:sc', 'amazon:vc', 'myntra', 'offline']) expect(SALES_MOBILE[k].tiles).toContain('units') })
  it('Overview adds Avg net/day through the same function as Sales', () => {
    const app = read('./App.jsx'); const par = read('./sales/salesParityMobile.js')
    expect(app).toMatch(/dailyNetTile\(\{ netRev: netRevenueCalc/); expect(par).toMatch(/export function dailyNetTile/)
  })
})

describe('item 3: Courier allocation is the third Logistics sub-tab', () => {
  const ids = t => logisticsPhoneTabs(t).map(x => x.id)
  it('admin (all keys, or null) sees all three, in order', () => {
    expect(ids(null)).toEqual(['logistics', 'logistics-cost', 'courier-allocation'])
    expect(ids(['overview', 'logistics', 'logistics:cost', 'logistics:cost:all', 'logistics:courier-alloc'])).toEqual(['logistics', 'logistics-cost', 'courier-allocation'])
  })
  it('same keys as the desktop page and the server', () => {
    expect(ids(['logistics'])).toEqual(['logistics'])
    expect(ids(['logistics:cost:b2c'])).toEqual(['logistics-cost'])
    expect(ids(['logistics:courier-alloc'])).toEqual(['courier-allocation'])
    expect(ids(['sales:all'])).toEqual([])
    for (const tabs of [['logistics'], ['logistics:cost:all'], ['logistics:cost:b2b'], ['logistics:courier-alloc'], ['sales:all'], []]) {
      const server = isAllowed(requirementFor('/api/courier-allocation', 'POST').specs, { admin: false, tabs })
      expect(logisticsPhoneTabs(tabs).some(t => t.id === 'courier-allocation')).toBe(server)
      expect(hasCourierAllocAccess(tabs)).toBe(server)
    }
    expect(isAllowed(requirementFor('/api/courier-allocation', 'POST').specs, { admin: true, tabs: [] })).toBe(true)
  })
  it('the launcher lists Courier Allocation under the same gate', () => {
    expect(read('./responsive/navConfig.js')).toMatch(/id: 'courier-allocation'/)
    expect(read('./App.jsx')).toMatch(/id === 'courier-allocation'\) return hasCourierAllocAccess/)
  })
})

describe('item 4: Overview sections, every role row, phone and desktop use the same function', () => {
  const ROWS = [
    ['admin (is_admin, explicit tab list)', { isAdmin: true, tabs: ['overview'] }, 'sales ads customers inventory logistics'],
    ['admin (tabs null)', { isAdmin: true, tabs: null }, 'sales ads customers inventory logistics'],
    ['admin whose tab list is empty', { isAdmin: true, tabs: [] }, 'sales ads customers inventory logistics'],
    ['overview only', { isAdmin: false, tabs: ['overview'] }, 'sales logistics'],
    ['overview + overview:ads', { isAdmin: false, tabs: ['overview', 'overview:ads'] }, 'sales ads logistics'],
    ['overview + overview:customers', { isAdmin: false, tabs: ['overview', 'overview:customers'] }, 'sales customers logistics'],
    ['overview + overview:inventory', { isAdmin: false, tabs: ['overview', 'overview:inventory'] }, 'sales inventory logistics'],
    ['overview + inventory page key', { isAdmin: false, tabs: ['overview', 'inventory'] }, 'sales inventory logistics'],
    ['overview + inventory:inward', { isAdmin: false, tabs: ['overview', 'inventory:inward'] }, 'sales inventory logistics'],
    ['overview + ads:all (Ads page, no section key)', { isAdmin: false, tabs: ['overview', 'ads:all'] }, 'sales logistics'],
    ['no overview key', { isAdmin: false, tabs: ['sales:all', 'overview:ads'] }, ''],
    ['unloaded access (null tabs)', { isAdmin: false, tabs: null }, 'sales ads customers inventory logistics'],
  ]
  for (const [name, who, want] of ROWS) {
    it(name, () => {
      const on = o => Object.keys(o).filter(k => o[k]).join(' ')
      expect(on(overviewSectionsFor(who))).toBe(want)
    })
  }
  it('the server function agrees for admin, whatever the tab list', () => {
    for (const tabs of [[], ['overview'], null]) expect(Object.values(overviewSections({ admin: true, tabs })).every(Boolean)).toBe(true)
  })
  it('phone and desktop Overview receive the same sections object', () => {
    const app = read('./App.jsx')
    expect((app.match(/sections=\{ovSections\}/g) || []).length).toBeGreaterThanOrEqual(3)
    expect(app).toMatch(/isAdmin: !!profile\?\.is_admin, tabs: allowedTabs/)
  })
  it('server: admin gets the whole payload, ad fields and cred spend included', async () => {
    const payload = { totalRev: 10, ads: { totals: [{ spend: 5 }] }, pnlAdSpendMap: { a: 1 }, pnlRawAdSpend: [1], cred: { additionalSpend: 9, dailyByCategory: [{ spend: 3 }] } }
    const db = { auth: { getUser: async () => ({ data: { user: { id: 'u' } }, error: null }) }, from: t => ({ select: () => (t === 'user_profiles' ? { eq: () => ({ maybeSingle: async () => ({ data: { is_admin: true, is_active: true } }) }) } : { eq: async () => ({ data: [] }) }) }) }
    let sent = null; const res = { json: b => { sent = b; return res } }
    await gateAdsPayload({ headers: { authorization: 'Bearer x' } }, res, db); res.json(payload)
    expect(sent).toEqual(payload)
  })
})
