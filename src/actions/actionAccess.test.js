import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { makeAction, dataCheck, makeCan, visibleActions } from './actionModel.js'
import { panelList, actionForAttention } from './panelModel.js'
import { filterSummary } from '../../api/actions-summary.js'
import { computeMarginRules } from '../responsive/useMarginRules.js'
import { buildPnlActions } from '../pnl/pnlActionRules.js'
import { buildAdsActions, adsActionInput } from '../ads/adsActionRules.js'
import { computeAdsRules } from '../ads/adsData.js'
import { buildCustomerActions, customerActionCtx } from '../customer/customerActionRules.js'
import { filterAlertsByAccess } from '../alerts/alertAccess.js'
import { computePhase2Alerts } from '../alerts/phase2Rules.js'
import { PERMISSION_TREE, getAllLeafKeys } from '../permissionTree.js'

// ── real card builders (the same functions the pages call), with small fixtures ──────────────────────────────────────
const prow = (sc, o = {}) => { const gross = 1e6, net = 8e5; return { cat: 'Cat', sc, gross, excRev: 8.5e5, net, units: 1000, totalReturnRev: 5e4, returnPct: 5, cogsPct: o.cogsPct ?? 30, gmPct: 60, sndPct: 8, cm1Pct: o.cm1Pct ?? 40, cm1: net * (o.cm1Pct ?? 40) / 100, spend: 0, cm2: net * (o.cm1Pct ?? 40) / 100, cm2Pct: o.cm1Pct ?? 40, roas: null } }
const pnlCards = (tab, title) => {
  const rows = [prow('Neck Pillow', { cm1Pct: 15, cogsPct: 55 }), prow('Heavy Mat', { cm1Pct: 12 }), prow('Good')]
  const margin = computeMarginRules({ rows, tab, avail: { cm1: true, cogs: true, ret: true, spend: true }, prevRows: null })
  return [...buildPnlActions({ tab, title, margin, fvRows: rows, kpi: { cm1Pct: 25 }, startDate: '2026-11-01', endDate: '2026-11-30' }),
    ...buildPnlActions({ tab, title, margin, fvRows: rows, kpi: { cm1Pct: 25 }, cogsFailed: true, startDate: '2026-11-01', endDate: '2026-11-30' })]
}
const fmt = v => `₹${Math.round(v)}`
const arow = (sub, spend, revenue) => ({ category: 'Cat', subCategory: sub, spend, revenue, roas: spend > 0 ? revenue / spend : 0 })
const adsCards = tab => {
  const productRows = [arow('A', 400000, 2000000), arow('B', 300000, 600000)]
  const watch = computeAdsRules({ rows: productRows, prevByProd: null, beRoasByProd: { A: 6, B: 3 }, unattributed: 0, totalSpend: 0, fmt })
  return buildAdsActions(adsActionInput({ tab, start: '2026-12-01', end: '2026-12-11', productRows, beByProd: { A: 6, B: 3 }, prevByProd: null, unattributed: 0, totalSpend: 0, watch }))
}
const file = JSON.parse(readFileSync(new URL('../customer/fixtures/customer-data-2026-12-12.json', import.meta.url), 'utf8'))
const custCards = () => buildCustomerActions(customerActionCtx(file.views['{"end":"2026-12-11","start":"2026-12-01"}'], '2026-12-01', '2026-12-11', '2026-12-12'))
const sales = (ch, id = `sales-${ch}-drop`) => makeAction({ id, page: 'sales', problem: `${ch} down`, action: 'Reorder', owner: 'Supply', severity: 'bad', impactInr: 1e6, perm: `sales:${ch}` })

const ALL = [...pnlCards('shopify', 'D2C'), ...pnlCards('amazon', 'Amazon'), ...adsCards(null), ...adsCards('amazon'), ...custCards(), sales('shopify'), sales('amazon')]
const isPnl = a => a.page === 'pnl'
const permOf = a => [].concat(a.perm || [])

// ── test users ───────────────────────────────────────────────────────────────────────────────────────────────────────
const U = {
  noPnl: makeCan({ tabs: ['sales:all', 'sales:shopify', 'sales:amazon', 'ads:all', 'ads:amazon', 'customer', 'inventory', 'logistics'] }),
  pnlD2cOnly: makeCan({ tabs: ['pnl:shopify'] }),
  noAdsCustomer: makeCan({ tabs: ['pnl:shopify', 'pnl:amazon', 'sales:all', 'sales:shopify'] }),
  admin: makeCan({ isAdmin: true }),
  unknown: makeCan({ isAdmin: false, tabs: null }), // permissions not loaded yet
}
const summaryOf = list => ({ asOf: new Date().toISOString(), actions: list.map(a => ({ ...a, _from: a.page })), coverage: { included: [], missing: {} } })
// what a person's Overview panel (and its "N actions" count) holds: live cards published by pages + the cached summary the API returned for them
const overviewFor = can => panelList({ page: 'overview', published: ALL, summary: filterSummary(summaryOf(ALL), can), can })

describe('fixture sanity: real builders produce P&L, Ads and Customer cards', () => {
  it('has all three kinds, every card with a key', () => {
    expect(ALL.filter(isPnl).length).toBeGreaterThan(3)
    expect(ALL.some(a => a.page === 'ads')).toBe(true)
    expect(ALL.some(a => a.page === 'customer')).toBe(true)
    for (const a of ALL) expect(permOf(a).length, a.id).toBeGreaterThan(0)
  })
  it('every key the builders attach is a real permission-tree leaf', () => {
    const leaves = new Set(PERMISSION_TREE.flatMap(getAllLeafKeys))
    for (const a of ALL) for (const k of permOf(a)) expect(leaves.has(k), `${a.id}: ${k}`).toBe(true)
  })
})

describe('(a) no P&L access: zero P&L cards anywhere, the count excludes them', () => {
  it('Overview panel, P&L page, API response', () => {
    const ov = overviewFor(U.noPnl)
    expect(ov.filter(isPnl)).toHaveLength(0)
    expect(ov.length).toBe(ALL.filter(a => !isPnl(a) && permOf(a).some(k => U.noPnl(k))).length) // the "⚡ N" count = this list
    expect(panelList({ page: 'pnl', published: ALL, can: U.noPnl }).filter(isPnl)).toHaveLength(0)
    expect(filterSummary(summaryOf(ALL), U.noPnl).actions.filter(isPnl)).toHaveLength(0)
  })
})

describe('(b) pnl:shopify only: only D2C P&L cards', () => {
  it('shows D2C P&L cards and nothing else', () => {
    const ov = overviewFor(U.pnlD2cOnly)
    expect(ov.length).toBeGreaterThan(0)
    for (const a of ov) expect(permOf(a), a.id).toContain('pnl:shopify')
    expect(ov.some(a => a.id.startsWith('pnl-amazon'))).toBe(false)
    expect(ov.some(a => a.id.startsWith('pnl-shopify'))).toBe(true)
  })
})

describe('(c) no Ads / Customer access: none of those cards', () => {
  it('Ads and Customer cards never appear, P&L and Sales still do', () => {
    const ov = overviewFor(U.noAdsCustomer)
    expect(ov.some(a => a.page === 'ads')).toBe(false)
    expect(ov.some(a => a.page === 'customer')).toBe(false)
    expect(ov.some(isPnl)).toBe(true)
    expect(ov.some(a => a.id === 'sales-shopify-drop')).toBe(true)
    expect(ov.some(a => a.id === 'sales-amazon-drop')).toBe(false) // no sales:amazon
  })
})

describe('(d) admin sees everything', () => {
  it('every card, live and cached', () => {
    expect(overviewFor(U.admin).length).toBe(new Set(ALL.map(a => a.id)).size)
  })
})

describe('fail closed', () => {
  it('a card with no key is hidden from everyone except admins, live and cached', () => {
    const keyless = makeAction({ id: 'k', page: 'pnl', problem: 'P', action: 'A', owner: 'Finance', severity: 'bad', impactInr: 1e6 })
    const keylessData = dataCheck({ id: 'kd', page: 'pnl', problem: 'D' })
    expect(keyless.perm).toBeNull()
    for (const can of [U.noPnl, U.pnlD2cOnly, U.noAdsCustomer, U.unknown]) {
      expect(visibleActions([keyless, keylessData], can)).toEqual([])
      expect(overviewFor(can).some(a => a.id === 'k' || a.id === 'kd')).toBe(false)
    }
    expect(visibleActions([keyless, keylessData], U.admin).map(a => a.id)).toEqual(['k', 'kd'])
  })
  it('an empty key list is the same as no key', () => {
    const a = makeAction({ id: 'e', problem: 'P', action: 'A', perm: [] })
    expect(visibleActions([a], U.noPnl)).toEqual([])
  })
  it('no access function = nothing; permissions not loaded yet (null tabs) = nothing for a non-admin', () => {
    expect(visibleActions(ALL)).toEqual([])
    expect(visibleActions(ALL, U.unknown)).toEqual([])
    expect(overviewFor(U.unknown)).toEqual([])
  })
  it('a plain function without the admin flag cannot see keyless cards either', () => {
    const keyless = makeAction({ id: 'k', problem: 'P', action: 'A' })
    expect(visibleActions([keyless], () => true)).toEqual([])
  })
})

describe('Needs attention click cannot reach a hidden card', () => {
  it('no matching action for a channel the person cannot open; the card keeps its own link', () => {
    const live = [sales('amazon'), sales('shopify')]
    const list = panelList({ page: 'overview', published: live, can: makeCan({ tabs: ['sales:shopify'] }) })
    expect(actionForAttention({ id: 'drop-amazon' }, list)).toBeNull()
    expect(actionForAttention({ id: 'drop-shopify' }, list)).toBe('sales-shopify-drop')
  })
})

describe('no card builder creates a card without a key (static audit)', () => {
  const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] })
  const files = walk('src').filter(f => /\.(js|jsx)$/.test(f) && !/\.test\./.test(f) && !f.endsWith('actionModel.js'))
  it('every makeAction( / dataCheck( call carries a perm (directly or through its base object)', () => {
    const bad = []
    for (const f of files) {
      const s = readFileSync(f, 'utf8'); const re = /\b(makeAction|dataCheck)\(/g; let m
      while ((m = re.exec(s))) {
        let i = m.index + m[0].length, d = 1
        while (i < s.length && d) { if (s[i] === '(') d++; else if (s[i] === ')') d--; i++ }
        const body = s.slice(m.index, i)
        const viaBase = /\.\.\.b\b|\bbase\(/.test(body) && /\bbase\s*=[^\n]*perm/.test(s) // the call spreads a base object whose definition carries the perm
        if (!/perm/.test(body) && !viaBase) bad.push(`${f}:${s.slice(0, m.index).split('\n').length}`)
      }
    }
    expect(bad).toEqual([])
  })
})

describe('bell alerts follow the same keys', () => {
  const al = (key, req) => ({ type: 'red', title: key, body: '', key, requiredPermission: req })
  const list = [al('pnl', 'pnl:shopify'), al('stock', 'inventory'), al('zero', ['sales:amazon', 'sales:blinkit']), al('adm', 'admin'), al('nokey', undefined)]
  const keys = (tabs, isAdmin = false) => filterAlertsByAccess(list, { isAdmin, tabs }).map(a => a.key)
  it('a keyed alert needs one of its keys; a keyless or admin alert is admin only; unknown permissions see nothing', () => {
    expect(keys(['inventory'])).toEqual(['stock'])
    expect(keys(['pnl:shopify', 'sales:blinkit'])).toEqual(['pnl', 'zero'])
    expect(keys(null)).toEqual([])
    expect(keys([], true)).toEqual(['pnl', 'stock', 'zero', 'adm', 'nokey'])
  })
  it('Phase 2 P&L alerts drop without pnl:<tab>, keep only the tabs the person holds', () => {
    const cache = { windows: {}, targets: {}, pnl: { tabs: { shopify: { cm1Pct: 5, gmPct: 5, cogsPct: 95, sndPct: 99 }, amazon: { cm1Pct: 5, gmPct: 5, cogsPct: 95, sndPct: 99 } } } }
    const run = (tabs, isAdmin = false) => computePhase2Alerts(cache, { can: makeCan({ isAdmin, tabs }), isAdmin })
    const text = r => JSON.stringify([...r.spikes, ...r.targets])
    const all = run([], true)
    expect(all.spikes.length).toBeGreaterThan(0)
    expect(text(all)).toMatch(/Amazon/)
    const none = run(['sales:all'])
    expect(none.spikes).toHaveLength(0)
    const d2c = run(['pnl:shopify'])
    expect(d2c.spikes.length).toBeGreaterThan(0)
    expect(text(d2c)).toMatch(/D2C/); expect(text(d2c)).not.toMatch(/Amazon/)
  })
})

describe('/api/actions-summary uses the same filter', () => {
  it('returns only the cards the keys allow; keyless cards only for admins', () => {
    const keyless = makeAction({ id: 'k', problem: 'P', action: 'A', severity: 'warn' })
    const s = summaryOf([...ALL, keyless])
    expect(filterSummary(s, U.pnlD2cOnly).actions.every(a => permOf(a).includes('pnl:shopify'))).toBe(true)
    expect(filterSummary(s, U.noPnl).actions.some(a => a.id === 'k')).toBe(false)
    expect(filterSummary(s, U.admin).actions.some(a => a.id === 'k')).toBe(true)
  })
})
