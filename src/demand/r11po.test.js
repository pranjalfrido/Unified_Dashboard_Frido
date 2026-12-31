import { describe, it, expect } from 'vitest'
import { incomingPoLines, splitPoLines } from '../../scripts/demandPure.mjs'

const row = o => ({ po: 'PO1', s: 'SKU1', ct: false, op: 100, oc_pcs: null, r: 0, eta: '2027-01-10', rd: '2026-12-01', v: 'Vendor', oc: 1, st: 'APPROVED', ...o })

describe('r11 open PO statuses', () => {
  it('counts APPROVED and AMENDED lines, with status, created date and net pending', () => {
    const r = incomingPoLines([row({ st: 'AMENDED', r: 30 }), row({ po: 'PO2' })])
    expect(r.lines.map(l => [l.po, l.status, l.qty, l.ordered, l.received, l.created])).toEqual([['PO1', 'AMENDED', 70, 100, 30, '2026-12-01'], ['PO2', 'APPROVED', 100, 100, 0, '2026-12-01']])
    expect(r.draft).toHaveLength(0)
  })
  it('a CREATED-only line (no live copy) is a draft: not in lines, listed in draft', () => {
    const r = incomingPoLines([row({ oc: 0, st: null, eta: null, eta_d: '2027-02-01' })])
    expect(r.lines).toHaveLength(0)
    expect(r.draft).toHaveLength(1)
    expect(r.draft[0]).toMatchObject({ po: 'PO1', status: 'CREATED', qty: 100, eta: '2027-02-01' })
  })
  it('a PO with an AMENDED and an APPROVED copy is ONE line (the SQL groups copies), never counted twice', () => {
    const r = incomingPoLines([row({ st: 'AMENDED', oc: 2 })])
    expect(r.lines).toHaveLength(1); expect(r.lines[0].qty).toBe(100)
  })
  it('string booleans from the bq CLI do not turn plain lines into carton lines', () => {
    expect(incomingPoLines([row({ ct: 'false' })]).lines).toHaveLength(1)
    expect(incomingPoLines([row({ ct: 'true', op: 100, oc_pcs: 100 })]).lines).toHaveLength(1)
    expect(incomingPoLines([row({ ct: 'true', op: 100, oc_pcs: 500 })]).unclear).toBe(1)
  })
  it('draft units never reach openPo', () => {
    const live = incomingPoLines([row({ oc: 0, st: null })])
    expect(splitPoLines(live.lines, 1000).openPo).toBe(0)
  })
})
