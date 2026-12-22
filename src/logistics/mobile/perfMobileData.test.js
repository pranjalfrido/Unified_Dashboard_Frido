import { describe, it, expect } from 'vitest'
import { kpiDelta, rateOf, rateDelta, rtoPctDelta, failedPickupDelta, isReverseDir, visibleCols, scoreCols } from './perfMobileData.js'

// Fixture = the headline numbers of two periods. Desktop PerfHeadV2 shows chgOf(rt(a, b), rt(pa, pb)) for FASR / RASR / RTO %
// (the change of the RATE) and chgOf(count, prevCount) for Multi-att del / Total attempted.
const k = { total_shipments: 1000, rto: 63, cancelled: 200, delivered_1attempt: 760, delivered_multi: 60, total_ofd_attempts: 900 }
const pk = { total_shipments: 800, rto: 60, cancelled: 100, delivered_1attempt: 580, delivered_multi: 40, total_ofd_attempts: 700 }
const pctChange = (cur, prev) => ((cur - prev) / prev) * 100

describe('logistics performance tile changes (phone = desktop PerfHeadV2)', () => {
  it('FASR / RASR change is the change of the rate, not of the count', () => {
    expect(rateDelta(k.delivered_1attempt, k.total_ofd_attempts, pk.delivered_1attempt, pk.total_ofd_attempts)).toBeCloseTo(pctChange(760 / 900, 580 / 700), 9)
    expect(rateDelta(k.delivered_multi, k.total_ofd_attempts, pk.delivered_multi, pk.total_ofd_attempts)).toBeCloseTo(pctChange(60 / 900, 40 / 700), 9)
    // the old count-based figure was different
    expect(kpiDelta(k.delivered_1attempt, pk.delivered_1attempt)).not.toBeCloseTo(pctChange(760 / 900, 580 / 700), 3)
  })
  it('RTO % and Failed pickup % change of the rate', () => {
    expect(rtoPctDelta(k, pk)).toBeCloseTo(pctChange(63 / 1000, 60 / 800), 9)
    expect(failedPickupDelta(k, pk)).toBeCloseTo(pctChange(200 / 1000, 100 / 800), 9)
  })
  it('hidden when the previous rate is 0 / missing or the change is 999% or more', () => {
    expect(rateDelta(5, 100, 0, 100)).toBeNull()
    expect(rateDelta(5, 100, 5, 0)).toBeNull()
    expect(rateDelta(5, 0, 5, 100)).toBeNull()
    expect(rateDelta(90, 100, 1, 1000)).toBeNull()
    expect(rateOf(1, 0)).toBeNull()
  })
  it('a fall to 0 is shown as -100% (desktop), not hidden', () => {
    expect(rtoPctDelta({ rto: 0, total_shipments: 10 }, { rto: 5, total_shipments: 10 })).toBe(-100)
  })
  it('Reverse is read from the page filter', () => {
    expect(isReverseDir({ shipmentType: 'reverse' })).toBe(true)
    expect(isReverseDir({ shipmentType: 'forward' })).toBe(false)
    expect(isReverseDir(null)).toBe(false)
  })
  it('all-dash columns are left out', () => {
    const cols = scoreCols('courier')
    const rows = [{ total: 5, _fasrPct: null, avg_rto_tat_days: null, _rtoPct: 0 }, { total: 3, _fasrPct: null, avg_rto_tat_days: null, _rtoPct: 1 }]
    const keys = visibleCols(cols, rows).map(c => c.key)
    expect(keys).not.toContain('_fasrPct')
    expect(keys).not.toContain('avg_rto_tat_days')
    expect(keys).toContain('_rtoPct')
    expect(keys).toContain('total')
    expect(visibleCols(cols, [])).toBe(cols)
  })
})
