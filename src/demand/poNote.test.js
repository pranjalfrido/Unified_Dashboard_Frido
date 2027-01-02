import { describe, it, expect } from 'vitest'
import { poNotes } from './poNote.js'

const row = (sku, o = {}) => ({ sku, ...o })
describe('product-level PO notes (r25)', () => {
  it('lists every variant with a left-out line, with counts', () => {
    const n = poNotes([row('FR-X-B1', { poLeftOut: true, poLeftOutN: 2 }), row('FR-X-G1', { poLeftOut: true, poLeftOutN: 1 }), row('FR-X-R1')])
    expect(n.leftText).toBe('PO lines left out on 2 variants: FR-X-B1 (2), FR-X-G1 (1) — see buyer export')
    expect(n.leftN).toBe(3)
  })
  it('shows for a single non-selected variant too, singular wording', () => {
    const n = poNotes([row('A'), row('B', { poLeftOut: true, poLeftOutN: 1 })])
    expect(n.leftText).toBe('PO lines left out on 1 variant: B (1) — see buyer export')
  })
  it('empty when nothing left out or converted', () => {
    const n = poNotes([row('A'), row('B')])
    expect(n.leftText).toBe(''); expect(n.convText).toBe('')
  })
  it('converted lines are summed, with a variant list only when more than one', () => {
    expect(poNotes([row('A', { poConverted: 2 })]).convText).toBe('PO qty converted from cartons: 2 lines')
    expect(poNotes([row('A', { poConverted: 2 }), row('B', { poConverted: 1 })]).convText).toBe('PO qty converted from cartons: 3 lines (A 2, B 1)')
  })
})

import { poLineShort } from './poNote.js'
describe('r26 poLineShort', () => {
  it('short PO-left-out line', () => {
    expect(poLineShort({ po: 'PO/24/00031', cartons: 3250, pack: 120, counted: false })).toBe('PO …031 · 3,250 cartons × 120 — left out (implausible)')
    expect(poLineShort({ po: 'P9', pieces: 500, counted: true })).toBe('PO …P9 · 500 pcs — counted')
  })
})
