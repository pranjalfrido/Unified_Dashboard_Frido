import { describe, it, expect, vi } from 'vitest'
import { runTileFetch, customerTileFetcher, fileTileFetcher, tileError } from './tileFetch.js'

const mk = () => { const s = { data: null, error: null }; return { s, h: { setData: d => { s.data = d }, setError: e => { s.error = e } } } }

describe('Overview tile fetch', () => {
  it('a failed fetch sets the error and no data', async () => {
    const { s, h } = mk()
    await runTileFetch(() => Promise.reject(new Error('boom')), h)
    expect(s.error.message).toBe('boom'); expect(s.data).toBe(null)
  })
  it('Try again re-runs only that fetch once and clears the error on success', async () => {
    const { s, h } = mk()
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ ok: 1 })
    await runTileFetch(fetcher, h)
    expect(s.error).toBeTruthy()
    await runTileFetch(fetcher, h)   // what the Try again button calls
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(s.error).toBe(null); expect(s.data).toEqual({ ok: 1 })
  })
  it('customer: non-200 from the live route is an error; a pre-built view needs no live call', async () => {
    const authFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 })
    const { s, h } = mk()
    await runTileFetch(customerTileFetcher({ loadView: () => Promise.resolve(null), authFetch, API: '', start: 'a', end: 'b' }), h)
    expect(s.error.message).toBe('customer 500'); expect(authFetch).toHaveBeenCalledTimes(1)
    const af2 = vi.fn()
    const r = mk()
    await runTileFetch(customerTileFetcher({ loadView: () => Promise.resolve({ v: 1 }), authFetch: af2, API: '', start: 'a', end: 'b' }), r.h)
    expect(r.s.data).toEqual({ v: 1 }); expect(af2).not.toHaveBeenCalled()
  })
  it('inventory file: a null answer from loadDataFile is an error, Try again calls it once more', async () => {
    const load = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ summary: {} })
    const { s, h } = mk()
    const f = fileTileFetcher(load, '/inv-data-7d.json', () => {})
    await runTileFetch(f, h); expect(s.error).toBeTruthy(); expect(load).toHaveBeenCalledTimes(1)
    await runTileFetch(f, h); expect(load).toHaveBeenCalledTimes(2); expect(s.error).toBe(null); expect(s.data).toEqual({ summary: {} })
  })
  it('error card only when there is no data yet', () => {
    expect(tileError(null, new Error('x'))).toBeTruthy()
    expect(tileError({ a: 1 }, new Error('x'))).toBe(null)
  })
})
