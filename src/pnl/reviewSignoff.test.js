import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { computeDomestic, lineKey, overrideAt } from '../../api/_productCostCalc.js'
import { adjFrom, buildQueue, snapshotOf, diffSnapshot, validateAdjustment, liveLineKeys } from '../../api/_pcReview.js'
import * as pc from '../../api/product-cost.js'

// Product Cost → Review & sign-off (2026-12-06).
let id = 0
const L = (date, name, qty, value, extra = {}) => ({ id: ++id, inserted_at: '2026-12-05T00:00:00Z', date, product_name: name, vendor_name: 'V', voucher_type: 'Purchase', voucher_no: `X${id}`, quantity: qty, line_item_gross_total_exc_gst: value, unit_of_measure: 'Nos', ...extra })
const FIX = '2026-01-01T00:00:00Z'
const mapping = [['Pillow', 'FR-P1'], ['Pillow Box', 'FR-P1-PKG'], ['Cozy Classic', 'FR-CC1'], ['Mailer', 'FR-MAILER-PKG']].map(([productid, masterskucode]) => ({ productid, masterskucode }))
const pkgMaster = [{ packaging_sku: 'FR-P1-PKG', cost_per_unit: '10' }, { packaging_sku: 'FR-CC-PKG', cost_per_unit: '152' }, { packaging_sku: 'FR-MAILER-PKG', cost_per_unit: '5' }]
const domesticRaw = [
  L('2026-09-10', 'Pillow', 100, 10000),                        // ₹100
  L('2026-10-05', 'Pillow', 100, 10000), L('2026-10-20', 'Pillow', 10, 47000),   // a wrong ₹4,700 line in Oct
  L('2026-09-10', 'Cozy Classic', 100, 15200),
]
const packagingRaw = [L('2026-09-01', 'Pillow Box', 100, 1000), L('2026-10-01', 'Mailer', 100, 500)]
const bom = [{ product_code: 'FR-P1', packaging_sku: 'FR-P1-PKG', qty_per_unit: 1 }, { product_code: 'FR-CC1', packaging_sku: 'FR-CC-PKG', qty_per_unit: 1 }]
const itemMaster = new Map([['FR-P1', { sku: 'FR-P1', sub_category: 'Pillow', category: 'Sleep' }], ['FR-CC1', { sku: 'FR-CC1', sub_category: 'Cozy Classic', category: 'Sleep' }]])
const sales60 = new Map([['FR-P1', { qty: 100, revenue: 60000, qty30: 50, revenue30: 30000 }], ['FR-CC1', { qty: 100, revenue: 40000, qty30: 50, revenue30: 20000 }]])
const run = adjRows => computeDomestic({ domesticRaw, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current: [], startMonth: '2026-09', endMonth: '2026-11', fixAt: FIX, adj: adjFrom(adjRows) })
const at = (c, k, m) => c.rows.find(r => r.k === k && r.m === m)
const bad = domesticRaw[2]
const badKey = lineKey('domestic', '2026-10-20', bad) // uploaded after the date fix: stored date as is

describe('adjustments in the calculation', () => {
  it('no adjustments: the wrong line lifts October (₹570 avg)', () => {
    const c = run([])
    expect(at(c, 'FR-P1', '2026-10').rate).toBeCloseTo(57000 / 110, 4)
  })
  it('excluding a line recalculates the rate without it, lists it, and keeps the key across re-uploads', () => {
    const c = run([{ id: 'a1', kind: 'exclude_line', line_key: badKey, reason: 'wrong booking', created_at: '2026-12-06T10:00:00Z' }])
    expect(at(c, 'FR-P1', '2026-10').rate).toBe(100)
    expect(c._detail.reviewExcluded.map(l => [l.key, l.lk, l.adj.id])).toEqual([['FR-P1', badKey, 'a1']])
    expect(liveLineKeys({ domesticRaw: domesticRaw.map(r => ({ ...r, id: r.id + 1000 })), packagingRaw, fixAt: FIX }).has(badKey)).toBe(true) // new row ids, same key
    expect(liveLineKeys({ domesticRaw: domesticRaw.filter(r => r !== bad), packagingRaw, fixAt: FIX }).has(badKey)).toBe(false) // fixed in Tally → stale
  })
  it('a product override (no to_month) holds over purchases already uploaded, ends on one uploaded after it, and shows the ledger rate it replaced', () => {
    // The test lines were uploaded 5 Dec. Saved 6 Dec → the Sep / Oct purchases are the ones being corrected: still overridden.
    const o = { id: 'o1', kind: 'override_rate', sku: 'FR-P1', sku_kind: 'product', rate: 90, from_month: '2026-09', to_month: null, reason: 'agreed price', created_at: '2026-12-06T10:00:00Z' }
    const c = run([o])
    expect(at(c, 'FR-P1', '2026-09')).toMatchObject({ rate: 90, rb: 'override', lr: 100 })
    expect(at(c, 'FR-P1', '2026-10')).toMatchObject({ rate: 90, rb: 'override' })
    // Saved 1 Dec → the Oct purchases were uploaded after it: a new purchase takes over from Oct.
    const early = run([{ ...o, created_at: '2026-12-01T10:00:00Z' }])
    expect(at(early, 'FR-P1', '2026-10').rb).toBe('ledger')
    const c2 = run([{ ...o, to_month: '2026-09' }])
    expect(at(c2, 'FR-P1', '2026-10').rb).toBe('ledger') // ended by its own end month
  })
  it('a packaging override replaces the master cost (Cozy Classic box at the pillow price)', () => {
    expect(at(run([]), 'FR-CC1', '2026-11').pack).toBe(152)
    const c = run([{ id: 'p1', kind: 'override_rate', sku: 'FR-CC-PKG', sku_kind: 'packaging', rate: 20, from_month: '2026-04', reason: 'regular Cozy box', created_at: '2026-12-06T10:00:00Z' }])
    expect(at(c, 'FR-CC1', '2026-11')).toMatchObject({ pack: 20, pb: 'override' })
  })
  it('removed adjustments are ignored, and the version changes with every add / remove', () => {
    const a = { id: 'a1', kind: 'exclude_line', line_key: badKey, reason: 'x y', created_at: '2026-12-06T10:00:00Z' }
    const v1 = adjFrom([a]).version, v2 = adjFrom([{ ...a, removed_at: '2026-12-06T11:00:00Z' }]).version
    expect(v1).not.toBe(v2)
    expect(at(run([{ ...a, removed_at: '2026-12-06T11:00:00Z' }]), 'FR-P1', '2026-10').rate).toBeCloseTo(57000 / 110, 4)
  })
  it('overrideAt: the latest-created override wins when two overlap', () => {
    const list = [{ id: 1, rate: 1, from_month: '2026-01', created_at: 'a' }, { id: 2, rate: 2, from_month: '2026-05', created_at: 'b' }]
    expect(overrideAt(list, '2026-06', new Set()).id).toBe(2)
    expect(overrideAt(list, '2026-03', new Set()).id).toBe(1)
  })
})

describe('review queue', () => {
  it('lists moved / over-price SKUs with plain reasons; an approval stands until the COGS changes', () => {
    const c = run([])
    const q = buildQueue({ calc: c, month: '2026-10' })
    const p1 = q.items.find(x => x.k === 'FR-P1')
    expect(p1.status).toBe('open')
    expect(p1.reasons.map(r => r.code)).toEqual(expect.arrayContaining(['moved', 'asp']))
    const ok = buildQueue({ calc: c, month: '2026-10', approvals: new Map([['FR-P1', { cogs: at(c, 'FR-P1', '2026-10').cogs, reviewed_by_email: 'r@x' }]]) })
    expect(ok.items.find(x => x.k === 'FR-P1')).toMatchObject({ status: 'approved', approvedBy: 'r@x' })
    const moved = buildQueue({ calc: c, month: '2026-10', approvals: new Map([['FR-P1', { cogs: 1 }]]) })
    expect(moved.items.find(x => x.k === 'FR-P1')).toMatchObject({ status: 'open' })
    expect(moved.items.find(x => x.k === 'FR-P1').reasons[0].code).toBe('changed')
  })
  it('snapshot diff lists what changed since sign-off', () => {
    const before = snapshotOf(run([]), '2026-10')
    const after = snapshotOf(run([{ id: 'a1', kind: 'exclude_line', line_key: badKey, reason: 'x y z', created_at: '2026-12-06T10:00:00Z' }]), '2026-10')
    expect(diffSnapshot(before, after).map(x => x.k)).toEqual(['FR-P1'])
    expect(diffSnapshot(before, before)).toEqual([])
  })
  it('validates adjustments (reason, line key, rate, months)', () => {
    expect(validateAdjustment({ kind: 'exclude_line', ledger: 'domestic', lineKey: badKey, reason: '' }).error).toMatch(/reason/)
    expect(validateAdjustment({ kind: 'exclude_line', ledger: 'import', lineKey: badKey, reason: 'abc' }).error).toMatch(/ledger/)
    expect(validateAdjustment({ kind: 'exclude_line', ledger: 'domestic', lineKey: badKey, reason: 'wrong item' }).row).toMatchObject({ kind: 'exclude_line', line_key: badKey })
    expect(validateAdjustment({ kind: 'override_rate', skuKind: 'product', sku: 'FR-P1', rate: 0, fromMonth: '2026-10', reason: 'abc' }).error).toMatch(/Rate/)
    expect(validateAdjustment({ kind: 'override_rate', skuKind: 'product', sku: 'FR-P1', rate: 90, fromMonth: '2026-10', toMonth: '2026-09', reason: 'abc' }).error).toMatch(/toMonth/)
  })
})

// The whole route with an in-memory Supabase reader, review store and saved BigQuery results (no network).
function fakeSb(tables) {
  return { from: t => { const q = { select: () => q, order: () => q, gte: () => q, lte: () => q, range: (a, b) => Promise.resolve({ data: (tables[t] || []).slice(a, b + 1), error: null }) }; return q } }
}
function memStore() {
  const db = { adj: [], ap: [], so: [] }
  let n = 0
  const now = () => new Date(Date.now() + n++).toISOString()
  return {
    db,
    adjustments: async () => db.adj.map(x => ({ ...x })),
    addAdjustment: async row => { const r = { id: `adj${n}`, created_at: now(), ...row }; db.adj.push(r); return r },
    removeAdjustment: async (id, by) => { const r = db.adj.find(x => x.id === id && !x.removed_at); if (!r) return []; Object.assign(r, { removed_at: now(), removed_by_email: by.email, removed_reason: by.reason }); return [r] },
    approvals: async m => db.ap.filter(x => x.month === m),
    approve: async rows => { for (const r of rows) { db.ap = db.ap.filter(x => !(x.month === r.month && x.sku === r.sku)); db.ap.push(r) } return rows },
    unapprove: async (m, skus) => { db.ap = db.ap.filter(x => !(x.month === m && skus.includes(x.sku))); return [] },
    signoffs: async m => db.so.filter(x => x.month === m).slice().reverse(),
    addSignoff: async row => { const r = { id: `so${n}`, signed_at: now(), ...row }; db.so.push(r); return r },
    reopen: async (soId, by) => { const r = db.so.find(x => x.id === soId); Object.assign(r, { status: 'reopened', reopened_by_email: by.email, reopen_reason: by.reason }); return [r] },
  }
}

describe('route: review, adjust, approve, sign off, re-open', () => {
  const sb = fakeSb({ purchase_ledger_packaging: packagingRaw, purchase_ledger_domestic: domesticRaw, purchase_ledger_import: [], packaging_sku_master: pkgMaster, packaging_bom: bom, product_cogs_monthly: [] })
  const orig = pc.bqSource.load
  beforeAll(() => { pc.bqSource.load = async () => ({ mapping, items: [...itemMaster.values()].map(i => ({ sku_key: i.sku, ...i })), sales: [...sales60].map(([k, s]) => ({ sku_key: k, ...s })) }) })
  afterAll(() => { pc.bqSource.load = orig })
  const store = memStore()
  const reviewer = { isAdmin: false, isReviewer: true, user: { id: 'u-b', email: 'reviewer@x' }, store }
  const admin = { isAdmin: true, isReviewer: true, user: { id: 'u-a', email: 'admin@x' }, store }
  const base = { source: 'domestic', startMonth: '2026-09', endMonth: '2026-10' }
  const call = (body, who = reviewer) => pc.runProductCost({ ...base, ...body }, sb, who)

  it('a viewer without the review key is refused before any data is read', async () => {
    expect((await pc.runProductCost({ ...base, action: 'review' }, sb, { isAdmin: false, isReviewer: false })).status).toBe(403)
  })
  it('summary carries the review progress; the queue explains each SKU', async () => {
    const s = await call({})
    expect(s.json.review).toMatchObject({ canReview: true, month: '2026-10' })
    expect(s.json.gapCards).toBeDefined() // reviewers see Data health
    const r = await call({ action: 'review' })
    expect(r.json.queue.find(x => x.k === 'FR-P1').status).toBe('open')
  })
  it('exclude a line → the rate drops at once; the trail shows who and why; undo restores it', async () => {
    const w = await call({ action: 'adjust', kind: 'exclude_line', ledger: 'domestic', lineKey: badKey, sku: 'FR-P1', lineInfo: { date: '2026-10-20', voucher: bad.voucher_no, name: 'Pillow', qty: 10, value: 47000 }, reason: 'Wrong item booked' })
    expect(w.json.ok).toBe(true)
    const d = await call({ action: 'detail', sku: 'FR-P1', month: '2026-10' })
    expect(d.json.row.rate).toBe(100)
    expect(d.json.excludedLines[0]).toMatchObject({ lk: badKey, adj: { reason: 'Wrong item booked' } })
    const r = await call({ action: 'review' })
    expect(r.json.adjustments[0]).toMatchObject({ created_by_email: 'reviewer@x', active: true, stale: false })
    expect(r.json.queue.find(x => x.k === 'FR-P1').adjusted).toBe(true)
    await call({ action: 'unadjust', id: w.json.adjustment.id, reason: 'checked, booking is right' })
    expect((await call({ action: 'detail', sku: 'FR-P1', month: '2026-10' })).json.row.rate).toBeCloseTo(57000 / 110, 4)
    await call({ action: 'adjust', kind: 'exclude_line', ledger: 'domestic', lineKey: badKey, sku: 'FR-P1', lineInfo: {}, reason: 'Wrong item booked' })
  })
  it('a reviewer cannot sign off with open items; approving clears them; sign-off snapshots and later changes show', async () => {
    const before = await call({ action: 'review' })
    const open = before.json.queue.filter(x => x.status === 'open').map(x => x.k)
    expect((await call({ action: 'signoff', month: '2026-10' })).status).toBe(open.length ? 403 : 200)
    await call({ action: 'approve', month: '2026-10', skus: open })
    // Option B (2026-12-11): open packaging "to review" items count too, until the month is signed off.
    const pkgOpen = (await call({ source: 'packaging', action: 'review', month: '2026-10' })).json.queue.filter(x => x.status === 'open' && x.tier === 'check').map(x => x.k)
    if (pkgOpen.length) {
      expect((await call({ action: 'signoff', month: '2026-10' })).status).toBe(403)
      await call({ source: 'packaging', action: 'approve', month: '2026-10', skus: pkgOpen })
    }
    const so = await call({ action: 'signoff', month: '2026-10' })
    expect(so.status).toBe(200)
    expect(store.db.so[0].snapshot.domestic['FR-P1']).toBeGreaterThan(0)
    expect((await call({ action: 'signoff', month: '2026-10' })).status).toBe(409)
    // A packaging override after sign-off → "changed since sign-off" for the SKU, and it goes back to the queue.
    await call({ action: 'adjust', kind: 'override_rate', skuKind: 'packaging', sku: 'FR-P1-PKG', rate: 12, fromMonth: '2026-09', reason: 'new box price' })
    const after = await call({ action: 'review', month: '2026-10' })
    expect(after.json.changed.map(x => x.k)).toEqual(['FR-P1'])
    expect(after.json.queue.find(x => x.k === 'FR-P1').status).toBe('open')
  })
  it('only an admin re-opens (with a reason); an admin may sign off with open items only with a note', async () => {
    expect((await call({ action: 'reopen', month: '2026-10', reason: 'redo' })).status).toBe(403)
    expect((await call({ action: 'reopen', month: '2026-10', reason: 'redo' }, admin)).status).toBe(200)
    expect((await call({ action: 'signoff', month: '2026-10' }, admin)).status).toBe(400)
    expect((await call({ action: 'signoff', month: '2026-10', note: 'box price confirmed by accounts' }, admin)).status).toBe(200)
    expect(store.db.so.at(-1)).toMatchObject({ signed_by_email: 'admin@x' })
    expect(store.db.so.at(-1).open_items).toBe(2) // FR-P1 (changed by the override) + its packaging FR-P1-PKG (overridden → to review)
  })
})

describe('review queue: approvals carry to the next month while the COGS is unchanged', () => {
  it('approved in Sep at the same COGS → approved in Oct (carried); a changed COGS → back to review', () => {
    const c = run([])
    const oct = at(c, 'FR-CC1', '2026-10')
    const q = buildQueue({ calc: c, month: '2026-10', prevApprovals: new Map([['FR-CC1', { month: '2026-09', cogs: oct.cogs, reviewed_by_email: 'r@x' }]]) })
    expect(q.items.find(x => x.k === 'FR-CC1')).toMatchObject({ status: 'approved', carriedFrom: '2026-09' })
    const q2 = buildQueue({ calc: c, month: '2026-10', prevApprovals: new Map([['FR-CC1', { month: '2026-09', cogs: oct.cogs * 1.2 }]]) })
    expect(q2.items.find(x => x.k === 'FR-CC1')?.status).not.toBe('approved')
  })
  it('a packaging item bought per roll does not flag products whose BOM qty is below 1', async () => {
    const { bookingChecks } = await import('../../api/_productCostCalc.js')
    expect(typeof bookingChecks).toBe('function')
    const calc = { rows: [{ k: 'A', m: '2026-10', cogs: 10 }], skus: {}, gaps: { pkgOddRate: [{ pkgSku: 'LBL', ratio: null, reason: 'Bought per ROL' }] },
      _detail: { packagingFor: () => ({ lines: [{ pkgSku: 'LBL', qty: 0.002 }] }) } }
    expect(buildQueue({ calc, month: '2026-10' }).items).toEqual([])
    calc._detail.packagingFor = () => ({ lines: [{ pkgSku: 'LBL', qty: 1 }] })
    expect(buildQueue({ calc, month: '2026-10' }).items[0].reasons[0].text).toMatch(/Bought per ROL/)
  })
})
