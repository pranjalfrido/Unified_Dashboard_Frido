import { describe, it, expect } from 'vitest'
import { createRangeCache, rangeKey, isLiveRange } from '../../api/_liveRangeCache.js'

const ok = body => async () => ({ status: 200, body })
const mk = (extra = {}) => { const t = { now: 1000 }; const c = createRangeCache({ now: () => t.now, ...extra }); return { c, t } }

describe('live range cache', () => {
  it('miss then hit, run once', async () => {
    const { c } = mk(); let n = 0
    const run = async () => { n++; return { status: 200, body: { a: n } } }
    expect((await c.get('k', run)).source).toBe('miss')
    const h = await c.get('k', run)
    expect(h.source).toBe('hit'); expect(h.body).toEqual({ a: 1 }); expect(n).toBe(1)
  })
  it('expires after 10 minutes', async () => {
    const { c, t } = mk(); let n = 0
    const run = async () => { n++; return { status: 200, body: { n } } }
    await c.get('k', run)
    t.now += 10 * 60 * 1000 - 1; expect((await c.get('k', run)).source).toBe('hit')
    t.now += 2; expect((await c.get('k', run)).source).toBe('miss'); expect(n).toBe(2)
  })
  it('different permission scope or phase or filter never shares an entry', async () => {
    const body = { start: '2026-12-01', end: '2026-12-21', channel: 'Blinkit', phase: 'fast' }
    const k = (b, s) => rangeKey('bq', b, s)
    expect(k(body, 'ads')).not.toBe(k(body, 'noads'))
    expect(k(body, 'ads')).not.toBe(k({ ...body, phase: 'pnl_detail' }, 'ads'))
    expect(k(body, 'ads')).not.toBe(k({ ...body, channel: 'Amazon' }, 'ads'))
    expect(k(body, 'ads')).not.toBe(k({ ...body, someNewFilter: 'x' }, 'ads'))
    expect(k(body, 'ads')).toBe(k({ phase: 'fast', channel: 'Blinkit', end: '2026-12-21', start: '2026-12-01', nocache: true }, 'ads'))
    const { c } = mk()
    await c.get(k(body, 'ads'), ok({ adSpend: 5 }))
    const r = await c.get(k(body, 'noads'), ok({ adsWithheld: true }))
    expect(r.source).toBe('miss'); expect(r.body.adsWithheld).toBe(true)
  })
  it('errors are not cached', async () => {
    const { c } = mk(); let n = 0
    await c.get('k', async () => { n++; return { status: 500, body: { error: 'x' } } })
    await c.get('k', async () => { n++; return { status: 200, body: { error: 'soft' } } })
    await expect(c.get('k', async () => { n++; throw new Error('boom') })).rejects.toThrow('boom')
    expect(c.size()).toBe(0)
    expect((await c.get('k', async () => { n++; return { status: 200, body: { fine: 1 } } })).source).toBe('miss')
    expect(c.size()).toBe(1)
  })
  it('identical in-flight requests share one run', async () => {
    const { c } = mk(); let n = 0; let release
    const gate = new Promise(r => { release = r })
    const run = async () => { n++; await gate; return { status: 200, body: { v: 1 } } }
    const ps = [c.get('k', run), c.get('k', run), c.get('k', run)]
    release()
    const rs = await Promise.all(ps)
    expect(n).toBe(1); expect(rs.map(r => r.source).sort()).toEqual(['miss', 'shared', 'shared'])
  })
  it('caps entries (oldest evicted) and skips answers over the size cap', async () => {
    const { c } = mk({ maxEntries: 3 })
    for (const k of ['a', 'b', 'c', 'd']) await c.get(k, ok({ k }))
    expect(c.size()).toBe(3)
    expect((await c.get('a', ok({ k: 'a2' }))).source).toBe('miss')
    const small = mk({ maxEntryBytes: 50 }).c
    await small.get('big', ok({ x: 'y'.repeat(200) }))
    expect(small.size()).toBe(0)
    const tot = mk({ maxTotalBytes: 60 }).c
    for (const k of ['a', 'b', 'c']) await tot.get(k, ok({ x: 'y'.repeat(30) }))
    expect(tot.bytes()).toBeLessThanOrEqual(60)
  })
  it('bypass always runs and does not store', async () => {
    const { c } = mk(); let n = 0
    const run = async () => { n++; return { status: 200, body: { n } } }
    await c.get('k', run, { bypass: true }); await c.get('k', run, { bypass: true })
    expect(n).toBe(2); expect(c.size()).toBe(0)
  })
  it('isLiveRange: end today (IST) or later', () => {
    const now = Date.parse('2026-12-12T04:30:00Z') // 10:00 IST
    expect(isLiveRange('2026-12-12', now)).toBe(true)
    expect(isLiveRange('2026-12-31', now)).toBe(true)
    expect(isLiveRange('2026-12-11', now)).toBe(false)
    expect(isLiveRange('', now)).toBe(false)
  })
})
