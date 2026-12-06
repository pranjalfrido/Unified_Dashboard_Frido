import { describe, it, expect } from 'vitest'
import { latestPackagingRates, packagingContext, prepareLines, buildResolver, skuKey } from '../../api/_productCostCalc.js'
import { detailRows, DETAIL_SQL } from '../../api/packaging-products.js'

// Packaging BOM page ↔ Product Cost alignment (2026-12-06).
const line = (date, name, qty, value, extra = {}) => ({ id: Math.random(), inserted_at: '2026-12-05T00:00:00Z', date, product_name: name, vendor_name: 'V', voucher_type: 'Purchase', voucher_no: 'X', quantity: qty, line_item_gross_total_exc_gst: value, ...extra })
const mapping = [
  { productid: 'Heel Cup Box', masterskucode: 'FR-HC-PKG' },
  { productid: 'Avery Label 100x150', masterskucode: 'FR-PRI-DT-100-150-500-LABLE-PKG' },
  { productid: 'Mailer 16x22', masterskucode: 'FR-16-22-MILLER-PKG' },
  { productid: 'Mailer 16x22 new', masterskucode: 'FR-16-22-MILLER-PKG' },
]
const pkgMaster = [
  { packaging_sku: 'FR-HC-PKG', cost_per_unit: '99' },
  { packaging_sku: 'FR-PRI-DT-100-150-500-LABLE-PKG', cost_per_unit: '0.96' },
  { packaging_sku: 'FR-16-22-MILLER-PKG', cost_per_unit: null },
  { packaging_sku: 'FR-THANK-YOU-CARD', cost_per_unit: '2.5' },
]
const raw = [
  line('2026-09-10', 'Heel Cup Box', 100, 300),
  line('2026-11-02', 'Avery Label 100x150', 10, 4800),
  line('2026-10-05', 'Mailer 16x22', 100, 500),
  line('2026-10-20', 'Mailer 16x22 new', 100, 700),          // same SKU, same month → weighted 6.00
  line('2026-11-03', 'Mailer 16x22', 50, 400, { voucher_type: 'Debit Note' }), // not a purchase → ignored
]

describe('latestPackagingRates', () => {
  const out = latestPackagingRates({ packagingRaw: raw, mapping, pkgMaster, fixAt: '2026-01-01T00:00:00Z' })
  it('takes the latest month of the ledger as asOf', () => expect(out.asOf).toBe('2026-11'))
  it('carries the last purchase forward', () => expect(out.rates['FR-HC-PKG']).toEqual({ rate: 3, from: '2026-09' }))
  it('weights every Tally name of one SKU in its latest month, purchases only', () => expect(out.rates['FR-16-22-MILLER-PKG']).toEqual({ rate: 6, from: '2026-10' }))
  it('gives the per-pack Tally rate (pack size is the BOM qty)', () => expect(out.rates['FR-PRI-DT-100-150-500-LABLE-PKG'].rate).toBe(480))
  it('leaves SKUs never bought out (the page then uses the master)', () => expect(out.rates['FR-THANK-YOU-CARD']).toBeUndefined())

  it('page cost (Tally > master > missing) equals Product Cost packaging for the same BOM', () => {
    const bom = [
      { product_code: 'FR-HP-1', packaging_sku: 'FR-HC-PKG', qty_per_unit: 1 },
      { product_code: 'FR-HP-1', packaging_sku: 'FR-PRI-DT-100-150-500-LABLE-PKG', qty_per_unit: 0.002 },
      { product_code: 'FR-HP-1', packaging_sku: 'fr-16-22-miller-pkg', qty_per_unit: 1 },  // case differs from master
      { product_code: 'FR-HP-1', packaging_sku: 'FR-THANK-YOU-CARD', qty_per_unit: 1 },
    ]
    // The page's rule (src/PackagingBomPage.jsx costOf), written out.
    const masterBy = new Map(pkgMaster.map(p => [skuKey(p.packaging_sku), p]))
    const costNum = v => { if (v == null || v === '') return null; const n = Number(String(v).replace(/[^0-9.-]/g, '')); return Number.isFinite(n) && n > 0 ? n : null }
    const pageCost = b => out.rates[skuKey(b.packaging_sku)]?.rate ?? costNum(masterBy.get(skuKey(b.packaging_sku))?.cost_per_unit)
    const pageTotal = bom.reduce((s, b) => s + (pageCost(b) ?? 0) * b.qty_per_unit, 0)

    const resolver = buildResolver(mapping, new Set(masterBy.keys()))
    const { lines } = prepareLines(raw, resolver, 'packaging', '2026-01-01T00:00:00Z')
    const ctx = packagingContext({ pkgLines: lines, pkgMasterByKey: masterBy, bom, lastMonth: '2026-12' })
    const pc = ctx.packagingFor('FR-HP-1', '2026-12')
    expect(pageTotal).toBeCloseTo(3 + 0.96 + 6 + 2.5, 6)
    expect(pc.cost).toBeCloseTo(pageTotal, 6)
  })
})

describe('packaging-products ?detail=1', () => {
  it('groups by product code (one row per code) in SQL', () => {
    expect(DETAIL_SQL).toMatch(/GROUP BY product_code/)
    expect(DETAIL_SQL).toMatch(/ARRAY_AGG\(DISTINCT sub_category/)
  })
  it('keeps the first sub-category and lists the others for the sheet to be fixed', () => {
    const out = detailRows([
      { product_code: 'A1', name: 'a', category: 'Foot', sub_categories: ['Heel Pad'] },
      { product_code: 'B1', name: 'b', category: 'Foot', sub_categories: ['Ball of Foot', 'Heel Pad'] },
    ])
    expect(out).toEqual([
      { product_code: 'A1', name: 'a', category: 'Foot', sub_category: 'Heel Pad', other_sub_categories: [] },
      { product_code: 'B1', name: 'b', category: 'Foot', sub_category: 'Ball of Foot', other_sub_categories: ['Heel Pad'] },
    ])
  })
})
