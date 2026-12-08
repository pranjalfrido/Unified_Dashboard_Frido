import { describe, it, expect, vi } from 'vitest'
import { computeImport } from '../../api/_importCostCalc.js'
import { computeDomestic, debitReversals } from '../../api/_productCostCalc.js'
vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))

// The two rate rules added 2026-12-08 after the P&L vs Product Cost comparison (Suraj): a purchase that re-books a debit
// note, and a sample-size import shipment carrying a large charge, never set a SKU's rate. Dates are stored one day
// early (the uploader), so '2026-05-09' in a fixture is really 10 May.
let id = 0
const dom = (type, date, name, vendor, qty, value, voucher = `V${id + 1}`) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: type, date, product_name: name, vendor_name: vendor, voucher_no: voucher, quantity: qty, line_item_gross_total_exc_gst: value })
const common = { packagingRaw: [], pkgMaster: [], bom: [], itemMaster: new Map(), sales60: new Map(), current: [] }

describe('purchases re-booking a debit note are left out of the rate', () => {
  const mapping = [{ productid: 'Chappal 8', masterskucode: 'FR-PC-8' }, { productid: 'Shoe 42', masterskucode: 'FR-SH-42' }]
  // Puneri Chappal (live): Maulik at ₹600 in Aug; Pearl's May debit note (−36 @ ₹550) re-booked as a purchase in Oct.
  const raw = [
    dom('Debit Note', '2026-05-09', 'Chappal 8', 'Pearl Footwear', -36, -19800, 'DN1'),
    dom('Purchase', '2026-08-09', 'Chappal 8', 'Maulik', 199, 119400),
    dom('Purchase', '2026-10-01', 'Chappal 8', 'Pearl Foot Wear', 36, 19800, 'P-OCT'), // same vendor (spacing), qty, value
    dom('Purchase', '2026-10-01', 'Shoe 42', 'Shufab', 36, 19800), // other name: not a reversal
  ]
  const out = computeDomestic({ ...common, domesticRaw: raw, mapping, startMonth: '2026-08', endMonth: '2026-10' })
  const r = (k, m) => out.rows.find(x => x.k === k && x.m === m)
  it('the October re-booking does not set the rate: August carries forward', () => {
    expect(r('FR-PC-8', '2026-10')).toMatchObject({ rate: 600, rb: 'carried', rf: '2026-08' })
  })
  it('lists the re-booking in Gaps with the note it reverses', () => {
    expect(out.gaps.debitReversals).toHaveLength(1)
    expect(out.gaps.debitReversals[0]).toMatchObject({ sku: 'FR-PC-8', qty: 36, value: 19800, voucher: 'P-OCT', noteVoucher: 'DN1', noteDate: '2026-05-10' })
  })
  it('leaves other purchases alone', () => {
    expect(r('FR-SH-42', '2026-10')).toMatchObject({ rate: 550, rb: 'ledger' })
  })
  it('keeps a re-booking when the SKU has no earlier purchase to carry a rate from', () => {
    const t = [dom('Debit Note', '2026-05-09', 'Chappal 8', 'Pearl Footwear', -36, -19800, 'DN1'), dom('Purchase', '2026-10-01', 'Chappal 8', 'Pearl Foot Wear', 36, 19800)]
    const o = computeDomestic({ ...common, domesticRaw: t, mapping, startMonth: '2026-10', endMonth: '2026-10' })
    expect(o.rows.find(x => x.k === 'FR-PC-8')).toMatchObject({ rate: 550, rb: 'ledger' })
    expect(o.gaps.debitReversals).toHaveLength(0)
  })
  it('needs the note first, the same qty and the same value (1%); each note is used once', () => {
    const t = [
      dom('Debit Note', '2026-05-09', 'X', 'V', -10, -1000, 'DN'),
      dom('Purchase', '2026-04-09', 'X', 'V', 10, 1000, 'BEFORE'), // before the note
      dom('Purchase', '2026-06-09', 'X', 'V', 10, 1200, 'DEARER'), // 20% dearer: a real price
      dom('Purchase', '2026-06-10', 'X', 'V', 10, 1005, 'MATCH'),
      dom('Purchase', '2026-06-11', 'X', 'V', 10, 1000, 'SECOND'), // the note is already used
    ]
    expect([...debitReversals(t, null).keys()].map(r => r.voucher_no)).toEqual(['MATCH'])
  })
})

describe('sample-size import shipments are left out of the rate', () => {
  const row = (ledger, o) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Sock Co', ledger_name: ledger, ...o })
  const goods = (date, voucher, qty, rs) => row('Import of Goods', { date, voucher_no: voucher, product_name: 'Socks', quantity: qty, gross_total_rs: rs, gross_total_usd: rs / 97, roe: 97 })
  const charge = (ledger, date, voucher, rs) => row(ledger, { date, voucher_no: voucher, product_name: 'Socks', gross_total_rs: rs })
  const mapping = [{ productid: 'Socks', masterskucode: 'FR-FTS-IV' }]
  // Five Toe Socks (live): 1,480 pairs in May landed ~₹166; a 20-pair sample in June carried a ₹14k freight + CHA share.
  const base = {
    ...common, mapping, startMonth: '2026-05', endMonth: '2026-07',
    importRaw: [
      goods('2026-05-30', 'INV-MAY', 1480, 171803), charge('Custom Duty', '2026-05-30', 'BE1', 38959), charge('Freight Charges ( Import of Goods)', '2026-05-30', 'F1', 25413),
      goods('2026-06-29', 'INV-JUN', 20, 2368), charge('Custom Duty', '2026-06-29', 'BE2', 1306), charge('Freight Charges ( Import of Goods)', '2026-07-02', 'F2', 6387), charge('CHA Charges (Import)', '2026-07-02', 'C2', 7957),
    ],
  }
  const out = computeImport(base)
  const r = m => out.rows.find(x => x.k === 'FR-FTS-IV' && x.m === m)
  it('June carries May forward instead of the sample', () => {
    expect(r('2026-06')).toMatchObject({ rb: 'carried', rf: '2026-05' })
    expect(r('2026-06').landed).toBeCloseTo((171803 + 38959 + 25413) / 1480, 3)
  })
  it('lists the sample in Gaps', () => {
    expect(out.gaps.sampleShipments).toHaveLength(1)
    expect(out.gaps.sampleShipments[0]).toMatchObject({ sku: 'FR-FTS-IV', qty: 20, usualQty: 750, voucher: 'INV-JUN' })
  })
  it('a small shipment with normal charges still sets the rate', () => {
    const o = computeImport({ ...base, importRaw: base.importRaw.filter(x => !['F2', 'C2'].includes(x.voucher_no)) })
    expect(o.rows.find(x => x.k === 'FR-FTS-IV' && x.m === '2026-06')).toMatchObject({ rb: 'ledger' })
    expect(o.gaps.sampleShipments).toHaveLength(0)
  })
  it('a SKU whose only shipment is small keeps it', () => {
    const o = computeImport({ ...base, importRaw: base.importRaw.filter(x => !['INV-MAY', 'BE1', 'F1'].includes(x.voucher_no)) })
    expect(o.rows.find(x => x.k === 'FR-FTS-IV' && x.m === '2026-06')).toMatchObject({ rb: 'ledger' })
  })
})
