// The account-level twin CTEs added to the logistics query (api/_logisticsAcc.js): every twin is present, groups by account too and is selected as JSON.
import { describe, it, expect, vi } from 'vitest'
import { writeFileSync } from 'node:fs'
import process from 'node:process'

let captured = null
vi.mock('../../api/_bq.js', () => ({
  getBQ: () => ({ query: async ({ query }) => { captured = query; return [[]] } }),
  requestTimer: () => ({ queryTimings: [], finish: () => {}, markCacheMiss: () => {}, markCacheHit: () => {} }),
}))
const { default: handler } = await import('../../api/logistics.js')
const { ACCOUNT_TWINS } = await import('../../api/_logisticsAcc.js')

describe('logistics query account twins', () => {
  it('builds the query with every twin', async () => {
    const res = { setHeader() {}, status() { return res }, json() { return res }, end() {} }
    await handler({ method: 'POST', body: { start: '2026-11-01', end: '2026-11-30', sddNdd: 'all' }, headers: {} }, res)
    expect(captured).toBeTruthy()
    for (const t of ACCOUNT_TWINS) {
      expect(captured).toContain(`${t.twin} AS (`)
      expect(captured).toContain(`FROM ${t.twin} ORDER BY ${t.order})) AS ${t.json}`)
    }
    // each twin selects the account column and groups one column wider than its original
    const cte = n => captured.match(new RegExp(`\\n${n} AS \\(\\n([\\s\\S]*?)\\n\\),\\n`))[1]
    for (const t of ACCOUNT_TWINS) expect(cte(t.twin)).toMatch(/\n {4}account,/)
    if (process.env.DUMP_LOGISTICS_QUERY) writeFileSync(process.env.DUMP_LOGISTICS_QUERY, captured)
  })
})
