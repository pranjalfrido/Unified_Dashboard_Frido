import { describe, it, expect } from 'vitest'
import { buildHistorySeries, stockNote, stockFromText, STOCK_CHART_CAPTION } from './diveHelpers.js'
import { supplyDemandRows } from './plannerModel.js'

describe('r9 stock history unknown', () => {
  const weeks = [
    { w: '2026-09-28', units: 5, oosDays: 0, inStockDays: 0, unkDays: 7 },
    { w: '2026-10-19', units: 6, oosDays: 0, inStockDays: 6, unkDays: 1 },
    { w: '2026-11-02', units: 0, oosDays: 6, inStockDays: 1, unkDays: 0 },
    { w: '2026-11-23', units: 3, oosDays: 4, inStockDays: 1, unkDays: 2 },
    { w: '2026-11-30', units: 2, oosDays: 0, inStockDays: 5, unkDays: 2 },
  ]
  it('hatches unknown weeks and never greys them', () => {
    const { bars } = buildHistorySeries(weeks)
    expect(bars.map(b => b.unk)).toEqual([true, false, false, false, false])
    expect(bars.map(b => b.oos)).toEqual([false, false, true, true, false])
  })
  it('an unknown week is never out of stock even with oosDays set', () => {
    const { bars } = buildHistorySeries([{ w: '2026-09-28', units: 1, oosDays: 6, unkDays: 6 }])
    expect(bars[0]).toMatchObject({ unk: true, oos: false })
  })
  it('old payload without unkDays behaves as before', () => {
    const { bars } = buildHistorySeries([{ w: '2026-01-05', units: 1, oosDays: 5 }])
    expect(bars[0]).toMatchObject({ unk: false, oos: true })
  })
  it('stock date text', () => {
    expect(stockFromText({ stockHistoryStart: '2026-10-20' })).toBe('20 Oct')
    expect(stockFromText({})).toBeNull()
    expect(stockNote({}, 'rate')).toBe('')
    expect(stockNote({ stockHistoryStart: '2026-10-20' }, 'yoy')).toContain('Stock data from 20 Oct.')
    expect(stockNote({ stockHistoryStart: '2026-10-20' }, 'days')).toContain('29-30 Nov')
    expect(STOCK_CHART_CAPTION).toBe('Grey = out of stock · hatched = no stock data · dashed = forecast')
  })
  it('planner OOS days come from the payload, over known days', () => {
    const idx = new Map([['A', { oosDays90: 3, stockKnownDays90: 60, inStockDays90: 57 }]])
    const [r] = supplyDemandRows([{ sku: 'A', stock: 0 }], 'supply', null, idx)
    expect(r.oosDays90).toBe(3)
    expect(r.reason).toBe('Out of stock 3 of 60 days')
  })
})
