import { describe, it, expect, vi, beforeAll } from 'vitest'
import { BigQuery } from '@google-cloud/bigquery'
import { bq, client, memStore } from './packagingFixture.js'

// Packaging tab, Bought vs used — conditions Suraj set for the production query (11 Dec): it runs only when the Packaging
// tab is opened, the end date is a parameter (the last packaging-ledger date, never CURRENT_DATE()), and every run logs
// its bytes billed. Fake BigQuery client only; nothing is sent anywhere.
const fake = vi.hoisted(() => ({ jobs: [] }))
vi.mock('../../api/_bq.js', () => ({
  getBQ: () => ({
    createQueryJob: async opts => {
      fake.jobs.push(opts)
      const job = { getQueryResults: async () => [fake.rows || []], getMetadata: async () => [{ statistics: { query: { totalBytesBilled: '36700160', totalBytesProcessed: '36098776', cacheHit: false } } }] }
      return [job]
    },
  }),
}))

let pc, rangeCalls
const admin = { isAdmin: true, user: { id: null, email: 'admin@local' } }
beforeAll(async () => {
  pc = await import('../../api/product-cost.js')
  pc.bqSource.load = async () => bq
  const real = pc.bqSource.loadRange
  rangeCalls = []
  pc.bqSource.loadRange = async (s, e) => { rangeCalls.push([s, e]); return real(s, e) }
  fake.rows = bq.range
})

describe('Bought vs used — BigQuery read', () => {
  it('SQL: dates are query parameters; no CURRENT_DATE(), no date written into the text', () => {
    expect(pc.BQ_SQL.salesRange).toContain('OrderDate BETWEEN @start AND @end')
    expect(pc.BQ_SQL.salesRange).not.toMatch(/CURRENT_DATE|\d{4}-\d{2}-\d{2}/)
  })
  it('never runs for Overall / Domestic / Import / In-house or the month sign-off', async () => {
    const store = memStore()
    for (const source of ['overall', 'domestic', 'import', 'inhouse']) await pc.runProductCost({ source, startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store })
    await pc.runProductCost({ source: 'overall', startMonth: '2026-05', endMonth: '2026-06', action: 'review', month: '2026-06' }, client, { ...admin, store })
    await pc.runProductCost({ source: 'overall', startMonth: '2026-05', endMonth: '2026-06', action: 'signoff', month: '2026-06', note: 'test' }, client, { ...admin, store })
    expect(rangeCalls).toEqual([])
    expect(fake.jobs).toEqual([])
  })
  it('runs once when the Packaging tab opens: end = last packaging-ledger date, 60 days, bytes capped and logged', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const d = (await pc.runProductCost({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-06' }, client, { ...admin, store: memStore() })).json
    expect(rangeCalls).toEqual([['2026-04-27', '2026-06-25']])
    expect(d.window).toMatchObject({ from: '2026-04-27', to: '2026-06-25', salesLoaded: true })
    expect(fake.jobs).toHaveLength(1)
    expect(fake.jobs[0]).toMatchObject({ query: pc.BQ_SQL.salesRange, types: { start: 'DATE', end: 'DATE' }, maximumBytesBilled: '1000000000' })
    // What the real library sends for each parameter: the date value must be there (a plain string typed DATE is
    // dropped by @google-cloud/bigquery v8 → NULL → 0 rows; that was the production "Used = 0" bug, 12 Dec).
    const sent = Object.fromEntries(Object.entries(fake.jobs[0].params).map(([k, v]) => [k, BigQuery.valueToQueryParameter_(v, fake.jobs[0].types[k])]))
    expect(sent).toEqual({ start: { parameterType: { type: 'DATE' }, parameterValue: { value: '2026-04-27' } }, end: { parameterType: { type: 'DATE' }, parameterValue: { value: '2026-06-25' } } })
    const line = log.mock.calls.map(c => String(c[0])).find(s => s.startsWith('[bq] '))
    expect(JSON.parse(line.slice(5))).toMatchObject({ route: 'product-cost', query: 'salesRange', start: '2026-04-27', end: '2026-06-25', rows: 3, bytesBilled: 36700160, cacheHit: false })
    // Opening it again (or the drill-down) uses the 6 h cache: no second read.
    await pc.runProductCost({ source: 'packaging', startMonth: '2026-05', endMonth: '2026-06', action: 'pkgDetail', sku: 'FR-MAIL-PKG', month: '2026-06' }, client, { ...admin, store: memStore() })
    expect(fake.jobs).toHaveLength(1)
    log.mockRestore()
  })
  it('a bad window never reaches BigQuery', async () => {
    await expect(pc.bqSource.loadRange('2026-1-1', '2026-02-01')).rejects.toThrow('bad sales window')
    expect(fake.jobs).toHaveLength(1)
  })
})
