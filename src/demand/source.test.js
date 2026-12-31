import { describe, it, expect } from 'vitest'
import { filterSummary, parseSource, readSourceFromUrl, skuSource, SOURCES } from './source.js'

const S = {
  skus: [{ sku: 'A', product: 'p1', source: 'Import' }, { sku: 'B', product: 'p1', source: 'Import' }, { sku: 'C', product: 'p2', source: 'Domestic' }, { sku: 'D', product: 'p3', source: null }, { sku: 'E', product: 'p4', source: 'In-house' }],
  products: [{ key: 'p1' }, { key: 'p2' }, { key: 'p3' }, { key: 'p4' }],
  growth: { all: 'full' }, salesYoY: { all: 'full' },
  bySource: { Import: { growth: { all: 'imp' }, salesYoY: { all: 'imp' } } },
}
describe('global Source filter', () => {
  it('lists the four options', () => expect(SOURCES).toEqual(['All', 'Import', 'Domestic', 'In-house']))
  it('All returns the summary untouched', () => expect(filterSummary(S, 'All')).toBe(S))
  it('filters SKUs and products and overlays the per-source trend blocks', () => {
    const o = filterSummary(S, 'Import')
    expect(o.skus.map(s => s.sku)).toEqual(['A', 'B']); expect(o.products.map(p => p.key)).toEqual(['p1'])
    expect(o.growth.all).toBe('imp'); expect(o.salesYoY.all).toBe('imp'); expect(o.source).toBe('Import')
  })
  it('a SKU without a source counts as Domestic (as the planner does)', () => {
    expect(skuSource({})).toBe('Domestic')
    expect(filterSummary(S, 'Domestic').skus.map(s => s.sku)).toEqual(['C', 'D'])
  })
  it('flags missing per-source trend blocks instead of showing all-source trends', () => {
    const o = filterSummary(S, 'In-house'); expect(o.sourceTrendsMissing).toBe(true)
  })
  it('the four sources partition the SKUs', () => {
    const n = ['Import', 'Domestic', 'In-house'].reduce((a, k) => a + filterSummary(S, k).skus.length, 0)
    expect(n).toBe(S.skus.length)
  })
  it('reads the URL (case-insensitive, unknown = All)', () => {
    expect(readSourceFromUrl('?src=import')).toBe('Import'); expect(readSourceFromUrl('?src=in-house')).toBe('In-house')
    expect(readSourceFromUrl('?src=zzz')).toBe('All'); expect(parseSource(null)).toBe('All'); expect(readSourceFromUrl('')).toBe('All')
  })
})

import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
describe('real payload: per-source blocks', () => {
  const f = 'api/data/demand/summary.json.gz'
  it.skipIf(!existsSync(f))('every source has trend blocks; SKU counts add up; source units never exceed all-source units', () => {
    const s = JSON.parse(gunzipSync(readFileSync(f)))
    let n = 0, u = 0
    for (const src of ['Import', 'Domestic', 'In-house']) {
      const o = filterSummary(s, src)
      expect(o.sourceTrendsMissing).toBeUndefined(); expect(o.salesYoY.all.unitsThis).toBeGreaterThan(0)
      n += o.skus.length; u += o.salesYoY.all.unitsThis
    }
    expect(n).toBe(s.skus.length); expect(u).toBeLessThanOrEqual(s.salesYoY.all.unitsThis)
  })
})
