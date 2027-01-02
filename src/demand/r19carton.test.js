// r19 (31 Dec 2026): carton PO lines with unclear units are read by rule (item-master carton size, else plausibility), flagged "PO qty assumed - check" and exported for buyers.
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { incomingPoLines, resolveCartonLine, splitPoLines } from '../../scripts/demandPure.mjs'
import { poAssumedRows } from './exports.js'
import { PoAssumedBadge } from './ui/kit.jsx'
import { planSku, defaultControls } from './plan.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

const row = o => ({ po: 'PO1', s: 'SKU-A', ct: 'true', op: null, oc_pcs: null, cn: null, pk: null, r: 0, oc: 1, st: 'APPROVED', rd: '2026-11-01', eta: '2027-01-10', v: 'V', ...o })

describe('incomingPoLines: unclear carton lines are kept aside, not dropped', () => {
  it('agreeing copies stay a normal line', () => {
    const r = incomingPoLines([row({ op: 100, oc_pcs: 100, cn: 1, pk: 100 })])
    expect(r.lines.length).toBe(1); expect(r.unclearLines.length).toBe(0); expect(r.unclear).toBe(0)
  })
  it('carton-only, plain-only and disagreeing copies go to unclearLines with cartons, pack, typed', () => {
    const r = incomingPoLines([
      row({ po: 'A', op: null, oc_pcs: 1200, cn: 12, pk: 100 }),
      row({ po: 'B', op: 300, oc_pcs: null, cn: null, pk: null }),
      row({ po: 'C', op: 500, oc_pcs: 1200, cn: 12, pk: 100 }),
    ])
    expect(r.lines.length).toBe(0); expect(r.unclear).toBe(3)
    expect(r.unclearLines.map(l => [l.po, l.cartons, l.pack, l.typed, l.cartonPcs])).toEqual([['A', 12, 100, null, 1200], ['B', null, null, 300, null], ['C', 12, 100, 500, 1200]])
  })
  it('a draft-only unclear line is marked not live', () => {
    const r = incomingPoLines([row({ oc: 0, op: null, oc_pcs: 600, cn: 6, pk: 100 })])
    expect(r.unclearLines[0].live).toBe(false); expect(r.unclearLines[0].status).toBe('CREATED')
  })
})

describe('resolveCartonLine rule order', () => {
  const c = o => ({ po: 'P', status: 'APPROVED', cartons: 12, pack: 100, typed: null, received: 0, live: true, ...o })
  it('1) item-master carton size first, whatever the PO item code says', () => {
    const r = resolveCartonLine(c({ pack: 100 }), 5000, 10)
    expect(r.rule).toBe('master'); expect(r.pieces).toBe(120); expect(r.pack).toBe(10); expect(r.pending).toBe(120)
  })
  it('2) cartons x pack when plausible vs 12-month sales', () => {
    const r = resolveCartonLine(c({}), 1000)   // limit max(2000, 3000) = 3000 >= 1200
    expect(r.rule).toBe('cartons'); expect(r.pieces).toBe(1200)
  })
  it('3) typed pieces when cartons x pack is not plausible', () => {
    const r = resolveCartonLine(c({ cartons: 500, pack: 100, typed: 800 }), 100)
    expect(r.rule).toBe('typed'); expect(r.pieces).toBe(800)
  })
  it('4) otherwise suspect: left out, nothing counted', () => {
    const r = resolveCartonLine(c({ cartons: 500, pack: 100, typed: null }), 100)
    expect(r.rule).toBe('suspect'); expect(r.counted).toBe(false); expect(r.pending).toBe(0); expect(r.pieces).toBeNull()
  })
  it('plain copy only = typed pieces, received is taken off', () => {
    const r = resolveCartonLine(c({ cartons: null, pack: null, typed: 300, received: 100 }), 1000)
    expect(r.rule).toBe('typedOnly'); expect(r.pending).toBe(200)
  })
  it('a round placeholder reading (50,000) is never taken as plausible', () => {
    const r = resolveCartonLine(c({ cartons: 500, pack: 100 }), 100000)
    expect(r.rule).toBe('suspect')
  })
  it('the generic suspect rule still applies on top of the master size', () => {
    const r = resolveCartonLine(c({ cartons: 1000, pack: 100 }), 10, 100)   // 100,000 pcs by the master pack: counted here, splitPoLines then flags it
    expect(r.rule).toBe('master')
    expect(splitPoLines([{ po: 'P', qty: r.pending }], 10).openPoSuspect).toBe(true)
  })
})

describe('export + chip + planning', () => {
  const sku = { sku: 'FR-X-1', name: 'Frido X', poAssumed: true, poAssumedLines: [{ po: 'PO9', status: 'APPROVED', cartons: 12, pack: 100, typed: null, received: 0, pieces: 1200, rule: 'cartons', pending: 1200, counted: true }, { po: 'PO8', status: 'APPROVED', cartons: 500, pack: 100, typed: null, received: 0, pieces: null, rule: 'suspect', pending: 0, counted: false }] }
  it('the buyer export has SKU, PO, status, cartons, pack, pieces used and the rule; no cost or margin columns', () => {
    const rows = poAssumedRows([sku, { sku: 'NO', poAssumed: false }])
    expect(rows.length).toBe(2)
    expect(rows[0]).toMatchObject({ SKU: 'FR-X-1', 'PO code': 'PO8', Status: 'APPROVED', Cartons: 500, 'Pack size': 100, 'Pieces used': '(left out)', 'Rule used': 'Left out (no plausible reading)' })
    expect(rows[1]).toMatchObject({ 'PO code': 'PO9', 'Pieces used': 1200, 'Rule used': expect.stringContaining('Cartons x pack') })
    expect(Object.keys(rows[0]).join(' ')).not.toMatch(/cost|margin|cogs|cm1|cm2|s&d/i)
  })
  it('the chip renders the wording the buyers asked for', () => {
    const el = document.createElement('div'); document.body.appendChild(el); const root = createRoot(el)
    act(() => root.render(h(PoAssumedBadge)))
    expect(el.textContent).toContain('PO line left out — check'); expect(el.querySelector('[data-testid=po-assumed]')).toBeTruthy()
    act(() => root.unmount()); el.remove()
  })
  it('planSku carries the flag to the plan row', () => {
    const base = S.skus[0]
    expect(planSku({ ...base, poAssumed: true }, defaultControls(), TODAY, S).poAssumed).toBe(true)
    expect(planSku({ ...base, poAssumed: false }, defaultControls(), TODAY, S).poAssumed).toBe(false)
  })
})

describe('r20 tightened carton conversion (6 months of Normal AND the largest single past PO)', () => {
  const c = o => ({ po: 'PO1', status: 'APPROVED', cartons: 100, pack: 20, typed: null, received: 0, ...o })   // 2,000 pcs
  it('accepted when pending <= 6 months of Normal and <= the largest past PO', () => {
    const r = resolveCartonLine(c({}), 10000, null, { normal: 15, maxPast: 2500 })   // 6 months = 2,730
    expect(r.rule).toBe('cartons'); expect(r.pending).toBe(2000)
  })
  it('left out when over 6 months of Normal demand', () => {
    const r = resolveCartonLine(c({}), 10000, null, { normal: 10, maxPast: 5000 })   // 1,820 < 2,000
    expect(r.rule).toBe('suspect'); expect(r.reason).toBe('overCeiling'); expect(r.counted).toBe(false); expect(r.pending).toBe(0)
  })
  it('left out when over the largest single past PO', () => {
    const r = resolveCartonLine(c({}), 10000, null, { normal: 50, maxPast: 1500 })
    expect(r.reason).toBe('overPast')
  })
  it('no past PO = cannot be verified = left out', () => {
    const r = resolveCartonLine(c({}), 10000, null, { normal: 50, maxPast: 0 })
    expect(r.reason).toBe('noPast')
  })
  it('received is taken off before the check; item-master size and plain-only lines are not tightened', () => {
    expect(resolveCartonLine(c({ received: 1000 }), 10000, null, { normal: 6, maxPast: 1500 }).rule).toBe('cartons')   // pending 1,000 <= 1,092 and <= 1,500
    expect(resolveCartonLine(c({}), 10000, 20, { normal: 0, maxPast: 0 }).rule).toBe('master')
    expect(resolveCartonLine(c({ cartons: null, pack: null, typed: 300 }), 1000, null, { normal: 0, maxPast: 0 }).rule).toBe('typedOnly')
  })
  it('the export names the reason a line was left out', async () => {
    const { poAssumedRows } = await import('./exports.js')
    const rows = poAssumedRows([{ sku: 'S1', name: 'P', poAssumedLines: [{ po: 'PO1', status: 'APPROVED', cartons: 100, pack: 20, pieces: null, rule: 'suspect', reason: 'overCeiling', counted: false }] }])
    expect(rows[0]['Rule used']).toMatch(/demand ceiling/)
  })
})
