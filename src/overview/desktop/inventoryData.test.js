import { describe, it, expect } from 'vitest'
import { top20Doi, inventoryTiles } from './inventoryData.js'

describe('inventoryTiles', () => {
  const skus = [{ sku: 'A', doi: 10, totalInvt: 100 }, { sku: 'b', doi: 40, totalInvt: 300 }, { sku: 'C', doi: null, totalInvt: 5 }]
  const skuRows = [{ sku: 'A', rev: 500 }, { sku: 'A', rev: 100 }, { sku: 'B', rev: 400 }, { sku: 'C', rev: 50 }, { sku: 'Z', rev: 10 }]
  it('top-20 DOI is weighted by units, matched SKUs only', () => { const r = top20Doi({ skus, skuRows }); expect(r.doi).toBe(Math.round((10 * 100 + 40 * 300) / 400)); expect(r.matched).toBe(2) })
  it('tiles mirror the summary, with the page limits for the risk status', () => {
    const t = inventoryTiles({ inv: { summary: { criticalLowCount: 312, deadStockUnits: 9, deadStockCount: 2, totalInvt: 100, skuCount: 5, doi: 69 }, skus }, skuRows })
    expect(t.risk).toEqual({ value: 312, status: 'bad' }); expect(t.doi).toEqual({ value: 69, band: 'Excess' }); expect(t.total.skus).toBe(5)
  })
  it('no snapshot -> null; no top-20 match -> null', () => { expect(inventoryTiles({ inv: null })).toBe(null); expect(top20Doi({ skus: [], skuRows })).toBe(null) })
})
