// r22: chip only when a PO line was left out; ceiling 12 months (Import) / 6 months (other) of max(Normal, Forecast); fuller buyer export.
import { describe, it, expect } from 'vitest'
import { resolveCartonLine } from '../../scripts/demandPure.mjs'
import { poAssumedRows } from './exports.js'

const c = o => ({ po: 'PO1', status: 'APPROVED', cartons: 100, pack: 20, typed: null, received: 0, ...o })   // 2,000 pcs

describe('r22 ceiling', () => {
  it('Domestic: 6 months of the higher of Normal and Forecast', () => {
    const lim = { normal: 5, forecast: 15, maxPast: 5000 }   // 6 months at 15/day = 2,737
    const ok = resolveCartonLine(c({}), 10000, null, lim)
    expect(ok.counted).toBe(true); expect(ok.monthsOfDemand).toBeGreaterThan(0)
    const no = resolveCartonLine(c({}), 10000, null, { normal: 5, forecast: 5, maxPast: 5000 })   // 912
    expect(no.reason).toBe('overCeiling'); expect(no.counted).toBe(false)
  })
  it('Import gets 12 months', () => {
    const lim = { normal: 6, forecast: 6, maxPast: 5000 }   // 6 months = 1,095 (left out), 12 months = 2,190 (counted)
    expect(resolveCartonLine(c({}), 10000, null, lim).reason).toBe('overCeiling')
    expect(resolveCartonLine(c({}), 10000, null, { ...lim, import: true }).counted).toBe(true)
  })
  it('still left out over the largest past PO, even inside the ceiling', () => {
    const r = resolveCartonLine(c({}), 10000, null, { normal: 50, forecast: 50, import: true, maxPast: 1500 })
    expect(r.reason).toBe('overPast'); expect(r.counted).toBe(false)
  })
  it('no past PO still means left out', () => {
    expect(resolveCartonLine(c({}), 10000, null, { normal: 50, forecast: 50, maxPast: 0 }).reason).toBe('noPast')
  })
})

describe('r22 buyer export', () => {
  const rows = poAssumedRows([{ sku: 'S1', name: 'P', poAssumedLines: [
    { po: 'PO2', status: 'APPROVED', cartons: 100, pack: 20, pieces: 2000, rule: 'cartons', counted: true, pending: 2000, monthsOfDemand: 3.2 },
    { po: 'PO1', status: 'APPROVED', cartons: 500, pack: 100, pieces: null, rule: 'suspect', reason: 'overCeiling', counted: false, monthsOfDemand: 40 },
  ] }])
  it('lists every line, left-out first, with reason, months of demand and a counted flag', () => {
    expect(rows).toHaveLength(2)
    expect(rows[0].Counted).toBe('LEFT OUT'); expect(rows[0]['Left-out reason']).toMatch(/ceiling/); expect(rows[0]['Months of demand']).toBe(40)
    expect(rows[1].Counted).toBe('yes'); expect(rows[1]['Left-out reason']).toBe('')
    for (const r of rows) expect(Object.keys(r).join(' ')).not.toMatch(/cost|margin|price/i)
  })
})
