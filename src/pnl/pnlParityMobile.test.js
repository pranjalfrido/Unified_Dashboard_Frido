import { describe, it, expect } from 'vitest'
import { returnView, overallSummary, bridgeRows, roomView, roomForAds } from './pnlParityMobile.js'
import { comparisonTotals, overallRoom, bridgeSteps, bridgeBars } from './desktop/pnlV2Data.js'

describe('P&L phone parity (M17-M21)', () => {
  it('return % = returned revenue / gross, change in points, limit from the table (as PnLChannelTabV2)', () => {
    const v = returnView({ tab: 'shopify', gross: 1000, returnRev: 202, prevGross: 900, prevReturnRev: 207 })
    expect(v.pct).toBeCloseTo(20.2, 5)
    expect(v.change).toBeCloseTo(20.2 - 207 / 900 * 100, 5)
    expect(v.limit).not.toBeUndefined()
  })
  it('not available on International and where returns are not captured; no change without a previous value', () => {
    expect(returnView({ tab: 'international', gross: 10, returnRev: 1 }).na).toBe(true)
    expect(returnView({ tab: 'blinkit', gross: 10, returnRev: 1, returnsNotCaptured: true }).pct).toBeNull()
    expect(returnView({ tab: 'flipkart', gross: 100, returnRev: 10, prevGross: 100, prevReturnRev: null }).change).toBeNull()
  })
  it('Overall takes the Sales total return % and shows no change', () => {
    const v = returnView({ tab: 'all', gross: 1, returnRev: 0, overallReturnPct: 17.3 })
    expect(v).toMatchObject({ pct: 17.3, change: null })
  })
  const entries = [
    { id: 'a', label: 'A', gross: 100, net: 80, kpi: { gm: 40, gmPct: 50, actualNet: 80, cm1: 20, cm1Pct: 25, cm1NetCovered: 80, cm1ExcRev: 90, spend: 10, roas: 9, cm2: 10, cm2Pct: 12.5, cm2NetCovered: 80 } },
    { id: 'ebo', label: 'EBO', gross: 50, net: 40, allocated: true, kpi: { gm: 10, gmPct: 25, actualNet: 40, cm1: 5, cm1Pct: 12, cm1NetCovered: 40, spend: 1, cm2: 4, cm2Pct: 10, cm2NetCovered: 40 } },
  ]
  it('Overall summary is the desktop totals and room for ads over channels with real spend', () => {
    const s = overallSummary(entries)
    expect(s.tot).toEqual(comparisonTotals(entries))
    expect(s.room).toEqual(overallRoom(entries.filter(e => !e.allocated)))
    expect(s.adSpend).toBe(10)
  })
  it('ladder = desktop bridge steps (Expected returns / Credit notes wording)', () => {
    const base = { gross: 1000, returnRev: 100, net: 700, kpi: { cogs: 300, gm: 400, snd: 50, cm1: 350 }, prevSummary: { status: 'off' }, prevGross: 900 }
    const rows = bridgeRows({ ...base, flags: { showMarketing: false } })
    expect(rows.find(r => r.key === 'returns').label).toBe('Expected returns')
    expect(bridgeRows({ ...base, flags: { creditNotes: true } }).find(r => r.key === 'returns').label).toBe('Credit notes')
    expect(rows).toEqual(bridgeBars(bridgeSteps({ gross: 1000, returnRev: 100, net: 700, kpi: { ...base.kpi, actualNet: null }, prev: base.prevSummary, prevGross: 900, flags: { showMarketing: false } })))
  })
  it('room card text', () => {
    const r = roomForAds({ roas: 3.9, spend: 100, cm1: 100, cm1ExcRev: 392, cm1Pct: 20, cm1Bar: 30 })
    expect(roomView(r).head).toBe('1% below breakeven')
    expect(roomView({ mode: 'none' })).toBeNull()
  })
})
