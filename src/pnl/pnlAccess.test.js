// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { computeImport, computeOverall } from '../../api/_importCostCalc.js'
import { computeDomestic } from '../../api/_productCostCalc.js'

// P&L access (Profile → Team members → chips; docs/product-cost/PNL_ACCESS_REPORT.md): the permission tree, the per-source
// Product Cost keys, the API rule and the page. Page tests use the same fixtures as ProductCostPage.test.js.
vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))
const downloads = []
vi.mock('./productCostFmt.js', async orig => ({ ...(await orig()), download: (name, rows) => downloads.push({ name, rows }) }))
let id = 0
const row = (ledger, o) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Vendor', ledger_name: ledger, ...o })
const goods = (date, voucher, name, qty, rs) => row('Import of Goods', { date, voucher_no: voucher, product_name: name, quantity: qty, gross_total_rs: rs, gross_total_usd: rs / 85, roe: 85 })
const charge = (ledger, date, voucher, name, rs, o = {}) => row(ledger, { date, voucher_no: voucher, product_name: name, gross_total_rs: rs, ...o })
const dom = (date, name, qty, value, vendor = 'Dom V') => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: vendor, voucher_no: `D${id}`, date, product_name: name, quantity: qty, line_item_gross_total_exc_gst: value })
const mapping = [{ productid: 'Heel Pad', masterskucode: 'FR-HP1' }, { productid: 'Chair ï¿½ Tan', masterskucode: 'FR-CH1' }, { productid: 'Belt', masterskucode: 'FR-BT1' }]
const shared = {
  packagingRaw: [], mapping, pkgMaster: [], bom: [],
  // SKU-master names are kept distinct from the Tally names and sub-categories, so the naming test can find any leak.
  itemMaster: new Map([['FR-HP1', { name: 'Zeta Gel Heel Cushion', category: 'Foot', sub_category: 'Heel' }], ['FR-CH1', { name: 'ErgoLuxe Chair ï¿½ Tan', category: 'Furniture', sub_category: 'Chairs' }], ['FR-BT1', { name: 'Kappa Posture Strap', category: 'Ortho', sub_category: 'Belts' }]]),
  sales60: new Map([['FR-HP1', { qty: 10, revenue: 5000 }], ['FR-CH1', { qty: 2, revenue: 1000 }], ['FR-BT1', { qty: 5, revenue: 900 }]]), current: [{ sku: 'FR-CH1', month: '2026-06-01', cogs: 300, cogs_source: 'actual' }],
  startMonth: '2026-05', endMonth: '2026-06',
}
const importRaw = [goods('2026-05-09', 'INV1', 'Heel Pad', 100, 17000), charge('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 3400),
  charge('Freight Charges ( Import of Goods)', '2026-05-09', 'J1', 'Heel Pad', 900, { voucher_type: 'Journal' }), goods('2026-06-09', 'INV2', 'Mystery part', 5, 999)]
const domesticRaw = [dom('2026-05-09', 'Chair ï¿½ Tan', 2, 1000), dom('2026-06-09', 'Chair ï¿½ Tan', 2, 1400), dom('2026-05-09', 'Belt', 10, 2000), dom('2026-06-09', 'Belt', 10, 2000, 'Other V'), dom('2026-06-20', 'Seat cover', 3, 300)]
let summaryOf, cleanNames
const calcs = {}
const calls = []
vi.mock('../authFetch.js', () => ({
  authFetch: vi.fn(async (url, o) => {
    const b = JSON.parse(o.body); calls.push(b)
    const c = calcs[b.source || 'domestic']
    const json = b.action === 'rows' ? cleanNames({ month: b.month, rows: c.rows.filter(r => r.m === b.month), skus: c.skus })
      : b.action === 'gaps' ? cleanNames({ gaps: c.gaps })
        : b.action === 'detail' ? { trend: [], bom: [], lines: [], sourceLines: [], shipments: [] }
          : { ...summaryOf(c, '2026-06'), startMonth: '2026-05', endMonth: '2026-06', source: b.source, loadedAt: '2026-12-03T10:00:00Z', ...(globalThis.__pcSummaryExtra || {}) }
    return { ok: true, status: 200, json: async () => json }
  }),
}))

beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ summaryOf, cleanNames } = await import('../../api/product-cost.js'))
  calcs.import = computeImport({ ...shared, importRaw })
  calcs.domestic = computeDomestic({ ...shared, domesticRaw })
  calcs.overall = computeOverall({ ...shared, dom: calcs.domestic, imp: calcs.import })
})
async function render(sub, onSub = () => {}, onCtrl) {
  const { default: ProductCostPage } = await import('./ProductCostPage.jsx')
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(createElement(ProductCostPage, { sub, onSub, onCtrl, ...(globalThis.__pcProps || {}) })) })
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return { el, root }
}
vi.mock('../supabase.js', () => ({ supabase: {}, default: {} }))
const text = el => el.textContent
const CHANNEL = ['pnl:all', 'pnl:shopify', 'pnl:ebo', 'pnl:amazon', 'pnl:flipkart', 'pnl:blinkit', 'pnl:cred', 'pnl:firstcry', 'pnl:instamart', 'pnl:zepto', 'pnl:myntra', 'pnl:international', 'pnl:offline']
const PC = ['pnl:product-cost:overall', 'pnl:product-cost:domestic', 'pnl:product-cost:import', 'pnl:product-cost:inhouse']
// + Packaging (2026-12-11). PC stays the four the old single key stands for.
const PC_ALL = [...PC, 'pnl:product-cost:packaging']

// Who is who in these tests (invented, no real person).
const PEOPLE = {
  admin: { admin: true, tabs: [] },
  channelOnly: { admin: false, tabs: ['overview', 'pnl:all', 'pnl:amazon'] },
  domesticOnly: { admin: false, tabs: ['pnl:product-cost:domestic'] },
  groupKey: { admin: false, tabs: ['overview', 'pnl'] }, // a stored group key (never written by the chips)
  legacy: { admin: false, tabs: ['pnl:product-cost'] }, // the single key used before the per-source keys
}

describe('P&L access: the permission tree', () => {
  it('P&L Analytics is its own group with two sub-sections; channel keys unchanged; the single Product Cost chip is gone', async () => {
    const { PERMISSION_TREE, getAllLeafKeys } = await import('../permissionTree.js')
    const pnl = PERMISSION_TREE.find(n => n.key === 'pnl')
    expect(pnl.label).toBe('P&L Analytics')
    expect(pnl.children.map(c => [c.label, c.isGroup])).toEqual([['Channel-wise P&L', true], ['Product Cost Analysis', true], ['Product Cost review', true]])
    expect(getAllLeafKeys(pnl.children[2])).toEqual(['pnl:product-cost:review'])
    expect(getAllLeafKeys(pnl.children[0])).toEqual(CHANNEL)
    expect(pnl.children[0].children.map(c => c.label)).toEqual(['Overall', 'D2C', 'EBO', 'Amazon', 'Flipkart', 'Blinkit', 'CRED', 'Firstcry', 'Instamart', 'Zepto', 'Myntra', 'International', 'Offline Sales'])
    expect(getAllLeafKeys(pnl.children[1])).toEqual(PC_ALL)
    expect(pnl.children[1].children.map(c => c.label)).toEqual(['Overall', 'Domestic', 'Import', 'In-house', 'Packaging'])
    expect(getAllLeafKeys(pnl)).toHaveLength(19)
    const all = PERMISSION_TREE.flatMap(getAllLeafKeys)
    expect(all).not.toContain('pnl:product-cost')
    expect(all).not.toContain('pnl')
    // Sales & Ads keeps Sales and Ads only (its Select all no longer reaches P&L)
    expect(getAllLeafKeys(PERMISSION_TREE.find(n => n.key === 'sales')).some(k => k.startsWith('pnl'))).toBe(false)
  })
  // 74 = 75 − overview:targets (retired 1 Jan 2027: one NavAI permission, Targets come with a P&L tab). 75 = 74 + logistics:courier-alloc (Courier Allocation own key, 26050db79). 70 = 69 + overview:targets (net revenue targets). 69 = 67 + Sales Nykaa and Scapia (sales:nykaa, sales:scapia). 67 = 62 + the five Overview section keys (overview:sales, :ads, :customers, :inventory, :logistics). 62 = 60 on main before this branch (55 + keys added by other merged features) + Packaging + customer:agent-activity (main #153).
  it('counts: P&L Analytics "x of 19" on the phone (+ Packaging); every grantable tab = 74', async () => {
    const { accessSections, sectionKeys, allTabKeys, permMapOf } = await import('../profile/profileShared.js')
    const sec = accessSections('someone@example.com')
    const p = sec.find(s => s.label === 'P&L Analytics')
    expect(sectionKeys(p)).toHaveLength(19)
    expect(p.groups.map(g => [g.label, g.leaves.length])).toEqual([['Channel-wise P&L', 13], ['Product Cost Analysis', 5], ['Product Cost review', 1]])
    expect(sec.map(s => s.label).slice(0, 5)).toEqual(['Overview', 'Sales', 'Ads', 'P&L Analytics', 'Logistics'])
    expect(allTabKeys('someone@example.com')).toHaveLength(74)
    // member list counts: the old single key counts as its four sources; nothing else changes
    const m = permMapOf([{ user_id: 'a', tab: 'pnl:all' }, { user_id: 'a', tab: 'overview' }, { user_id: 'b', tab: 'pnl:product-cost' }, { user_id: 'c', tab: 'pnl' }])
    expect(m.a).toEqual(['pnl:all', 'overview'])
    expect([...m.b].sort()).toEqual([...PC].sort())
    expect(m.c).toEqual(['pnl'])
  })
})

describe('P&L access: who may open what (front end)', () => {
  it('admin: Channel-wise P&L + Product Cost (all four sources); null / stored tabs make no difference', async () => {
    const { productCostSources, hasPnlChannelAccess } = await import('../permissionTree.js')
    const { pnlPagesFor } = await import('./pnlPages.js')
    for (const tabs of [null, [], ['overview']]) expect(productCostSources({ isAdmin: true, tabs })).toEqual(['overall', 'domestic', 'import', 'inhouse', 'packaging'])
    expect(hasPnlChannelAccess(null)).toBe(true)
    expect(pnlPagesFor({ canChannel: true, canProductCost: true }).map(p => p.id)).toEqual(['channel', 'product-cost'])
  })
  it('channel-only user: Channel-wise P&L, no Product Cost anywhere (one P&L page → no flyout / switcher)', async () => {
    const { productCostSources, hasPnlChannelAccess } = await import('../permissionTree.js')
    const { pnlPagesFor } = await import('./pnlPages.js')
    const t = PEOPLE.channelOnly.tabs
    expect(productCostSources({ tabs: t })).toEqual([])
    expect(hasPnlChannelAccess(t)).toBe(true)
    expect(pnlPagesFor({ canChannel: true, canProductCost: false }).map(p => p.id)).toEqual(['channel'])
  })
  it('Product Cost with only Domestic: no Channel-wise P&L, Product Cost with the Domestic tab only', async () => {
    const { productCostSources, hasPnlChannelAccess } = await import('../permissionTree.js')
    const { pnlPagesFor } = await import('./pnlPages.js')
    const t = PEOPLE.domesticOnly.tabs
    expect(productCostSources({ tabs: t })).toEqual(['domestic'])
    expect(hasPnlChannelAccess(t)).toBe(false)
    expect(pnlPagesFor({ canChannel: false, canProductCost: true }).map(p => p.id)).toEqual(['product-cost'])
  })
  it('a stored group key ("pnl"), null allowedTabs and the admin default list grant no Product Cost source to a non-admin', async () => {
    const { productCostSources } = await import('../permissionTree.js')
    expect(productCostSources({ tabs: PEOPLE.groupKey.tabs })).toEqual([])
    expect(productCostSources({ tabs: null })).toEqual([])
    expect(productCostSources({ tabs: undefined })).toEqual([])
    expect(productCostSources({ tabs: ['pnl', 'pnl:all', ...CHANNEL, 'sales', 'logistics:cost'] })).toEqual([])
  })
  it('the old single key reads as all four sources (normalizeTabs), and only that key', async () => {
    const { productCostSources, normalizeTabs } = await import('../permissionTree.js')
    expect(productCostSources({ tabs: PEOPLE.legacy.tabs })).toEqual(['overall', 'domestic', 'import', 'inhouse'])
    expect(normalizeTabs(['overview', 'pnl:all'])).toEqual(['overview', 'pnl:all'])
    expect(normalizeTabs(null)).toBe(null)
  })
})

describe('P&L access: the API (/api/product-cost and the channel P&L routes)', () => {
  const svc = ({ admin, tabs }) => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    from: table => { const q = { select: () => q, eq: () => (table === 'user_permissions' ? Promise.resolve({ data: tabs.map(tab => ({ tab })) }) : q), maybeSingle: async () => ({ data: { is_admin: admin, is_active: true } }) }; return q },
  })
  const call = async (who, body) => { const { checkAccess } = await import('../../api/product-cost.js'); return checkAccess({ headers: { authorization: 'Bearer t' }, body }, svc(PEOPLE[who])) }
  const mw = async (who, path, method, body) => { const { requirementFor, isAllowed } = await import('../../api/_permissionMap.js'); return isAllowed(requirementFor(path, method, body).specs, PEOPLE[who]) }
  const SRC = ['overall', 'domestic', 'import', 'inhouse', 'packaging']

  it('admin: every source, the Data health lists, and the channel P&L data', async () => {
    for (const s of SRC) expect(await call('admin', { source: s })).toMatchObject({ token: 't', isAdmin: true, isReviewer: true })
    expect(await call('admin', { source: 'domestic', action: 'gaps' })).toMatchObject({ token: 't', isAdmin: true, isReviewer: true })
    expect(await mw('admin', '/api/product-cost', 'POST', { source: 'import', action: 'gaps' })).toBe(true)
  })
  it('channel-only user: 403 on every Product Cost source (route and middleware); channel P&L data still open', async () => {
    for (const s of SRC) {
      expect(await call('channelOnly', { source: s })).toMatchObject({ status: 403 })
      expect(await mw('channelOnly', '/api/product-cost', 'POST', { source: s })).toBe(false)
    }
    for (const [p, m, b] of [['/api/bq', 'POST', { phase: 'pnl_detail' }], ['/pnl-data.json', 'GET'], ['/api/cogs-monthly', 'POST'], ['/api/cat-daily', 'POST']]) expect(await mw('channelOnly', p, m, b)).toBe(true)
  })
  it('Domestic only: Domestic (summary, rows, detail) passes; Overall / Import / In-house and the Data health lists → 403; no channel P&L data', async () => {
    for (const b of [{ source: 'domestic' }, {}, { source: 'domestic', action: 'rows', month: '2026-10' }, { source: 'domestic', action: 'detail', sku: 'X', month: '2026-10' }]) {
      expect(await call('domesticOnly', b)).toMatchObject({ token: 't', isAdmin: false, isReviewer: false })
      expect(await mw('domesticOnly', '/api/product-cost', 'POST', b)).toBe(true)
    }
    for (const s of ['overall', 'import', 'inhouse', 'packaging']) {
      expect(await call('domesticOnly', { source: s })).toMatchObject({ status: 403 })
      expect(await call('domesticOnly', { source: s, action: 'detail', sku: 'X', month: '2026-10' })).toMatchObject({ status: 403 })
      expect(await mw('domesticOnly', '/api/product-cost', 'POST', { source: s })).toBe(false)
    }
    expect(await call('domesticOnly', { source: 'domestic', action: 'gaps' })).toMatchObject({ status: 403, error: 'Data health is for admins and reviewers' })
    expect(await mw('domesticOnly', '/api/product-cost', 'POST', { source: 'domestic', action: 'gaps' })).toBe(false)
    for (const [p, m, b] of [['/api/bq', 'POST', null], ['/api/bq', 'POST', { phase: 'pnl_detail' }], ['/pnl-data.json', 'GET'], ['/api/cogs-monthly', 'POST'], ['/api/cat-daily', 'POST'], ['/snd-rates.json', 'GET']]) expect(await mw('domesticOnly', p, m, b)).toBe(false)
  })
  it('a user saved with the group key "pnl": no Product Cost (403); channel P&L data as before', async () => {
    for (const s of SRC) {
      expect(await call('groupKey', { source: s })).toMatchObject({ status: 403 })
      expect(await mw('groupKey', '/api/product-cost', 'POST', { source: s })).toBe(false)
    }
    expect(await mw('groupKey', '/pnl-data.json', 'GET')).toBe(true)
  })
  it('the old single key opens the four original Product Cost sources (not Packaging), not the Data health lists, and no longer the channel P&L data', async () => {
    for (const s of SRC.filter(x => x !== 'packaging')) expect(await call('legacy', { source: s })).toMatchObject({ token: 't', isAdmin: false, isReviewer: false })
    expect(await call('legacy', { source: 'packaging' })).toMatchObject({ status: 403 })
    expect(await mw('legacy', '/api/product-cost', 'POST', { source: 'packaging' })).toBe(false)
    expect(await call('legacy', { source: 'overall', action: 'gaps' })).toMatchObject({ status: 403 })
    expect(await mw('legacy', '/pnl-data.json', 'GET')).toBe(false)
  })
  it('the server leaves Data health out of the summary for non-admins (and leaves it as it is for admins); gaps refused before any data is read', async () => {
    const { forCaller, runProductCost } = await import('../../api/product-cost.js')
    const sum = { kpis: { a: 1 }, gapCounts: { noBom: 3 }, gapCards: [{ key: 'noBom', count: 3 }], noBomBySub: [{ sub: 'X' }], linking: [{ ledger: 'L', check: 0 }] }
    expect(forCaller(sum, true)).toBe(sum)
    expect(forCaller(sum, false)).toEqual({ kpis: { a: 1 }, gapCounts: {}, gapCards: [], noBomBySub: [], linking: [], gapsHidden: true })
    const sb = { from: () => { throw new Error('no data may be read') } }
    expect(await runProductCost({ source: 'domestic', action: 'gaps' }, sb, { isAdmin: false })).toEqual({ status: 403, json: { error: 'Data health is for admins and reviewers' } })
  })
  it('the API keeps the same source list and channel rule as the app (copies match)', async () => {
    const T = await import('../permissionTree.js')
    const P = await import('../../api/_permissionMap.js')
    expect(P.PC_SOURCES).toEqual(T.PC_SOURCES)
    expect(P.PC_LEGACY_KEY).toBe(T.PC_LEGACY_KEY)
    expect(P.PC_REVIEW_KEY).toBe(T.PC_REVIEW_KEY)
    const R = await import('../../api/_pcReview.js')
    expect(R.REVIEW_KEY).toBe(P.PC_REVIEW_KEY)
    expect(R.REVIEW_ACTIONS).toEqual(P.PC_REVIEW_ACTIONS)
    expect(P.isAllowed(['pnl-channel'], { admin: false, tabs: [T.PC_REVIEW_KEY] })).toBe(false)
    for (const k of T.PNL_CHANNEL_KEYS) expect(P.isAllowed(['pnl-channel'], { admin: false, tabs: [k] })).toBe(true)
    for (const k of [...T.PC_KEYS, T.PC_LEGACY_KEY, 'sales:all', 'pnlx']) expect(P.isAllowed(['pnl-channel'], { admin: false, tabs: [k] })).toBe(false)
  })
})

describe('Access page chips (Profile → Team members → member)', () => {
  async function panel(initial) {
    const { useState } = await import('react')
    const { default: PermissionPanel } = await import('../profile/PermissionPanel.jsx')
    const box = { tabs: initial }
    function Harness() { const [tabs, setTabs] = useState(initial); box.tabs = tabs; return createElement(PermissionPanel, { tabs, setTabs, callerEmail: 'someone@example.com' }) }
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement(Harness)) })
    const group = label => [...el.querySelectorAll('span')].find(s => s.textContent === label).parentElement.parentElement
    const chip = (g, label) => [...group(g).querySelectorAll('button[aria-pressed]')].find(b => b.textContent.replace('✓ ', '') === label)
    const selectAll = g => [...group(g).children[0].querySelectorAll('button')][0]
    return { el, root, box, group, chip, selectAll }
  }
  it('P&L Analytics card: its own Select all, then Channel-wise P&L and Product Cost Analysis, each with Select all; no single "Product Cost Analysis" chip', async () => {
    const { el, root, group } = await panel(PEOPLE.channelOnly.tabs)
    const g = group('P&L Analytics')
    expect(text(g.children[0])).toBe('P&L AnalyticsSelect all')
    expect([...g.querySelectorAll('span')].filter(s => /^(Channel-wise P&L|Product Cost Analysis)$/.test(s.textContent)).map(s => s.textContent)).toEqual(['Channel-wise P&L', 'Product Cost Analysis'])
    expect([...el.querySelectorAll('button[aria-pressed]')].some(b => /Product Cost Analysis/.test(b.textContent))).toBe(false)
    expect([...group('Product Cost Analysis').querySelectorAll('button[aria-pressed]')].map(b => b.textContent)).toEqual(['Overall', 'Domestic', 'Import', 'In-house', 'Packaging'])
    // Sales & Ads no longer holds P&L
    expect(text(group('Sales & Ads'))).not.toContain('P&L')
    act(() => root.unmount())
  })
  it('granting then revoking a Product Cost chip changes only that key', async () => {
    const start = [...PEOPLE.channelOnly.tabs]
    const { root, box, chip } = await panel(start)
    await act(async () => { chip('Product Cost Analysis', 'Domestic').click() })
    expect(box.tabs).toEqual([...start, 'pnl:product-cost:domestic'])
    expect(chip('Product Cost Analysis', 'Domestic').getAttribute('aria-pressed')).toBe('true')
    await act(async () => { chip('Product Cost Analysis', 'Domestic').click() })
    expect(box.tabs).toEqual(start)
    act(() => root.unmount())
  })
  it('Select all: Product Cost → its 4 keys only; Channel-wise P&L → its 13 only; P&L Analytics → all 18 (incl. review); Sales & Ads → no P&L key', async () => {
    const { root, box, selectAll } = await panel([])
    await act(async () => { selectAll('Product Cost Analysis').click() })
    expect([...box.tabs].sort()).toEqual([...PC_ALL].sort())
    await act(async () => { selectAll('Product Cost Analysis').click() }) // Remove all
    expect(box.tabs).toEqual([])
    await act(async () => { selectAll('Channel-wise P&L').click() })
    expect([...box.tabs].sort()).toEqual([...CHANNEL].sort())
    await act(async () => { selectAll('Channel-wise P&L').click() })
    await act(async () => { selectAll('P&L Analytics').click() })
    expect([...box.tabs].sort()).toEqual([...CHANNEL, ...PC_ALL, 'pnl:product-cost:review'].sort())
    await act(async () => { selectAll('P&L Analytics').click() })
    await act(async () => { selectAll('Sales & Ads').click() })
    expect(box.tabs.some(k => k.startsWith('pnl'))).toBe(false)
    act(() => root.unmount())
  })
})

describe('Product Cost page with only some sources', () => {
  it('Domestic only (laptop): /pnl/product-cost/overall opens Domestic, only the Domestic tab shows, only Domestic is asked for', async () => {
    calls.length = 0
    globalThis.__pcProps = { sources: ['domestic'] }
    const onCtrl = vi.fn()
    const { el, root } = await render('overall', () => {}, onCtrl)
    const tabs = [...el.querySelectorAll('[role=tablist][aria-label=Source] [role=tab]')]
    expect(tabs.map(t => t.childNodes[0].textContent)).toEqual(['Domestic'])
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    expect(new Set(calls.map(c => c.source))).toEqual(new Set(['domestic']))
    expect(onCtrl.mock.calls.filter(c => c[0]).at(-1)[0].sources).toEqual(['domestic'])
    delete globalThis.__pcProps
    act(() => root.unmount())
  })
  it('Overall + Import: In-house and Domestic tabs hidden; an unknown sub-tab opens Overall', async () => {
    globalThis.__pcProps = { sources: ['overall', 'import'] }
    const { el, root } = await render('inhouse')
    const tabs = [...el.querySelectorAll('[role=tablist][aria-label=Source] [role=tab]')]
    expect(tabs.map(t => t.childNodes[0].textContent)).toEqual(['Overall', 'Import'])
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    delete globalThis.__pcProps
    act(() => root.unmount())
  })
  it('without sources (admin): all four tabs, as before', async () => {
    const { el, root } = await render('overall')
    expect([...el.querySelectorAll('[role=tablist][aria-label=Source] [role=tab]')].map(t => t.childNodes[0].textContent)).toEqual(['Overall', 'Domestic', 'Import', 'In-house', 'Packaging'])
    act(() => root.unmount())
  })
  it('a non-admin summary (gapsHidden): no Data health section, "Not in COGS" says admins only', async () => {
    globalThis.__pcSummaryExtra = { gapsHidden: true, gapCards: [], gapCounts: {}, noBomBySub: [] }
    globalThis.__pcProps = { sources: ['domestic'] }
    const { el, root } = await render('domestic')
    expect(el.querySelector('#pc-gaps')).toBeNull()
    expect(text(el)).not.toContain('Data health')
    const tile = [...el.querySelectorAll('.pc-kpi')].find(k => k.textContent.includes('Not in COGS'))
    expect(text(tile)).toContain('—')
    expect(text(tile)).toContain('Admins only')
    delete globalThis.__pcSummaryExtra; delete globalThis.__pcProps
    act(() => root.unmount())
  })
})
