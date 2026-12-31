import { describe, it, expect } from 'vitest'
import { freshness, STALE_HOURS } from './freshness.js'
const now = Date.parse('2026-12-30T12:00:00Z')
describe('freshness', () => {
  it('fresh file: label, not stale', () => {
    const f = freshness({ generatedAt: '2026-12-30T04:00:00Z' }, now)
    expect(f.stale).toBe(false); expect(f.label).toMatch(/^Data as of 30 Dec 09:30$/)
  })
  it('older than 36 hours is stale', () => {
    expect(freshness({ generatedAt: '2026-12-28T23:00:00Z' }, now).stale).toBe(true)
    expect(freshness({ generatedAt: new Date(now - (STALE_HOURS - 1) * 36e5).toISOString() }, now).stale).toBe(false)
    expect(freshness({ generatedAt: new Date(now - (STALE_HOURS + 1) * 36e5).toISOString() }, now).stale).toBe(true)
  })
  it('missing generatedAt: unknown, no banner', () => {
    const f = freshness({}, now); expect(f.unknown).toBe(true); expect(f.stale).toBe(false)
  })
  it('shows the day the stock figures refer to (latest day of the stock page)', () => {
    const f = freshness({ generatedAt: '2026-12-30T04:00:00Z', stockAsOf: '2026-12-29T23:59:59.000Z' }, now)
    expect(f.label).toBe('Data as of 30 Dec 09:30 \u00b7 stock 29 Dec'); expect(f.stockDay).toBe('29 Dec')
  })
})
