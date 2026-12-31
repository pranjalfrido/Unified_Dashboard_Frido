// Margin privacy (r7): no COGS / S&D / CM2 / unit cost / margin Rs for ANY user, in summary or history, at any depth.
// Only CM1 % (P&L, inventory:cost, admin) and the "Margin after" badge thresholds (everyone) survive.
import { describe, it, expect } from 'vitest'
import handler from '../../api/demand-plan.js'
import { COST_KEYS, MARGIN_KEYS, marginView, marginBadge } from './access.js'

const sku = { sku: 'A', asp: 1000, priceNow: 1000, unitCost: 300, costFrom: 'rate-card', costEstimate: true, costNote: 'est', cm1PerUnit: 400, cm2PerUnit: 350, rates: { normal: 1 }, deep: { orderCost: 9, nested: [{ unitCost: 1, cm2: 2, cogs: 3, snd: 4 }] } }
const summary = { skus: [sku, { sku: 'B', asp: 500, unitCost: null, cm1PerUnit: null, cm2PerUnit: null }], noCostSkus: 3, noCost: [{ sku: 'B' }], warnings: ['Unit cost missing for 3 SKUs', 'CM1 assumes S&D 19%', 'Lead_Time blank for 2 SKUs'], other: { margin: 5, marginPct: 0.2 } }
const history = { key: 'k', weeks: [{ w: 'x', units: 1, unitCost: 2, cm1: 1, nested: { cm2PerUnit: 1, cogs: 5 } }], cm1PerUnit: 1 }

const mkAdmin = ({ isAdmin = false, tabs = [] } = {}) => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  from: t => ({ select: () => ({ eq: () => (t === 'user_profiles' ? { maybeSingle: async () => ({ data: { is_admin: isAdmin, is_active: true } }) } : Promise.resolve({ data: tabs.map(tab => ({ tab })) })) }) }),
})
const run = async (admin, part) => {
  let out = {}
  const res = { setHeader() {}, status: c => ({ json: b => { out = { c, b } } }) }
  await handler({ method: 'GET', headers: { authorization: 'Bearer x' }, query: { part, product: 'k' } }, res, { admin, load: f => (f.startsWith('history') ? history : summary) })
  return out.b
}
const keysDeep = (v, acc = new Set()) => { if (Array.isArray(v)) v.forEach(x => keysDeep(x, acc)); else if (v && typeof v === 'object') for (const k of Object.keys(v)) { acc.add(k); keysDeep(v[k], acc) } return acc }
const BANNED = [...COST_KEYS, ...MARGIN_KEYS]

const USERS = { 'P&L user': { tabs: ['inventory:demand', 'pnl:amazon'] }, 'non-P&L user': { tabs: ['inventory:demand'] }, admin: { isAdmin: true }, 'marketing-only': { tabs: ['inventory:demand:marketing'] } }
describe.each(Object.entries(USERS))('%s', (_n, who) => {
  it('summary and history carry no banned key at any depth, and no cost text', async () => {
    for (const part of ['summary', 'history']) {
      const b = await run(mkAdmin(who), part)
      const { access, ...rest } = b   // access.margin is the permission flag, not data
      const ks = keysDeep(rest)
      for (const k of BANNED) expect(ks.has(k), `${part} leaks ${k}`).toBe(false)
      expect(access?.cost ?? false).toBe(false)
    }
    const s = await run(mkAdmin(who), 'summary')
    expect(s.warnings).toEqual(['Lead_Time blank for 2 SKUs'])
    expect(JSON.stringify(s)).not.toMatch(/"(300|350|400)"|:300\b|:350\b|:400\b/)
  })
})
describe('what survives', () => {
  const THRESH = ['floorPrice', 'lowPrice', 'cm1PerUnit', 'cm2PerUnit', 'unitCost', 'cm1Floor']
  it('P&L user and admin: CM1 % and the badge ladder, no threshold price', async () => {
    for (const who of [USERS['P&L user'], USERS.admin]) {
      const s = await run(mkAdmin(who), 'summary')
      expect(s.access).toEqual({ cost: false, margin: true })
      expect(s.skus[0].cm1Pct).toBe(0.4)
      expect(s.skus[0].ml).toMatch(/^[OLB]{13}$/)
      expect(s.skus[1].cm1Pct).toBeNull(); expect(s.skus[1].ml).toBeNull()
    }
  })
  it('non-P&L user: badge ladder only, no CM1 %', async () => {
    const s = await run(mkAdmin(USERS['non-P&L user']), 'summary')
    expect(s.access).toEqual({ cost: false, margin: false })
    expect('cm1Pct' in s.skus[0]).toBe(false)
    expect(s.skus[0].ml).toMatch(/^[OLB]{13}$/)
  })
  it('no key anywhere in the trimmed summary reveals a threshold price, for any user', async () => {
    for (const who of Object.values(USERS)) {
      const ks = keysDeep(await run(mkAdmin(who), 'summary'))
      for (const k of THRESH) expect(ks.has(k)).toBe(false)
    }
  })
  it('marginView: ladder letters at today and -5 %, -10 % ...; cm1Pct only when asked', () => {
    const v = marginView(sku)       // CM1 400 / CM2 350 at 1000: floor binds on CM1 25 % -> 800 (-20 %)
    expect(v.ml).toHaveLength(13); expect(v).not.toHaveProperty('cm1Pct')
    expect(v.ml[0]).toBe('O'); expect(v.ml[4]).toBe('L'); expect(v.ml[5]).toBe('B')
    expect(marginView(sku, { withPct: true }).cm1Pct).toBe(0.4)
    expect(marginView({ asp: 500 }).ml).toBeNull()
    for (const k of THRESH) expect(v).not.toHaveProperty(k)
  })
  it('badge reads the ladder: OK / Low / Below floor; unknown = null', () => {
    const s = { ...sku, ...marginView(sku) }
    expect(marginBadge(s, 1000)).toBe('OK'); expect(marginBadge(s, 900)).toBe('OK')
    expect(marginBadge(s, 810)).toBe('Low'); expect(marginBadge(s, 700)).toBe('Below floor')
    expect(marginBadge({}, 100)).toBeNull()
  })
})
