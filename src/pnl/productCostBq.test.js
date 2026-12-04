import { describe, it, expect, vi } from 'vitest'

// BigQuery cost controls in api/product-cost.js: a literal start date (so BigQuery can cache the 60-day query), one
// in-flight load shared by concurrent requests, and a 6-hour cache for the BigQuery results.
vi.mock('../../api/_bq.js', () => ({ getBQ: () => { throw new Error('tests must not reach BigQuery') } }))
const pc = await import('../../api/product-cost.js')

describe('product-cost BigQuery cost controls', () => {
  it('sales window start = UTC CURRENT_DATE() − 60 days', () => {
    expect(pc.salesWindowStart(new Date('2026-12-03T06:00:00Z'))).toBe('2026-10-04')
    // 00:10 IST on 3 Dec is still 2 Dec in UTC, as BigQuery's CURRENT_DATE() would see it.
    expect(pc.salesWindowStart(new Date('2026-12-02T18:40:00Z'))).toBe('2026-10-03')
    expect(pc.salesWindowStart(new Date('2026-03-01T00:00:00Z'))).toBe('2025-12-31')
  })
  it('the sales query uses a date literal (cacheable), same statuses and columns', () => {
    const q = pc.BQ_SQL.sales('2026-10-04', '2026-11-03')
    expect(q).toContain("OrderDate >= DATE '2026-10-04'")
    expect(q).not.toMatch(/CURRENT_DATE|CURRENT_TIMESTAMP/)
    expect(q).toContain("Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')")
    expect(() => pc.BQ_SQL.sales("2026-10-04' OR 1=1 --", '2026-11-03')).toThrow()
    expect(() => pc.BQ_SQL.sales('2026-10-04', "x' OR 1=1 --")).toThrow()
    // 30-day ASP figures come from the same scan (conditional sums), not a second query
    expect(q).toContain("SUM(IF(OrderDate >= DATE '2026-11-03', CAST(ItemQty AS FLOAT64), 0)) AS qty30")
    expect(q).toContain("SUM(IF(OrderDate >= DATE '2026-11-03', SellingPrice_Exc_GST, 0)) AS revenue30")
    expect(q.match(/FROM/g)).toHaveLength(1)
    expect(pc.salesWindowStart(new Date('2026-12-03T06:00:00Z'), 30)).toBe('2026-11-03')
    expect(pc.BQ_SQL.sales('2026-10-04', '2026-11-03')).toBe(pc.BQ_SQL.sales('2026-10-04', '2026-11-03')) // identical text all day
  })
  it('concurrent requests share one in-flight load; the result is kept 6 hours; a failure is retried', async () => {
    expect(pc.BQ_TTL_MS).toBe(6 * 60 * 60 * 1000)
    const orig = pc.bqSource.load
    let n = 0, fail = true
    pc.bqSource.load = async () => { n++; await new Promise(r => setTimeout(r, 10)); if (fail) throw new Error('quota'); return { mapping: [], items: [], sales: [] } }
    const now = Date.now(); const spy = vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      await expect(Promise.all([pc.bqShared(), pc.bqShared(), pc.bqShared()])).rejects.toThrow('quota')
      expect(n).toBe(1)
      fail = false
      const [a, b] = await Promise.all([pc.bqShared(), pc.bqShared()])
      expect(n).toBe(2); expect(a).toBe(b)
      spy.mockReturnValue(now + 5.9 * 3600e3); await pc.bqShared(); expect(n).toBe(2)
      spy.mockReturnValue(now + 6.1 * 3600e3); await pc.bqShared(); expect(n).toBe(3)
    } finally { spy.mockRestore(); pc.bqSource.load = orig }
  })
})
