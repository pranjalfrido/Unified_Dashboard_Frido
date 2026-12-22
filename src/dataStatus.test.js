import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { extractStamps, stripStamps, sameApartFromStamps, applyStamps, overlayStatus, statusKeyOf } from './dataStatus.js'
import { planCommit, DATA_FILES } from '../scripts/commit-data-cache.mjs'
import { loadDataFile, _resetStatus } from './dataCache.js'

const A = { asOf: '2026-12-22T11:26:58.579Z', mtdStart: '2026-11-01', rows: [{ asOf: '2026-01-01T00:00:00Z', v: 1 }], cost: { asOf: '2026-12-22T11:00:00Z', total: 5 }, views: { stock: { generatedAt: '2026-12-22T11:00:00Z', n: 2 } } }
const B = { ...A, asOf: '2026-12-22T12:27:24.124Z', cost: { ...A.cost, asOf: '2026-12-22T12:00:00Z' }, views: { stock: { ...A.views.stock, generatedAt: '2026-12-22T12:00:00Z' } } }

describe('timestamp fields', () => {
  it('extracts top-level and nested stamps, not those inside arrays', () => {
    expect(extractStamps(A)).toEqual({ asOf: A.asOf, 'cost.asOf': A.cost.asOf, 'views.stock.generatedAt': A.views.stock.generatedAt })
  })
  it('two files differing only in stamps are the same; a real change is not', () => {
    expect(sameApartFromStamps(A, B)).toBe(true)
    expect(sameApartFromStamps(A, { ...B, mtdStart: '2026-12-01' })).toBe(false)
    expect(sameApartFromStamps(A, { ...B, rows: [{ asOf: '2026-01-01T00:00:00Z', v: 2 }] })).toBe(false)
    expect(stripStamps(A).asOf).toBeUndefined()
  })
  it('applyStamps writes the new stamps onto an old copy, existing paths only', () => {
    const old = JSON.parse(JSON.stringify(A)), e = extractStamps(B)
    applyStamps(old, { ...e, 'nope.asOf': 'x' })
    expect(old.asOf).toBe(B.asOf); expect(old.cost.asOf).toBe(B.cost.asOf); expect(old.views.stock.generatedAt).toBe(B.views.stock.generatedAt); expect(old.nope).toBeUndefined()
  })
  it('overlayStatus looks the file up by name', () => {
    const st = { files: { 'sales-data.json': { asOf: 'NEW' }, 'alloc/x.json': { asOf: 'ALLOC' } } }
    expect(overlayStatus(st, '/sales-data.json?v=1', { asOf: 'old' }).asOf).toBe('NEW')
    expect(overlayStatus(st, '/other.json', { asOf: 'old' }).asOf).toBe('old')
    expect(statusKeyOf('/alloc/x.json')).toBe('alloc/x.json')
  })
})

describe('commit plan', () => {
  let gen, pub
  const w = (dir, name, o) => fs.writeFileSync(path.join(dir, name), JSON.stringify(o))
  beforeEach(() => { gen = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-')); pub = fs.mkdtempSync(path.join(os.tmpdir(), 'pub-')) })
  it('commits only files that changed apart from stamps, always writes data-status.json with every file\'s stamps', () => {
    w(pub, 'pnl-data-lastmonth.json', A); w(gen, 'pnl-data-lastmonth.json', B)               // only stamps differ
    w(pub, 'sales-data.json', A); w(gen, 'sales-data.json', { ...B, mtdStart: '2026-12-01' }) // real change
    w(gen, 'ads-data.json', B)                                                                  // new file
    const r = planCommit({ generatedDir: gen, publicDir: pub, now: new Date('2026-12-22T13:00:00Z') })
    expect(r.skipped).toEqual(['pnl-data-lastmonth.json'])
    expect(r.toAdd.sort()).toEqual(['public/ads-data.json', 'public/data-status.json', 'public/sales-data.json'])
    const st = JSON.parse(fs.readFileSync(path.join(pub, 'data-status.json'), 'utf8'))
    expect(st.generatedAt).toBe('2026-12-22T13:00:00.000Z')
    expect(st.files['pnl-data-lastmonth.json'].asOf).toBe(B.asOf)   // skipped file still shows today's time
    expect(Object.keys(st.files).sort()).toEqual(['ads-data.json', 'pnl-data-lastmonth.json', 'sales-data.json'])
  })
  it('a file the run did not generate keeps its previous status entry', () => {
    w(pub, 'data-status.json', { generatedAt: 'old', files: { 'inv-data-7d.json': { asOf: 'KEEP' } } })
    w(gen, 'sales-data.json', B)
    planCommit({ generatedDir: gen, publicDir: pub })
    expect(JSON.parse(fs.readFileSync(path.join(pub, 'data-status.json'), 'utf8')).files['inv-data-7d.json'].asOf).toBe('KEEP')
  })
  it('lists every file the workflow used to add', () => { expect(DATA_FILES).toContain('pnl-data-lastmonth.json'); expect(DATA_FILES).toHaveLength(28) })
})

describe('loadDataFile overlays data-status.json', () => {
  beforeEach(() => _resetStatus())
  const mk = (map) => vi.fn(async (url) => { const b = map[url.split('?')[0]]; return b === undefined ? { ok: false, status: 404 } : { ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) } })
  it('a file whose own asOf is old shows the status time', async () => {
    const f = mk({ '/sales-data.json': A, '/data-status.json': { files: { 'sales-data.json': { asOf: '2026-12-22T14:00:00.000Z' } } } })
    const j = await loadDataFile('/sales-data.json', { fetcher: f, uid: null })
    expect(j.asOf).toBe('2026-12-22T14:00:00.000Z')
  })
  it('no status file (old deploy) leaves the file as it is', async () => {
    const f = mk({ '/sales-data.json': A })
    expect((await loadDataFile('/sales-data.json', { fetcher: f, uid: null })).asOf).toBe(A.asOf)
  })
})

describe('same data, different noise', () => {
  it('ignores key order, row order and float jitter, but not a real change', () => {
    const a = { total: 2937509.873639675, rows: [{ d: '2026-11-07', p: 'Blinkit', spend: 2083.8 }, { d: '2026-11-11', p: 'Flipkart', spend: 3723.89 }], m: { x: 1, y: 2 } }
    const b = { m: { y: 2, x: 1 }, rows: [{ p: 'Flipkart', d: '2026-11-11', spend: 3723.890000000001 }, { spend: 2083.8, d: '2026-11-07', p: 'Blinkit' }], total: 2937509.873639674 }
    expect(sameApartFromStamps(a, b)).toBe(true)
    expect(sameApartFromStamps(a, { ...b, total: 2937510.9 })).toBe(false)
    expect(sameApartFromStamps(a, { ...b, rows: [{ ...b.rows[0], spend: 3724 }, b.rows[1]] })).toBe(false)
    expect(sameApartFromStamps(a, { ...b, rows: [b.rows[0]] })).toBe(false)
    expect(sameApartFromStamps({ n: [3, 1, 2] }, { n: [1, 2, 3] })).toBe(true)
    expect(sameApartFromStamps({ n: 'a' }, { n: 'b' })).toBe(false)
    expect(sameApartFromStamps({ spend: 10217 }, { spend: 10216 })).toBe(true)     // rounding flip at 1,000+
    expect(sameApartFromStamps({ orders: 292 }, { orders: 293 })).toBe(false)       // a small count is a real change
    expect(sameApartFromStamps({ spend: 10217 }, { spend: 10219 })).toBe(false)
  })
})
