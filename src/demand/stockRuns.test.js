import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { rowsToBase, baseToRows, mergeRuns, nextCutoff, monthEnd, addDays, flagsOf } from '../../scripts/stockRunsPure.mjs'

// What the "recent days only" query would return for a full result: runs clipped to days after the cutoff; first_snap = first snapshot in that range.
const recentOf = (full, cutoff, snapAfter) => full.filter(r => r.run_end > cutoff).map(r => ({ ...r, run_start: r.run_start > cutoff ? r.run_start : addDays(cutoff, 1), first_snap: snapAfter[r.k] || r.first_snap }))
const full = [
  { k: 'A', run_start: '2024-05-03', run_end: '2024-06-10', first_snap: '2024-05-03' },
  { k: 'A', run_start: '2024-07-01', run_end: '2026-12-20', first_snap: '2024-05-03' },   // crosses the cutoff
  { k: 'B', run_start: '2026-12-02', run_end: '2026-12-29', first_snap: '2026-11-15' },   // all runs after the cutoff, first snapshot before it
  { k: 'C', run_start: '2025-01-01', run_end: '2026-11-30', first_snap: '2025-01-01' },   // ends on the cutoff
  { k: 'C', run_start: '2026-12-01', run_end: '2026-12-29', first_snap: '2025-01-01' },   // touches the previous run
]
const cutoff = '2026-11-30', D0 = '2024-05-01', N = 970

describe('stock-run base + recent days', () => {
  it('merged result has the same in-stock days and first snapshots as the full history', () => {
    const base = rowsToBase(full, cutoff)
    const merged = mergeRuns(base, recentOf(full, cutoff, { B: '2026-12-02', A: '2026-12-01', C: '2026-12-01' }))
    for (const k of ['A', 'B', 'C']) expect([...flagsOf(merged, k, D0, N)]).toEqual([...flagsOf(full, k, D0, N)])
    const snap = rows => Object.fromEntries(['A', 'B', 'C'].map(k => [k, rows.filter(r => r.k === k).map(r => r.first_snap).sort()[0]]))
    expect(snap(merged)).toEqual(snap(full))
  })
  it('base keeps no day after the cutoff, joins touching runs, keeps first_snap of SKUs without runs', () => {
    const base = rowsToBase(full, cutoff)
    expect(base.skus.A.r).toEqual([['2024-05-03', '2024-06-10'], ['2024-07-01', cutoff]])
    expect(base.skus.C.r).toEqual([['2025-01-01', cutoff]])
    expect(base.skus.B.r).toEqual([]); expect(base.skus.B.f).toBe('2026-11-15')
    expect(baseToRows(base).every(r => r.run_end <= cutoff)).toBe(true)
  })
  it('extending the base twice gives the same base as clipping the full history once', () => {
    const b1 = rowsToBase(full, '2026-10-31')
    const merged = mergeRuns(b1, recentOf(full, '2026-10-31', {}))
    expect(rowsToBase(merged, cutoff)).toEqual(rowsToBase(full, cutoff))
  })
  it('cutoff moves to the last complete month only when the base is older than 35 days', () => {
    expect(nextCutoff('2026-12-29', '2026-11-30')).toBe('2026-11-30')
    expect(nextCutoff('2027-01-05', '2026-11-30')).toBe('2026-12-31')
    expect(nextCutoff('2027-03-02', '2026-11-30')).toBe('2027-02-28')
    expect(nextCutoff('2027-01-02', '1970-01-01')).toBe('2026-12-31')
    expect(monthEnd('2028-02')).toBe('2028-02-29')
  })
  it('the committed base file ends on a month end and has SKUs', () => {
    const f = new URL('../../api/data/demand/stock-runs-base.json.gz', import.meta.url)
    if (!existsSync(f)) return
    const b = JSON.parse(gunzipSync(readFileSync(f)).toString('utf8'))
    expect(b.cutoff).toBe(monthEnd(b.cutoff.slice(0, 7)))
    expect(Object.keys(b.skus).length).toBeGreaterThan(1000)
  })
})
