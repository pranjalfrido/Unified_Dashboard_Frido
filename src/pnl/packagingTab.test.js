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
  pc.bqSource.loadRange = async () => bq.range
  run = pc.runProductCost
  store = memStore()
})

describe('Packaging summary', () => {
  it('spend: KPI = the end month (vs the month before); range total = every ledger Purchase line less the debit-note re-booking (listed)', async () => {
    const d = await call({})
    expect(d.kpis.range).toMatchObject({ ledgerTotal: 3000 + 2000 + 2500 + 2000 + 500 + 100, leftOutValue: 500, spend: 9600, spendUnmapped: 100 })
    expect(d.leftOut).toEqual([expect.objectContaining({ why: 'Re-books a debit note', voucher: 'RB1', value: 500 })])
    // June (end month): 2000 + 2500 + 500 (re-booking, left out) + 100 (tape, not mapped); May: 3000 + 2000.
    expect(d.kpis).toMatchObject({ ledgerTotal: 5100, leftOutValue: 500, spend: 4600, spendUnmapped: 100, spendPrev: 5000, skusBought: 1, skusBoughtPrev: 2 })
    expect(d.series.map(x => x.spend)).toEqual([5000, 4600])
    expect(d.series.reduce((a, x) => a + x.spend, 0)).toBe(d.kpis.range.spend)
    // Each month's split adds up to its spend (by type + not in any BOM + not mapped; by vendor).
    for (const x of d.spendByMonth) {
      expect(Object.values(x.byType).reduce((a, v) => a + v, 0) + x.noBom + x.unmapped).toBeCloseTo(x.spend, 2)
      expect(Object.values(x.byVendor).reduce((a, v) => a + v, 0)).toBeCloseTo(x.spend, 2)
    }
  })
  it('period: the picker range, not capped; months with no purchases / a partial end month are listed', async () => {
    const now = new Date('2026-07-03T10:00:00Z')
    const d = (await run({ source: 'packaging', startMonth: '2026-04' }, client, { ...admin, store, now })).json
    expect(d.endMonth).toBe('2026-06') // calendar month before today (IST)
    expect(d.range).toEqual(['2026-04', '2026-05', '2026-06'])
    expect(d.monthCover).toEqual([
      { m: '2026-04', lines: 0, noData: true, partial: false },
      { m: '2026-05', lines: 2, noData: false, partial: false },
      { m: '2026-06', lines: 4, noData: false, partial: true, lastDate: '2026-06-25' },
    ])
    // A picked range is used exactly.
    const p = (await run({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-05' }, client, { ...admin, store, now })).json
    expect([p.startMonth, p.endMonth]).toEqual(['2026-05', '2026-05'])
    // Other tabs keep their own default end month (latest complete month of their data).
    const o = (await run({ source: 'overall', startMonth: '2026-04' }, client, { ...admin, store, now })).json
    expect(o.endMonth).not.toBe(undefined)
  })
  it('explorer month: pkgRows returns that month materials (value bought in it, rate vs the month before)', async () => {
    const r = await call({ action: 'pkgRows', month: '2026-05' })
    const m = Object.fromEntries(r.materials.map(x => [x.k, x]))
    expect(r.month).toBe('2026-05')
    expect(m['FR-MAIL-PKG']).toMatchObject({ qty: 1000, value: 3000, rate: 3, rangeValue: 3000 })
    expect(m['FR-HEEL-BOX-PKG']).toMatchObject({ qty: 200, value: 2000, rate: 10 })
  })
  it('materials: rate as Product Cost uses it (ledger weighted, carried, master) and % change', async () => {
    const d = await call({})
    const m = Object.fromEntries(d.materials.map(x => [x.k, x]))
    // Value / qty bought = the end month; range totals beside; vendors = the range; vendorsM = the end month.
    expect(m['FR-MAIL-PKG']).toMatchObject({ rate: 4.5, prevRate: 3, chg: 0.5, src: 'ledger', qty: 1000, value: 4500, rangeQty: 2000, rangeValue: 7500, vendors: ['Pack One', 'Pack Two'], vendorsM: ['Pack Two', 'Pack One'], usedIn: 2, use60: 120 })
    expect(m['FR-HEEL-BOX-PKG']).toMatchObject({ rate: 10, src: 'ledger', from: '2026-05', usedIn: 1, qty: 0, value: 0, rangeValue: 2000 })
    expect(m['FR-LABEL-PKG']).toMatchObject({ rate: 45, src: 'master', qty: 0, usedIn: 1 })
    expect(d.kpis).toMatchObject({ moved: 1, perUnit: 45.3333, perUnitPrev: 43.8333 })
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
  it('bought vs used: one 60-day window ending at the last packaging purchase, both sides', async () => {
    const d = await call({})
    expect(d.window).toEqual({ from: '2026-04-27', to: '2026-06-25', days: 60, salesLoaded: true })
    // Used = units sold in the window × BOM qty (80 heel pads + 15 belts, 1 mailer each); Bought = mailers bought in it.
    expect(d.boughtUsed.find(x => x.k === 'FR-MAIL-PKG')).toMatchObject({ used: 95, bought: 2000 })
    expect(d.boughtUsed.find(x => x.k === 'FR-HEEL-BOX-PKG')).toMatchObject({ used: 30, bought: 200 }) // the re-booking is left out
    expect(d.coverage).toMatchObject({ noBomUnits: 4, noBomRev: 16000 })
  })
  it('units sold in the window not loadable → null, the section says so, nothing else changes', async () => {
    const pc = await import('../../api/product-cost.js')
    const { computePackagingTab } = await import('../../api/_packagingTab.js')
    const keep = pc.bqSource.loadRange
    pc.bqSource.loadRange = async () => { throw new Error('bq down') }
    expect(await pc.salesInWindow({ from: '2020-01-01', to: '2020-02-29' })).toBeNull()
    pc.bqSource.loadRange = keep
    const base = { packagingRaw: tables.purchase_ledger_packaging, pkgMaster: tables.packaging_sku_master, bom: tables.packaging_bom, mapping: bq.mapping,
      itemMaster: new Map(bq.items.map(r => [r.sku_key, r])), sales60: new Map(bq.sales.map(r => [r.sku_key, r])), startMonth: '2026-05', endMonth: '2026-06', win: { from: '2026-04-27', to: '2026-06-25' } }
    const off = computePackagingTab({ ...base, salesWin: null }), on = computePackagingTab({ ...base, salesWin: new Map(bq.range.map(r => [r.sku_key, r])) })
    expect(off.window.salesLoaded).toBe(false)
    expect(off.boughtUsed).toEqual([])
    expect(off.kpis).toEqual(on.kpis)
    expect(off.materials).toEqual(on.materials)
  })
  it('vendors and same item from 2+ vendors at rates > 5% apart', async () => {
    const d = await call({})
    // Range (as Domestic's Vendor savings / Vendor spend).
    expect(d.vendors.reduce((a, v) => a + v.value, 0)).toBeCloseTo(d.kpis.range.spend, 2)
    // Mailer: Pack One 1,500 @ 3.3333, Pack Two 500 @ 5 → 500 × 1.6667 = 833.35 above the lowest; ÷ 2 months.
    expect(d.multiVendor[0]).toMatchObject({ k: 'FR-MAIL-PKG', flag: true, extra: 833.35, saving: 416.68 })
    expect(d.multiVendor[0].vendors.map(v => [v.vendor, v.gapPct])).toEqual([['Pack One', 0], ['Pack Two', 0.5]])
    // like-for-like: 1.5× apart, cheapest 75% of the qty → counted (raw figures equal the counted ones)
    expect(d.multiVendor[0]).toMatchObject({ check: null, ratio: 1.5, cheapShare: 0.75, extraRaw: 833.35, savingRaw: 416.68 })
  })
  it('vendor names differing only by suffix / spacing / case / Pvt-Ltd are one vendor (display only)', async () => {
    const { vendorKey, vendorGroups } = await import('../../api/_packagingTab.js')
    expect(vendorKey('Yash Enterprises-Cr')).toBe(vendorKey('Yash Enterprises - Creditor'))
    expect(vendorKey('Asul Mg Creative Private Limited')).toBe(vendorKey('ASUL MG CREATIVE PVT LTD'))
    expect(vendorKey('BALAJI TRADING COMPANY')).toBe(vendorKey('Balaji Trading Company'))
    expect(vendorKey('Pack One')).not.toBe(vendorKey('Pack Two'))
    expect(vendorKey('Crafts Co')).not.toBe(vendorKey('Craft Co'))
    const g = vendorGroups([['Yash Enterprises-Cr', 100], ['Yash Enterprises - Creditor', 900], ['Yash Enterprises-Cr', 50]])
    expect(g.get(vendorKey('Yash Enterprises-Cr'))).toEqual({ name: 'Yash Enterprises - Creditor', names: ['Yash Enterprises - Creditor', 'Yash Enterprises-Cr'] })
  })
  it('"Packaging over 30% of goods": Data health count = Cost by product count (end month, Overall goods rate)', async () => {
    const d = await call({})
    const g = await call({ action: 'gaps' })
    const over = d.products.filter(r => r.share > 0.3).map(r => r.k).sort()
    expect(d.gapCounts.pkgHighShare ?? 0).toBe(over.length)
    expect((g.gaps.pkgHighShare || []).map(x => x.sku).sort()).toEqual(over)
  })
  it('Data health: the packaging gap lists, copied (admins); hidden for others', async () => {
    const g = await call({ action: 'gaps' })
    expect(Object.keys(g.gaps)).toEqual(expect.arrayContaining(['pkgMasterOnly', 'unmappedPackaging']))
    expect(g.gaps.pkgMasterOnly[0]).toMatchObject({ pkgSku: 'FR-LABEL-PKG' })
    const member = await call({}, { isAdmin: false, isReviewer: false, store: null })
    expect(member).toMatchObject({ gapsHidden: true, gapCards: [] })
  })
  it('only summary, gaps, pkgDetail, pkgRows, review and approve are served for packaging', async () => {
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
    // option B: the month's sign-off count moves by this packaging item only; the product part is unchanged
    expect(after.signoffCounts.pkgOpen).toBe(before.signoffCounts.pkgOpen - 1)
    expect(after.signoffCounts.open - after.signoffCounts.pkgOpen).toBe(before.signoffCounts.open - before.signoffCounts.pkgOpen)
    const prodQ = (await run({ source: 'overall', action: 'review', month: '2026-06', startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store })).json
    expect(prodQ.queue.some(x => x.k.startsWith('PKG:'))).toBe(false)
  })
  it('sign-off (option B): open packaging items count while the month is not signed; a signed month stays as it is', async () => {
    const s3 = memStore()
    const as = (who, b) => run({ source: 'overall', startMonth: '2026-05', endMonth: '2026-06', ...b }, client, { isAdmin: who === 'admin', isReviewer: true, user: { id: null, email: `${who}@local` }, store: s3 }).then(r => r)
    const pkgOpen = (await run({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store: s3 })).json.review.counts.open
    expect(pkgOpen).toBeGreaterThan(0)
    const sum = (await as('admin', {})).json.review.signoffCounts
    expect(sum.pkgOpen).toBe(pkgOpen)
    expect(sum.open).toBe((await as('admin', {})).json.review.counts.open + pkgOpen)
    // not signed: a non-admin reviewer is blocked while packaging items are open; an admin needs a note
    const r1 = await as('member', { action: 'signoff', month: '2026-06' })
    expect(r1.status).toBe(403); expect(r1.json.error).toMatch(/packaging/)
    expect((await as('admin', { action: 'signoff', month: '2026-06' })).status).toBe(400)
    const ok = await as('admin', { action: 'signoff', month: '2026-06', note: 'signed with open items' })
    expect(ok.status).toBe(200)
    expect(s3.db.so[0].open_items).toBe(sum.open)
    expect(Object.keys(s3.db.so[0].snapshot)).toEqual(['overall', 'domestic', 'import'])
    // signed: stays signed, not re-opened; packaging no longer counts for it; signing again is refused
    const signed = JSON.stringify(s3.db.so)
    expect((await as('admin', {})).json.review.signoffCounts.pkgOpen).toBe(0)
    expect((await run({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store: s3 })).json.review.signoffCounts.pkgOpen).toBe(0)
    expect((await as('admin', { action: 'signoff', month: '2026-06', note: 'again' })).status).toBe(409)
    expect(JSON.stringify(s3.db.so)).toBe(signed)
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

describe('Vendor savings: like-for-like rule (12 Dec)', () => {
  it('counts only rates within 2× and a cheapest lot of at least 10% of the qty; Check = rates more than 2× apart only', async () => {
    const { likeForLike } = await import('../../api/_packagingTab.js')
    const L = (...v) => v.map(([qty, rate]) => ({ qty, rate }))
    expect(likeForLike(L([500, 10], [500, 20]))).toMatchObject({ check: null, counted: true }) // exactly 2× and 50%
    expect(likeForLike(L([100, 10], [900, 15]))).toMatchObject({ check: null, counted: true }) // exactly 10%
    expect(likeForLike(L([2000, 19], [19800, 120]))).toMatchObject({ check: ['ratio', 'smallLot'], counted: false }) // FR-OLSC-POUCH
    expect(likeForLike(L([1460, 84.21], [4435, 179.3]))).toMatchObject({ check: ['ratio'], counted: false })
    // within 2× but the cheap lot is under 10%: left out of the saving, not in Check
    expect(likeForLike(L([670, 415.52], [8841, 423.51]))).toMatchObject({ check: null, smallLot: true, counted: false })
    expect(likeForLike(L([5, 0], [5, 4]))).toMatchObject({ check: ['ratio'], counted: false }) // zero rate: no ratio
  })
})

describe('Vendor aliases and "may be incomplete" months (12 Dec)', () => {
  it('the alias list joins names that differ in words; other names keep the suffix rule', async () => {
    const { vendorKey, vendorGroups, aliasMap } = await import('../../api/_packagingTab.js')
    expect(vendorKey('Asul Mg')).toBe(vendorKey('ASUL MG CREATIVE PVT LTD'))
    expect(vendorKey('Asul Mg', aliasMap([]))).not.toBe(vendorKey('Asul Mg Creative Private Limited', aliasMap([])))
    const g = vendorGroups([['Asul Mg', 100], ['Asul Mg Creative Private Limited', 900]])
    expect(g.get(vendorKey('Asul Mg'))).toEqual({ name: 'Asul Mg Creative Private Limited', names: ['Asul Mg Creative Private Limited', 'Asul Mg'] })
    expect(vendorKey('Best Pack')).not.toBe(vendorKey('Asul Mg'))
  })
  it('flags a month under 70% of the average line count of the 3 months before', async () => {
    const { packagingCoverage } = await import('../../api/_packagingTab.js')
    const line = (date, n) => Array.from({ length: n }, () => ({ date, voucher_type: 'Purchase', quantity: 1, line_item_gross_total_exc_gst: 1 }))
    const raw = [...line('2026-08-10', 100), ...line('2026-09-10', 100), ...line('2026-10-10', 100), ...line('2026-11-10', 69), ...line('2026-12-30', 70)] // no fix date: +1 day, so 30 Dec → 31 Dec (month complete)
    const c = packagingCoverage(raw, ['2026-10', '2026-11', '2026-12']).months
    expect(c[0].incomplete).toBeUndefined()
    expect(c[1]).toMatchObject({ m: '2026-11', lines: 69, partial: false, incomplete: { lines: 69, avg: 100, months: 3 } })
    expect(c[2].incomplete).toBeUndefined() // 70 vs avg(100, 100, 69) = 89.7 → 78%: not flagged
  })
})
