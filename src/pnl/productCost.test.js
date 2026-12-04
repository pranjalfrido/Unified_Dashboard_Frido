import { describe, it, expect } from 'vitest'
import { bandFor } from '../config/cogsBands.js'
import { correctedDate, buildResolver, rateSeries, computeDomestic, normName } from '../../api/_productCostCalc.js'

// docs/PRODUCT_COST_PROMPT.md Phase 1 rules, on small fixtures.

const line = (o) => ({ id: 1, inserted_at: '2026-10-14T03:43:28Z', voucher_type: 'Purchase', vendor_name: 'V1', voucher_no: 'X1', ...o })

describe('direct-expense bands', () => {
  it('edges go to the lower band', () => {
    expect(bandFor(500).pct).toBe(0.08)
    expect(bandFor(2000).pct).toBe(0.08)
    expect(bandFor(2000.01).pct).toBe(0.07)
    expect(bandFor(5000).pct).toBe(0.07)
    expect(bandFor(5000.5).pct).toBe(0.06)
    expect(bandFor(10000).pct).toBe(0.06)
    expect(bandFor(25000).pct).toBe(0.03)
    expect(bandFor(25001).pct).toBe(0.015)
    expect(bandFor(0)).toBeNull()
  })
})

describe('date correction (uploader saves one day early)', () => {
  it('moves every row +1 day while the uploader is unfixed', () => {
    expect(correctedDate('2026-03-31', '2026-10-14T03:43:28Z', null)).toBe('2026-04-01')
    expect(correctedDate('2026-04-30', '2026-10-14T03:43:28Z', null)).toBe('2026-05-01')
  })
  it('leaves rows uploaded after the fix alone', () => {
    expect(correctedDate('2026-12-05', '2026-12-10T00:00:00Z', '2026-12-08T00:00:00Z')).toBe('2026-12-05')
    expect(correctedDate('2026-11-30', '2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z')).toBe('2026-12-01')
  })
})

describe('Tally name → SKU', () => {
  const mapping = [
    { productid: 'Frido Pillow', masterskucode: 'FR-P1' },
    { productid: 'Frido Cozy', masterskucode: 'FR-CZ-R1' },
    { productid: 'Frido Cozy', masterskucode: 'FR-CZ-PKG' },
    { productid: 'Shoe Lavender UK3', masterskucode: 'FR-A-3' },
    { productid: 'Shoe  Lavender UK3 ', masterskucode: 'FR-B-3' },
    { productid: 'Gone', masterskucode: 'not found' },
  ]
  const r = buildResolver(mapping, new Set(['FR-CZ-PKG']))
  it('normalises case, spacing and punctuation', () => {
    expect(normName("Frido  PILLOW")).toBe(normName('frido pillow'))
    expect(r.resolve('FRIDO PILLOW', 'product').sku).toBe('FR-P1')
  })
  it('picks the non-PKG SKU for products and the PKG SKU for packaging', () => {
    expect(r.resolve('Frido Cozy', 'product').sku).toBe('FR-CZ-R1')
    expect(r.resolve('Frido Cozy', 'packaging').sku).toBe('FR-CZ-PKG')
  })
  it('uses the exact name before the normalised one', () => {
    expect(r.resolve('Shoe Lavender UK3', 'product').sku).toBe('FR-A-3')
  })
  it('drops "not found" rows', () => {
    expect(r.resolve('Gone', 'product').sku).toBeNull()
  })
})

describe('weighted rate with carry-forward', () => {
  it('Σvalue ÷ Σqty per month, carries the last rate, never backfills', () => {
    const m = new Map([
      ['2026-05', { qty: 10, value: 1000, vendors: new Map() }],
      ['2026-07', { qty: 30, value: 2400, vendors: new Map() }],
    ])
    const s = rateSeries(m, '2026-08')
    expect(s.has('2026-04')).toBe(false)
    expect(s.get('2026-05')).toMatchObject({ rate: 100, basis: 'ledger' })
    expect(s.get('2026-06')).toMatchObject({ rate: 100, basis: 'carried', from: '2026-05' })
    expect(s.get('2026-07')).toMatchObject({ rate: 80, basis: 'ledger' })
    expect(s.get('2026-08')).toMatchObject({ rate: 80, basis: 'carried', from: '2026-07' })
  })
})

describe('domestic COGS end to end', () => {
  const mapping = [
    { productid: 'Neck Pillow', masterskucode: 'FR-NP1' },
    { productid: 'Chair', masterskucode: 'FR-CH1' },
    { productid: 'Mailer Box', masterskucode: 'FR-MAIL-PKG' },
  ]
  const base = {
    domesticRaw: [
      // stored one day early: 2026-04-30 is really 1 May
      line({ date: '2026-04-30', product_name: 'Neck Pillow', quantity: 100, line_item_gross_total_exc_gst: 4000 }),
      line({ date: '2026-05-09', product_name: 'Neck Pillow', quantity: 100, line_item_gross_total_exc_gst: 6000, vendor_name: 'V2' }),
      line({ date: '2026-05-09', product_name: 'Neck Pillow', voucher_type: 'Debit Note', quantity: 50, line_item_gross_total_exc_gst: -2500 }),
      line({ date: '2026-05-09', product_name: 'Neck Pillow', quantity: 0, line_item_gross_total_exc_gst: 999 }),
      line({ date: '2026-04-30', product_name: 'Chair', quantity: 2, line_item_gross_total_exc_gst: 9900 }),
      line({ date: '2026-04-30', product_name: 'Seat Cover', quantity: 5, line_item_gross_total_exc_gst: 500 }),
    ],
    packagingRaw: [line({ date: '2026-04-30', product_name: 'Mailer Box', quantity: 1000, line_item_gross_total_exc_gst: 4000 })],
    mapping,
    pkgMaster: [{ packaging_sku: 'FR-MAIL-PKG', packaging_name: 'Mailer', cost_per_unit: '9' }, { packaging_sku: 'FR-POLY-PKG', packaging_name: 'Polybag', cost_per_unit: '2.5' }, { packaging_sku: 'FR-TAG-PKG', cost_per_unit: '' }],
    bom: [
      { product_code: 'FR-NP1', packaging_sku: 'FR-MAIL-PKG', qty_per_unit: 1, cost_override: 999 },
      { product_code: 'FR-NP1', packaging_sku: 'FR-POLY-PKG', qty_per_unit: 2 },
    ],
    itemMaster: new Map([['FR-NP1', { sku: 'FR-NP1', name: 'Neck Pillow', category: 'Pillows', sub_category: 'Neck' }], ['FR-CH1', { sku: 'FR-CH1', name: 'Chair', category: 'Chairs', sub_category: 'Chair' }]]),
    sales60: new Map([['FR-NP1', { qty: 10, revenue: 2000 }], ['FR-XX9', { qty: 5, revenue: 5000 }]]),
    current: [{ sku: 'FR-NP1', month: '2026-05-01', cogs: 60, cogs_source: 'actual' }],
    startMonth: '2026-05', endMonth: '2026-06',
  }
  const out = computeDomestic(base)
  const row = (k, m) => out.rows.find(r => r.k === k && r.m === m)

  it('uses Purchase lines with qty > 0 only, on the corrected date', () => {
    // May = (4000 + 6000) / 200 → 50; the debit note and the qty-0 line are ignored
    expect(row('FR-NP1', '2026-05')).toMatchObject({ rate: 50, rb: 'ledger', qty: 200 })
  })
  it('packaging: ledger rate first, master fallback, BOM override ignored', () => {
    // mailer from the packaging ledger: 4000 / 1000 = 4 (not the override 999, not master 9); polybag never bought → master 2.5 × 2
    expect(row('FR-NP1', '2026-05').pack).toBeCloseTo(4 + 5, 6)
    expect(row('FR-NP1', '2026-05').pb).toBe('master')
  })
  it('band on product + packaging, COGS = base × (1 + %)', () => {
    const r = row('FR-NP1', '2026-05')
    expect(r.band).toBe(0.08)
    expect(r.cogs).toBeCloseTo((50 + 9) * 1.08, 4)
    // chair: 4950 + no BOM → 7% band, carried into June
    expect(row('FR-CH1', '2026-05')).toMatchObject({ rb: 'ledger', pb: 'noBom', pack: 0, band: 0.07 })
    expect(row('FR-CH1', '2026-06')).toMatchObject({ rb: 'carried', rf: '2026-05' })
    expect(row('FR-CH1', '2026-06').cogs).toBeCloseTo(4950 * 1.07, 4)
  })
  it('compares with the current P&L COGS and the previous month', () => {
    expect(row('FR-NP1', '2026-05').cur).toBe(60)
    expect(row('FR-NP1', '2026-06').prev).toBeCloseTo(row('FR-NP1', '2026-05').cogs, 4)
  })
  it('marks the latest data month partial and the months after it as no data', () => {
    // last stored date 2026-05-09 → corrected 10 May: May is partial, June has no data, April is the latest complete month
    expect(out.coverage['2026-05']).toMatchObject({ partial: true, noData: false, lastDate: '2026-05-10' })
    expect(out.coverage['2026-06']).toMatchObject({ partial: true, noData: true })
    expect(out.latestCompleteMonth).toBe('2026-04')
  })
  it('counts sold SKUs with a packaging BOM', () => {
    expect(out.bomSold).toMatchObject({ sold: 2, withBom: 1, revenue: 7000, revenueWithBom: 2000 })
  })
  it('lists gaps', () => {
    expect(out.gaps.unmappedDomestic.map(u => u.name)).toEqual(['Seat Cover'])
    expect(out.gaps.soldNoCost.map(g => g.key)).toEqual(['FR-XX9'])
    expect(out.gaps.pkgNoCost.map(g => g.pkgSku)).toContain('FR-TAG-PKG')
  })
})

describe('stockist buy-backs and rate outliers', () => {
  const mapping = [{ productid: 'Neck Pillow', masterskucode: 'FR-NP1' }]
  const raw = [
    line({ date: '2026-10-04', product_name: 'Neck Pillow', quantity: 100, line_item_gross_total_exc_gst: 27500, vendor_name: 'Factory A', voucher_no: '2545' }),
    line({ date: '2026-10-11', product_name: 'Neck Pillow', quantity: 100, line_item_gross_total_exc_gst: 27500, vendor_name: 'Factory A', voucher_no: '2572' }),
    line({ date: '2026-10-20', product_name: 'Neck Pillow', quantity: 10, line_item_gross_total_exc_gst: 9000, vendor_name: 'Factory B', voucher_no: '77' }),
    // buy-backs: one by vendor name, one by FRP numbering only
    line({ date: '2026-11-09', product_name: 'Neck Pillow', quantity: 3, line_item_gross_total_exc_gst: 2400.93, vendor_name: 'M/s Shriram Agencies_Stockist', voucher_no: 'FRP2526/015969' }),
    line({ date: '2026-11-09', product_name: 'Neck Pillow', quantity: 2, line_item_gross_total_exc_gst: 1600, vendor_name: 'Some Distributor', voucher_no: 'FRP2526/999' }),
  ]
  const args = { domesticRaw: raw, packagingRaw: [], mapping, pkgMaster: [], bom: [], itemMaster: new Map(), sales60: new Map(), current: [], startMonth: '2026-10', endMonth: '2026-11' }
  // 'Some Distributor' is on the vendor exclusion list here (src/config/productCostVendors.js in production).
  const out = computeDomestic({ ...args, excludedVendors: ['Some Distributor'] })
  const row = m => out.rows.find(r => r.k === 'FR-NP1' && r.m === m)
  it('leaves buy-backs out of the rate, so November carries the factory rate', () => {
    expect(row('2026-10').rate).toBeCloseTo((27500 * 2 + 9000) / 210, 3)
    expect(row('2026-11')).toMatchObject({ rb: 'carried', rf: '2026-10' })
  })
  it('lists the excluded vouchers with the reason, the ₹ per vendor, and counts their spend separately', () => {
    const ex = out.gaps.stockistExcluded.map(e => [e.voucher, e.reason])
    expect(ex).toHaveLength(2)
    expect(ex).toEqual(expect.arrayContaining([['FRP2526/015969', 'vendor is a stockist'], ['FRP2526/999', 'vendor on the exclusion list']]))
    expect(out.gaps.excludedByVendor.map(v => [v.vendor, v.value])).toEqual([['M/s Shriram Agencies_Stockist', 2400.93], ['Some Distributor', 1600]])
    expect(out.spendByMonth.find(s => s.m === '2026-11')).toMatchObject({ domestic: 0, excludedDomestic: 4000.93 })
  })
  it('an FRP… voucher from a vendor that is not a stockist (and not listed) is kept', () => {
    const kept = computeDomestic(args)
    expect(kept.gaps.stockistExcluded.map(e => e.voucher)).toEqual(['FRP2526/015969'])
    expect(kept.rows.find(r => r.k === 'FR-NP1' && r.m === '2026-11')).toMatchObject({ rb: 'ledger', rate: 800 })
  })
  it('flags a line priced over 2x the SKU\'s other lines', () => {
    // Factory B at 900/unit vs 275 on the other two lines
    expect(out.gaps.rateOutliers.map(o => o.voucher)).toEqual(['77'])
    expect(out.gaps.rateOutliers[0].ratio).toBeCloseTo(900 / 275, 4)
  })
})
