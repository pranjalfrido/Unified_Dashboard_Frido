import { describe, it, expect } from 'vitest'
import { productRows, stateRows, returnStatus } from './productsStatesData.js'

const skuRows = [
  { sku: 'A', category: 'Insoles', subCategory: 'Gel', rev: 600, units: 6, orders: 5 },
  { sku: 'A', category: 'Insoles', subCategory: 'Gel', rev: 100, units: 1, orders: 1 },
  { sku: 'B', category: 'Pillows', subCategory: 'Deep', rev: 200, units: 2, orders: 2 },
  { sku: 'C', category: 'Others', subCategory: 'Others', rev: 50, units: 1, orders: 1 },
]
const subCatMap = { 'Insoles::Gel': { rev: 700, excRev: 600, cancelRev: 35, rtoRev: 35, cirRev: 0, returnRev: 35 }, 'Pillows::Deep': { rev: 200, excRev: 170 } }

describe('productRows', () => {
  it('listed rows + the not-mapped line equal the Gross tile', () => {
    const r = productRows({ skuRows, subCatMap, subCatPrevMap: { 'Insoles::Gel': 500, 'Pillows::Deep': 0 }, totalRev: 1000 })
    expect(r.rows.map(x => x.name)).toEqual(['Gel', 'Deep'])
    expect(r.sum + r.unmapped).toBeCloseTo(1000, 6); expect(r.unmapped).toBeCloseTo(100)
    expect(r.rows.reduce((s, x) => s + x.share, 0) + r.unmappedShare).toBeCloseTo(100, 6)
  })
  it('return %, net revenue and change vs previous', () => {
    const r = productRows({ skuRows, subCatMap, subCatPrevMap: { 'Insoles::Gel': 500 }, totalRev: 1000 })
    expect(r.rows[0].returnPct).toBeCloseTo(15); expect(r.rows[0].netRev).toBeCloseTo(600 * 0.85)
    expect(r.rows[0].delta).toBeCloseTo(40); expect(r.rows[1].delta).toBe(null); expect(r.rows[1].returnPct).toBeCloseTo(0)
  })
  it('real cached payload reconciles', async () => {
    const fs = await import('node:fs'); let d; try { d = JSON.parse(fs.readFileSync('public/sales-data.json', 'utf8')) } catch { return }
    const p = productRows({ ...d, totalRev: d.totalRev }), s = stateRows({ ...d, totalRev: d.totalRev })
    expect(p.sum + p.unmapped).toBeCloseTo(d.totalRev, 0); expect(s.sum + s.unattributed).toBeCloseTo(d.totalRev, 0)
  })
})
describe('stateRows', () => {
  it('ranks, title-cases, ▲/▼ and reconciles with an unattributed line', () => {
    const r = stateRows({ stateMap: { MAHARASHTRA: { rev: 500, orders: 5 }, GOA: { rev: 100 }, X: { rev: 0 } }, statePrevMap: { MAHARASHTRA: 400 }, totalRev: 700 })
    expect(r.rows.map(x => x.name)).toEqual(['Maharashtra', 'Goa']); expect(r.rows[0].delta).toBeCloseTo(25); expect(r.rows[1].delta).toBe(null)
    expect(r.sum + r.unattributed).toBe(700); expect(r.unattributed).toBe(100)
  })
})
describe('returnStatus', () => { it('uses the approved company limits (19.5 / 22)', () => { expect(returnStatus(23)).toBe('bad'); expect(returnStatus(20)).toBe('warn'); expect(returnStatus(15)).toBe('good'); expect(returnStatus(19.5)).toBe('good'); expect(returnStatus(22)).toBe('warn'); expect(returnStatus(null)).toBe(null) }) })

import { stateGrowthRows } from './productsStatesData.js'
describe('stateGrowthRows', () => {
  it('ranks by absolute rupee change vs the previous period, from the same rows', () => {
    const s = stateRows({ stateMap: { A: { rev: 100 }, B: { rev: 80 }, C: { rev: 50 } }, statePrevMap: { A: 90, B: 160, C: 10 }, totalRev: 300 })
    const g = stateGrowthRows(s, { A: 90, B: 160, C: 10 })
    expect(g.map(r => [r.key, r.change])).toEqual([['B', -80], ['C', 40], ['A', 10]])
  })
  it('a state without previous revenue counts all of it as change', () => {
    const s = stateRows({ stateMap: { A: { rev: 100 } }, statePrevMap: {}, totalRev: 100 })
    expect(stateGrowthRows(s, {})[0].change).toBe(100)
  })
})
