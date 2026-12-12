import { describe, it, expect, vi, beforeAll } from 'vitest'
import { bq, client, memStore } from './packagingFixture.js'

// Packaging tab, Bought vs used — when the window read fails or comes back empty while the 60-day sales has rows, the
// tab must say "could not be loaded" (salesLoaded false, no Used rows), never show zeros; and the failure isn't cached.
// Fake BigQuery client only; nothing is sent anywhere. Own file so the module cache starts empty.
const fake = vi.hoisted(() => ({ jobs: [], rows: [], fail: false }))
vi.mock('../../api/_bq.js', () => ({
  getBQ: () => ({
    createQueryJob: async opts => {
      fake.jobs.push(opts)
      if (fake.fail) throw new Error('Access Denied')
      return [{ getQueryResults: async () => [fake.rows], getMetadata: async () => [{ statistics: { query: { totalBytesBilled: '10485760', cacheHit: false } } }] }]
    },
  }),
}))

let pc
const admin = { isAdmin: true, user: { id: null, email: 'admin@local' } }
const open = () => pc.runProductCost({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store: memStore() }).then(r => r.json)
beforeAll(async () => {
  pc = await import('../../api/product-cost.js')
  pc.bqSource.load = async () => bq
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('Bought vs used — window read empty or failed', () => {
  it('0 rows while the 60-day sales has rows → not loaded, no zeros', async () => {
    expect(bq.sales.length).toBeGreaterThan(0)
    fake.rows = []
    const d = await open()
    expect(d.window).toMatchObject({ from: '2026-04-27', to: '2026-06-25', salesLoaded: false })
    expect(d.boughtUsed).toEqual([])
    expect(fake.jobs).toHaveLength(1)
  })
  it('rows with no SKU key (all filtered out) → not loaded', async () => {
    fake.rows = [{ sku_key: null, qty: 5, revenue: 100 }]
    const d = await open()
    expect(d.window.salesLoaded).toBe(false)
    expect(d.boughtUsed).toEqual([])
  })
  it('query error → not loaded', async () => {
    fake.fail = true
    const d = await open()
    expect(d.window.salesLoaded).toBe(false)
    expect(d.boughtUsed).toEqual([])
    fake.fail = false
  })
  it('the failures are not cached: the next good read fills Used', async () => {
    const before = fake.jobs.length
    fake.rows = bq.range
    const d = await open()
    expect(fake.jobs.length).toBe(before + 1)
    expect(d.window.salesLoaded).toBe(true)
    expect(d.boughtUsed.some(r => r.used > 0)).toBe(true)
  })
})
