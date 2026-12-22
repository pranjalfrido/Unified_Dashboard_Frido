import { describe, it, expect, beforeEach } from 'vitest'
import { cancelByBucketSQL, cancelDateExpr, getCancelledAtColumn, _resetCancelledAtMemo } from '../../../api/_cancelTiming.js'

const args = { sixStart: '2026-07-01', sixEnd: '2026-12-19', shWhere: `Channel = 'Shopify'` }
const bqWith = fields => ({ dataset: () => ({ table: () => ({ getMetadata: async () => [{ schema: { fields } }] }) }) })

describe('cancelByBucketSQL', () => {
  it('column absent: keeps the old behaviour (every cancellation in 0-1, no Cancelled_At reference)', () => {
    const q = cancelByBucketSQL({ ...args, col: { present: false } })
    expect(q).toContain(`'0-1' AS bucket`)
    expect(q).not.toMatch(/Cancelled_At|DATE_DIFF/)
  })
  it('column present: buckets 0-1, 2-4, 5-7, 8-10, 10+ and Unknown on null', () => {
    const q = cancelByBucketSQL({ ...args, col: { present: true, type: 'DATE' } })
    expect(q).toContain('Cancelled_At AS cancel_date')
    for (const b of ['0-1', '2-4', '5-7', '8-10', '10+', 'Unknown']) expect(q).toContain(`'${b}'`)
    expect(q).toContain('DATE_DIFF(cancel_date, OrderDate, DAY) <= 1')
    expect(q).toContain('DATE_DIFF(cancel_date, OrderDate, DAY) <= 10')
    expect(q).toContain('cancel_date IS NULL THEN \'Unknown\'')
  })
  it('cancel date expression follows the column type (TIMESTAMP is read as an IST date)', () => {
    expect(cancelDateExpr('DATE')).toBe('Cancelled_At')
    expect(cancelDateExpr('TIMESTAMP')).toBe(`DATE(Cancelled_At, 'Asia/Kolkata')`)
    expect(cancelDateExpr('DATETIME')).toBe('DATE(Cancelled_At)')
  })
})

describe('getCancelledAtColumn', () => {
  beforeEach(() => _resetCancelledAtMemo())
  it('detects the column case-insensitively and reports its type', async () => {
    expect(await getCancelledAtColumn(bqWith([{ name: 'OrderId', type: 'STRING' }, { name: 'cancelled_at', type: 'DATE' }]))).toEqual({ present: true, type: 'DATE' })
  })
  it('absent when the schema has no such column; memoised until the TTL passes', async () => {
    const t0 = 1_000_000
    expect((await getCancelledAtColumn(bqWith([{ name: 'OrderId', type: 'STRING' }]), t0)).present).toBe(false)
    expect((await getCancelledAtColumn(bqWith([{ name: 'Cancelled_At', type: 'DATE' }]), t0 + 60_000)).present).toBe(false) // memo
    expect((await getCancelledAtColumn(bqWith([{ name: 'Cancelled_At', type: 'DATE' }]), t0 + 11 * 60_000)).present).toBe(true) // re-checked
  })
  it('a failing metadata call means absent (old behaviour), never an error', async () => {
    const bad = { dataset: () => ({ table: () => ({ getMetadata: async () => { throw new Error('boom') } }) }) }
    expect((await getCancelledAtColumn(bad)).present).toBe(false)
  })
})
