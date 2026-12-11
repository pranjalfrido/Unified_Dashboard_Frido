import { describe, it, expect, vi, beforeAll } from 'vitest'
import { tables, bq, client, memStore } from './packagingFixture.js'
import { pcSpecsFor, isAllowed, PC_LEGACY_KEY } from '../../api/_permissionMap.js'
import { normalizeTabs, productCostSources, PC_KEYS, PC_LEGACY_KEYS } from '../permissionTree.js'
import { wantsAlerts } from '../fetchGate.js'
vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))

// Product Cost → Packaging tab (docs/product-cost/PACKAGING_TAB_PLAN.md): the route on a small fixture, the review at
// packaging-SKU level, access, and that a packaging override reaches product COGS exactly as before. Mock store only.
let run, store
const admin = { isAdmin: true, user: { id: null, email: 'admin@local' } }
const call = (b, o = {}) => run({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-06', ...b }, client, { ...admin, store, ...o }).then(r => r.json)
beforeAll(async () => {
  const pc = await import('../../api/product-cost.js')
  pc.bqSource.load = async () => bq
  run = pc.runProductCost
  store = memStore()
})

describe('Packaging summary', () => {
  it('spend = packaging ledger Purchase lines in the period, less the debit-note re-booking (listed)', async () => {
    const d = await call({})
    expect(d.kpis.ledgerTotal).toBe(3000 + 2000 + 2500 + 2000 + 500 + 100)
    expect(d.kpis.leftOutValue).toBe(500)
    expect(d.leftOut).toEqual([expect.objectContaining({ why: 'Re-books a debit note', voucher: 'RB1', value: 500 })])
    expect(d.kpis.spend).toBe(9600)
    expect(d.kpis.spendUnmapped).toBe(100) // the tape, mapped to no packaging SKU
  })
  it('materials: rate as Product Cost uses it (ledger weighted, carried, master) and % change', async () => {
    const d = await call({})
    const m = Object.fromEntries(d.materials.map(x => [x.k, x]))
    expect(m['FR-MAIL-PKG']).toMatchObject({ rate: 4.5, prevRate: 3, chg: 0.5, src: 'ledger', qty: 2000, vendors: ['Pack One', 'Pack Two'], usedIn: 2 })
    expect(m['FR-HEEL-BOX-PKG']).toMatchObject({ rate: 10, src: 'ledger', from: '2026-05', usedIn: 1 })
    expect(m['FR-LABEL-PKG']).toMatchObject({ rate: 45, src: 'master', qty: 0, usedIn: 1 })
  })
  it('packaging ₹ / unit per product equals the Overall / Domestic / Import rows', async () => {
    const d = await call({})
    for (const src of ['overall', 'domestic', 'import']) {
      const rows = (await run({ source: src, startMonth: '2026-05', endMonth: '2026-06', action: 'rows', month: '2026-06' }, client, { ...admin, store })).json.rows
      for (const r of rows) expect(d.products.find(p => p.key === r.k)?.pack).toBeCloseTo(r.pack, 4)
    }
    expect(d.products.find(p => p.key === 'FR-BT1').pack).toBeCloseTo(2 * 10 + 4.5, 4)
  })
  it('product rows carry codes, sub-category and category only — never SKU-master names', async () => {
    const txt = JSON.stringify(await call({}))
    for (const n of ['Zeta Gel Heel Cushion', 'Omega Lumbar Belt', 'Kappa Chair']) expect(txt).not.toContain(n)
  })
  it('bought vs used over the same 60 days; sales with no BOM reported', async () => {
    const d = await call({})
    const mail = d.boughtUsed.find(x => x.k === 'FR-MAIL-PKG')
    expect(mail).toMatchObject({ used: 100 + 20, bought: 1000 }) // June purchases (dated ≥ 1 Jun) vs 120 units × 1
    expect(d.window.salesFrom).toBe('2026-06-01')
    expect(d.coverage).toMatchObject({ noBomUnits: 5, noBomRev: 20000 })
  })
  it('vendors and same item from 2+ vendors at rates > 5% apart', async () => {
    const d = await call({})
    expect(d.vendors.reduce((a, v) => a + v.value, 0)).toBeCloseTo(d.kpis.spend, 2)
    expect(d.multiVendor[0]).toMatchObject({ k: 'FR-MAIL-PKG', flag: true })
  })
  it('Data health: the packaging gap lists, copied (admins); hidden for others', async () => {
    const g = await call({ action: 'gaps' })
    expect(Object.keys(g.gaps)).toEqual(expect.arrayContaining(['pkgMasterOnly', 'unmappedPackaging']))
    expect(g.gaps.pkgMasterOnly[0]).toMatchObject({ pkgSku: 'FR-LABEL-PKG' })
    const member = await call({}, { isAdmin: false, isReviewer: false, store: null })
    expect(member).toMatchObject({ gapsHidden: true, gapCards: [] })
  })
  it('only summary, gaps, pkgDetail, review and approve are served for packaging', async () => {
    expect((await run({ source: 'packaging', action: 'rows', month: '2026-06', startMonth: '2026-05', endMonth: '2026-06' }, client, admin)).status).toBe(400)
  })
  it('drill-down: purchase lines, rate history, products using it', async () => {
    const x = await call({ action: 'pkgDetail', sku: 'FR-MAIL-PKG', month: '2026-06' })
    expect(x.lines.map(l => l.vendor)).toEqual(['Pack One', 'Pack Two'])
    expect(x.history.map(h => h.rate)).toEqual([3, 4.5])
    expect(x.products.map(p => p.k).sort()).toEqual(['FR-BT1', 'FR-HP1'])
  })
})

describe('Packaging review (mock store)', () => {
  it('queue reasons and levels', async () => {
    const r = await call({ action: 'review', month: '2026-06' })
    const q = Object.fromEntries(r.queue.map(x => [x.k, x]))
    expect(q['FR-MAIL-PKG'].reasons.map(x => x.code)).toContain('moved')
    expect(q['FR-MAIL-PKG'].tier).toBe('check')
    expect(q['FR-LABEL-PKG'].reasons.map(x => x.code)).toContain('master')
    expect(q['FR-LABEL-PKG'].tier).toBe('info')
  })
  it('approve stores PKG:<key> and leaves the product queue and the month sign-off counts unchanged', async () => {
    const before = (await call({})).review
    await call({ action: 'approve', month: '2026-06', skus: ['FR-MAIL-PKG'] })
    expect(store.db.ap.map(a => a.sku)).toContain('PKG:FR-MAIL-PKG')
    const after = (await call({})).review
    expect(after.counts.approved).toBe(before.counts.approved + 1)
    expect(after.signoffCounts).toEqual(before.signoffCounts)
    const prodQ = (await run({ source: 'overall', action: 'review', month: '2026-06', startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store })).json
    expect(prodQ.queue.some(x => x.k.startsWith('PKG:'))).toBe(false)
  })
  it('sign-off from the Packaging tab runs exactly as from Overall', async () => {
    const r = await call({ action: 'signoff', month: '2026-06', note: 'test note' })
    expect(r.ok).toBe(true)
    expect(Object.keys(store.db.so[0].snapshot)).toEqual(['overall', 'domestic', 'import'])
  })
  it('a packaging rate override changes every product using it by BOM qty × rate difference, nothing else', async () => {
    const s2 = memStore()
    const rows = async src => (await run({ source: src, startMonth: '2026-05', endMonth: '2026-06', action: 'rows', month: '2026-06' }, client, { ...admin, store: s2 })).json.rows
    const before = { overall: await rows('overall'), domestic: await rows('domestic'), import: await rows('import') }
    await run({ action: 'adjust', kind: 'override_rate', skuKind: 'packaging', sku: 'FR-HEEL-BOX-PKG', rate: 12, fromMonth: '2026-06', toMonth: '2026-06', reason: 'mock' }, client, { ...admin, store: s2 })
    for (const src of Object.keys(before)) {
      const after = new Map((await rows(src)).map(r => [r.k, r]))
      for (const r of before[src]) {
        const a = after.get(r.k)
        if (r.k === 'FR-BT1') { expect(a.pack - r.pack).toBeCloseTo(2 * (12 - 10), 6); expect(a.rate).toBe(r.rate) } else expect(a).toEqual(r)
      }
    }
  })
})

describe('Access: pnl:product-cost:packaging', () => {
  it('server: Packaging needs its own key; the old single key does not open it; review actions need the review key', () => {
    expect(pcSpecsFor({ source: 'packaging' })).toEqual(['pnl:product-cost:packaging'])
    expect(isAllowed(pcSpecsFor({ source: 'packaging' }), { admin: false, tabs: [PC_LEGACY_KEY] })).toBe(false)
    expect(isAllowed(pcSpecsFor({ source: 'packaging' }), { admin: false, tabs: ['pnl:product-cost:packaging'] })).toBe(true)
    expect(isAllowed(pcSpecsFor({ source: 'packaging', action: 'pkgDetail' }), { admin: false, tabs: ['pnl:product-cost:packaging'] })).toBe(true)
    expect(isAllowed(pcSpecsFor({ source: 'packaging', action: 'approve' }), { admin: false, tabs: ['pnl:product-cost:packaging'] })).toBe(false)
    expect(isAllowed(pcSpecsFor({ source: 'overall' }), { admin: false, tabs: [PC_LEGACY_KEY] })).toBe(true) // unchanged
    expect(isAllowed(pcSpecsFor({ source: 'packaging' }), { admin: true, tabs: [] })).toBe(true)
  })
  it('app: the old single key still reads as the four original sources (no Packaging); admins get Packaging', () => {
    expect(normalizeTabs([PC_LEGACY_KEY]).sort()).toEqual([...PC_LEGACY_KEYS].sort())
    expect(productCostSources({ tabs: [PC_LEGACY_KEY] })).toEqual(['overall', 'domestic', 'import', 'inhouse'])
    expect(productCostSources({ tabs: ['pnl:product-cost:packaging'] })).toEqual(['packaging'])
    expect(productCostSources({ isAdmin: true })).toContain('packaging')
    expect(PC_KEYS).toContain('pnl:product-cost:packaging')
  })
  it('a Packaging-only user asks for no alerts (no background bell fetch)', () => {
    expect(wantsAlerts({ tabs: ['pnl:product-cost:packaging'] })).toBe(false)
    expect(wantsAlerts({ tabs: ['pnl:product-cost:packaging', 'overview'] })).toBe(true)
  })
})
void tables
