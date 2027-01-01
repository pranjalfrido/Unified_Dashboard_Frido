// r21 (1 Jan 2027): received on a carton PO line is converted to pieces on the same basis as the pending quantity, before the 6-month and largest-past-PO checks.
import { describe, it, expect } from 'vitest'
import { resolveCartonLine, receivedPieces, incomingPoLines } from '../../scripts/demandPure.mjs'

const c = o => ({ po: 'PO1', status: 'APPROVED', live: true, cartons: 40, pack: 100, typed: null, received: 0, recPlain: 0, ...o })

describe('receivedPieces', () => {
  it('plain GRN units that fit inside the cartons ordered are cartons: x pack', () => {
    expect(receivedPieces(3500, 3500, 4000, 100)).toBe(350000)        // 3,500 plain of 4,000 cartons
    expect(receivedPieces(10, 10, 40, 100)).toBe(1000)
  })
  it('plain units above the cartons ordered (+10%) are pieces already', () => {
    expect(receivedPieces(4100, 4100, 41, 100)).toBe(4100)
    expect(receivedPieces(4400, 4400, 40, 100)).toBe(4400)            // 4,400 > 44 cartons
  })
  it('suffixed units (already pieces) stay as they are; only the plain part is multiplied', () => {
    expect(receivedPieces(2000 + 10, 10, 40, 100)).toBe(2000 + 1000)
  })
  it('no pack, no plain part or no cartons: unchanged', () => {
    expect(receivedPieces(500, 500, 40, null)).toBe(500)
    expect(receivedPieces(500, 0, 40, 100)).toBe(500)
    expect(receivedPieces(500, 500, null, 100)).toBe(500)
  })
})

describe('resolveCartonLine uses received in pieces', () => {
  it('pending = cartons x pack - received pieces (plain part x pack)', () => {
    const r = resolveCartonLine(c({ cartons: 40, pack: 100, received: 30, recPlain: 30 }), 100000, null, { normal: 50, maxPast: 5000 })
    expect(r.rule).toBe('cartons'); expect(r.pieces).toBe(4000); expect(r.receivedPieces).toBe(3000); expect(r.pending).toBe(1000)
  })
  it('the 6-month check sees the converted pending: cartons received in full do not count as pending', () => {
    // 40 cartons x 100 = 4,000 ordered, 40 cartons received (plain 40): pending 0, so the line passes even with a tiny Normal
    const r = resolveCartonLine(c({ received: 40, recPlain: 40 }), 100000, null, { normal: 1, maxPast: 5000 })
    expect(r.counted).toBe(true); expect(r.pending).toBe(0)
  })
  it('without the conversion the same line would look like 3,960 pending and be left out', () => {
    const r = resolveCartonLine(c({ received: 40, recPlain: 0 }), 100000, null, { normal: 1, maxPast: 5000 })
    expect(r.counted).toBe(false); expect(r.reason).toBe('overCeiling')
  })
  it('typed reading keeps received as it came', () => {
    const r = resolveCartonLine(c({ cartons: 90000, pack: 100, typed: 3000, received: 1000, recPlain: 1000 }), 100000, null, { normal: 50, maxPast: 5000 })
    expect(r.rule).toBe('typed'); expect(r.receivedPieces).toBe(1000); expect(r.pending).toBe(2000)
  })
})

describe('incomingPoLines carries the plain received part', () => {
  it('unclear line gets recPlain', () => {
    const o = incomingPoLines([{ po: 'P', s: 'SKU-A', ct: 'true', op: null, oc_pcs: 4000, cn: 40, pk: 100, r: 3040, rp: 40, oc: 1, st: 'APPROVED', rd: '2026-11-01', v: 'V' }])
    expect(o.unclearLines[0].recPlain).toBe(40); expect(o.unclearLines[0].received).toBe(3040)
  })
})
