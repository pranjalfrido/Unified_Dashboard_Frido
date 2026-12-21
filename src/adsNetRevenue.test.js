import { describe, it, expect } from 'vitest'
import { emptyParts, addParts, netRevenueOf, netRoas } from './adsNetRevenue.js'

const row = (o = {}) => ({ revenue: 1000, grossInc: 1180, cancelRev: 0, returnRev: 0, cirRev: 0, exchRev: 0, ...o })

describe('netRevenueOf', () => {
  it('deducts cancel, return/RTO and CIR share of gross inc GST from ex GST revenue', () => {
    const a = emptyParts()
    addParts(a, row({ cancelRev: 118, returnRev: 118, cirRev: 59 }))
    // retained = 1 - 295/1180 = 0.75
    expect(netRevenueOf(a)).toBe(750)
  })
  it('does not deduct Exchange', () => {
    const a = emptyParts(); addParts(a, row({ exchRev: 500 }))
    expect(netRevenueOf(a)).toBe(1000)
  })
  it('sums rows before taking the share', () => {
    const a = emptyParts()
    addParts(a, row({ revenue: 1000, grossInc: 1180, returnRev: 590 }))
    addParts(a, row({ revenue: 3000, grossInc: 3540 }))
    // retained = 1 - 590/4720 = 0.875 ; 4000 x 0.875
    expect(netRevenueOf(a)).toBe(3500)
  })
  it('never goes below zero', () => {
    const a = emptyParts(); addParts(a, row({ cancelRev: 5000 }))
    expect(netRevenueOf(a)).toBe(0)
  })
  it('missing field (old cache) gives null, not gross', () => {
    const a = emptyParts()
    addParts(a, { revenue: 1000 })
    expect(netRevenueOf(a)).toBeNull()
    // one old row poisons the group
    addParts(a, row())
    expect(netRevenueOf(a)).toBeNull()
    expect(netRevenueOf(null)).toBeNull()
  })
})

describe('netRoas', () => {
  it('is net revenue over spend', () => { expect(netRoas(750, 250)).toBe(3) })
  it('is null without net revenue or spend', () => {
    expect(netRoas(null, 100)).toBeNull()
    expect(netRoas(0, 100)).toBeNull()
    expect(netRoas(500, 0)).toBeNull()
  })
})

import { netTotal } from './adsNetRevenue.js'
describe('netTotal', () => {
  it('sums rows and extras that have net, names the ones that do not', () => {
    const t = netTotal([{ netRevenue: 100 }, { netRevenue: 50 }], [{ label: 'CRED', netRevenue: 20, spend: 5 }, { label: 'Est', netRevenue: null, revenue: 90, spend: 0 }])
    expect(t).toEqual({ net: 170, excluded: ['Est'], excludedSpend: 0 })
  })
  it('is null (dash) when a table row has no net, i.e. old cache', () => {
    expect(netTotal([{ netRevenue: null }, { netRevenue: 5 }]).net).toBeNull()
    expect(netTotal([]).net).toBeNull()
  })
})

// Flag off = main: the By product table keeps main's three columns; Net revenue / Net ROAS render in the new desktop layout only.
import { readFileSync } from 'node:fs'
describe('Ads By product net columns are new-layout only', () => {
  const src = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8')
  it('column order default, widths, filter and export depend on isDesktopNL()', () => {
    expect(src).toContain("isDesktopNL() ? [{ id: 'spend' }, { id: 'revenue' }, { id: 'netRevenue' }, { id: 'roas' }, { id: 'netRoas' }] : [{ id: 'spend' }, { id: 'revenue' }, { id: 'roas' }]")
    expect(src).toContain('const adsNetCols = isDesktopNL()')
    expect(src).toContain("filter(c => adsNetCols || (c.id !== 'netRevenue' && c.id !== 'netRoas'))")
    expect(src).toContain("width: adsNetCols ? '16%' : '28%'")
  })
})
