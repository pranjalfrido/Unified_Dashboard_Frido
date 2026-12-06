import { describe, it, expect } from 'vitest'
import { computeDomestic, bookingChecks, skuKey } from '../../api/_productCostCalc.js'
import { GAP_COLS } from './pcDefs.jsx'

// Data health booking checks (2026-12-06): wrong ledger / unit / item and packaging costs that can't be right.
let id = 0
const L = (date, name, qty, value, extra = {}) => ({ id: ++id, inserted_at: '2026-12-05T00:00:00Z', date, product_name: name, vendor_name: 'V', voucher_type: 'Purchase', voucher_no: `X${id}`, quantity: qty, line_item_gross_total_exc_gst: value, unit_of_measure: 'Nos', ...extra })
const mapping = [
  ['Cozy Classic Pillow', 'FR-UCZP-CL-R1'], ['Cozy Box', 'FR-UCZP-PKG'], ['Neck Pillow', 'FR-TNP-1'], ['Hard Case', 'FR-TNP-HCP-PKG'],
  ['Posture Corrector Carton', 'FR-OPC-PKG'], ['Posture Corrector', 'FR-OPC-1'], ['Polybag 370x750', 'FR-370-750-POLYBAG-PKG'],
  ['Shower Chair U Shape Packaging', 'FR-USSC-PKG'], ['U Shape Shower Chair Curve Packaging', 'FR-USSC-PKG'], ['Mailer 9x13', 'FR-9-13-MAILER-PKG'],
].map(([productid, masterskucode]) => ({ productid, masterskucode }))
const pkgMaster = [
  { packaging_sku: 'FR-UCZP-PKG', cost_per_unit: '20' }, { packaging_sku: 'FR-UCZP-CL-PKG', cost_per_unit: '152' },
  { packaging_sku: 'FR-TNP-HCP-PKG', cost_per_unit: '119' }, { packaging_sku: 'FR-OPC-PKG', cost_per_unit: '23' },
  { packaging_sku: 'FR-370-750-POLYBAG-PKG', cost_per_unit: '12' }, { packaging_sku: 'FR-USSC-PKG', cost_per_unit: '156' },
  { packaging_sku: 'FR-9-13-MAILER-PKG', cost_per_unit: '2.45' },
]
const packagingRaw = [
  L('2026-10-05', 'Cozy Classic Pillow', 500, 76000, { vendor_name: 'Silver Panacea' }),   // product in the packaging ledger
  L('2026-10-06', 'Polybag 370x750', 1000, 11980, { unit_of_measure: 'Kg' }),             // bulk unit
  L('2026-07-01', 'Shower Chair U Shape Packaging', 100, 15555),
  L('2026-09-01', 'U Shape Shower Chair Curve Packaging', 100, 8098),                      // two items, one SKU
  L('2026-08-01', 'Mailer 9x13', 100, 245), L('2026-09-01', 'Mailer 9x13', 100, 245), L('2026-10-01', 'Mailer 9x13', 100, 250),
  L('2026-11-01', 'Mailer 9x13', 10, 900),                                                 // 36× the usual mailer rate
  L('2026-10-01', 'Hard Case', 100, 11900),
]
const domesticRaw = [
  L('2026-10-02', 'Cozy Classic Pillow', 100, 15200), L('2026-10-03', 'Neck Pillow', 100, 25500),
  L('2026-10-04', 'Posture Corrector', 100, 10764), L('2026-10-04', 'Posture Corrector Carton', 1000, 23520),  // packaging in product ledger
]
const bom = [
  { product_code: 'FR-UCZP-CL-R1', packaging_sku: 'FR-UCZP-CL-PKG', qty_per_unit: 1 },   // no purchase, master ₹152 = pillow price
  { product_code: 'FR-TNP-1', packaging_sku: 'FR-TNP-HCP-PKG', qty_per_unit: 1 },        // ₹119 pouch on a ₹255 pillow
  { product_code: 'FR-OPC-1', packaging_sku: 'FR-9-13-MAILER-PKG', qty_per_unit: 1 },
]
const itemMaster = new Map([['FR-UCZP-CL-R1', { sku: 'FR-UCZP-CL-R1', sub_category: 'Ultimate Cozy Classic Pillow', category: 'Sleep' }], ['FR-TNP-1', { sku: 'FR-TNP-1', sub_category: 'Travel Neck Pillow', category: 'Travel' }], ['FR-OPC-1', { sku: 'FR-OPC-1', sub_category: 'Posture Corrector', category: 'Ortho' }]])
const sales60 = new Map([['FR-UCZP-CL-R1', { qty: 6000, revenue: 3e6 }], ['FR-TNP-1', { qty: 29000, revenue: 2e7 }], ['FR-OPC-1', { qty: 100, revenue: 1e5 }]])
const calc = computeDomestic({ domesticRaw, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current: [], startMonth: '2026-10', endMonth: '2026-11', fixAt: '2026-01-01T00:00:00Z' })
const g = calc.gaps

describe('booking checks', () => {
  it('finds a finished product booked in the packaging ledger', () => {
    expect(g.productAsPackaging.map(x => [x.name, x.mapsTo, x.value])).toEqual([['Cozy Classic Pillow', 'FR-UCZP-CL-R1', 76000]])
    expect(g.productAsPackaging[0].vendors).toBe('Silver Panacea')
  })
  it('finds packaging booked in the product ledger', () => {
    expect(g.packagingAsProduct.map(x => x.name)).toEqual(['Posture Corrector Carton'])
    expect(g.packagingAsProduct[0].reason).toMatch(/packaging SKU FR-OPC-PKG/)
  })
  it('flags packaging bought per Kg and lines far off the usual rate', () => {
    const kg = g.pkgOddRate.find(x => x.unit === 'Kg')
    expect(kg).toMatchObject({ pkgSku: 'FR-370-750-POLYBAG-PKG', rate: 11.98 })
    expect(g.pkgOddRate.some(x => x.pkgSku === 'FR-9-13-MAILER-PKG' && x.ratio > 2)).toBe(true)
  })
  it('flags one packaging SKU fed by two different items', () => {
    expect(g.pkgMixedItems.map(x => x.pkgSku)).toEqual(['FR-USSC-PKG'])
    expect(g.pkgMixedItems[0].ratio).toBeCloseTo(155.55 / 80.98, 2)
  })
  it('flags a master-only box cost that equals the product price', () => {
    const cl = g.pkgMasterOnly.find(x => x.pkgSku === 'FR-UCZP-CL-PKG')
    expect(cl).toMatchObject({ cost: 152, samePriceAs: 'FR-UCZP-CL-R1', units60: 6000 })
    expect(g.pkgMasterOnly[0].pkgSku).toBe('FR-UCZP-CL-PKG') // same-price rows first
  })
  it('flags products whose packaging is over 30% of goods', () => {
    const keys = g.pkgHighShare.map(x => x.sku).sort()
    // FR-OPC-1 too: the odd ₹90 mailer line (Nov) becomes the mailer's latest rate — the two checks point at one booking.
    expect(keys).toEqual(['FR-OPC-1', 'FR-TNP-1', 'FR-UCZP-CL-R1'])
    expect(g.pkgHighShare.find(x => x.sku === 'FR-OPC-1').reason).toMatch(/FR-9-13-MAILER-PKG ₹90/)
    expect(g.pkgHighShare.find(x => x.sku === 'FR-TNP-1').share).toBeCloseTo(119 / 255, 3)
  })
  it('keeps the purchase unit on prepared lines', () => {
    expect(calc._detail.domLines.every(l => l.unit === 'Nos')).toBe(true)
  })
  it('has a column set (desktop drawer + Excel) for every new list', () => {
    for (const k of ['productAsPackaging', 'packagingAsProduct', 'pkgOddRate', 'pkgMixedItems', 'pkgHighShare', 'pkgMasterOnly']) {
      expect(GAP_COLS[k]).toBeTruthy()
      for (const row of g[k]) expect(Object.keys(GAP_COLS[k][1](row)).length).toBeGreaterThan(2)
    }
  })
  it('is quiet on clean data', () => {
    const out = bookingChecks({ pkgLines: [], domLines: [], pkgMasterByKey: new Map(), pkgSeries: new Map(), bomByKey: new Map(), packagingFor: () => ({ cost: 0, lines: [] }), rateAt: () => null, itemMaster: new Map(), sales60: new Map(), month: '2026-11' })
    expect(Object.values(out).every(a => a.length === 0)).toBe(true)
    expect(skuKey(' fr-a ')).toBe('FR-A')
  })
})
