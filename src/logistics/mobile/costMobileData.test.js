import { describe, it, expect } from 'vitest'
import { overviewHeadDelta, ftlMonthRows, ftlHeadDelta, tplHeadDelta } from './costMobileData.js'
import { ovChange } from '../costV2/costInsights.js'

// "today" 12 Dec 2026: last fully invoiced month is 2026-10, November is part-invoiced.
const TODAY = new Date(2026, 11, 12)
const ms = [{ raw: '2026-08', month: 'Aug 2026', total: 100 }, { raw: '2026-09', month: 'Sep 2026', total: 200 }, { raw: '2026-10', month: 'Oct 2026', total: 180 }, { raw: '2026-11', month: 'Nov 2026', total: 40 }]

describe('Cost headline changes (phone = desktop rules)', () => {
  it('Overview: selected month against the month before, same figure as desktop ovChange', () => {
    const d = overviewHeadDelta(ms, ['2026-10'], 180, TODAY)
    expect(d.pct).toBeCloseTo(ovChange(180, ms[1]).pct, 9)
    expect(d.pct).toBeCloseTo(-10, 9)
    expect(d.prev).toBe('Sep 2026')
  })
  it('Overview: a part-invoiced month is never compared, several months show no change', () => {
    expect(overviewHeadDelta(ms, ['2026-11'], 40, TODAY)).toBeNull()
    expect(overviewHeadDelta(ms, [], 40, TODAY)).toBeNull() // default = latest month = November
    expect(overviewHeadDelta(ms, ['2026-09', '2026-10'], 380, TODAY)).toBeNull()
  })
  const var_ = [{ raw: '2026-08', billed: 10, trips: 1 }, { raw: '2026-09', billed: 20, trips: 2 }, { raw: '2026-10', billed: 15, trips: 1 }, { raw: '2026-11', billed: 3, trips: 1 }]
  it('FTL/PTL: last fully invoiced month vs the one before; hidden when unpriced lines exist', () => {
    const rows = ftlMonthRows(var_, { months: [] }, {})
    expect(ftlHeadDelta(rows, [], null, 0, TODAY)).toBeCloseTo(-25, 9)
    expect(ftlHeadDelta(rows, [], null, 3, TODAY)).toBeNull()
    expect(ftlHeadDelta(rows, ['2026-11'], null, 0, TODAY)).toBeNull()
  })
  it('FTL/PTL: ledger figures replace priced-trip figures only with no slicer on', () => {
    const b2b = { allMonths: [{ key: '2026-10', cost: 30, trips: 3 }] }
    expect(ftlMonthRows(var_, b2b, {}).find(r => r.raw === '2026-10').billed).toBe(30)
    expect(ftlMonthRows(var_, b2b, { couriers: ['X'] }).find(r => r.raw === '2026-10').billed).toBe(15)
  })
  const tm = [{ key: '2026-08', cost: 50 }, { key: '2026-09', cost: 100 }, { key: '2026-10', cost: 80 }, { key: '2026-11', cost: 5 }]
  it('3PL: one selected month vs previous billed month; none when unmatched sites or part-invoiced', () => {
    expect(tplHeadDelta(['2026-10'], tm, 80, false, TODAY).pct).toBeCloseTo(-20, 9)
    expect(tplHeadDelta(['2026-10'], tm, 80, true, TODAY)).toBeNull()
    expect(tplHeadDelta(['2026-11'], tm, 5, false, TODAY)).toBeNull()
    expect(tplHeadDelta(['2026-09', '2026-10'], tm, 180, false, TODAY)).toBeNull()
  })
})
