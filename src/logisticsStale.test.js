import { describe, it, expect } from 'vitest'
import { staleMatches, staleKey } from './logisticsStale.js'

const f = { start: '2026-12-01', end: '2026-12-10' }
const saved = (extra = {}) => ({ current: {}, dateRange: { ...f }, ...extra })

describe('staleMatches', () => {
  it('same range and direction matches', () => {
    expect(staleMatches(saved({ shipmentType: 'reverse', paymentMode: 'all' }), f, { shipmentType: 'reverse', paymentMode: [] })).toBe(true)
  })
  it('Forward copy never stands in for Reverse', () => {
    expect(staleMatches(saved({ shipmentType: 'forward', paymentMode: 'all' }), f, { shipmentType: 'reverse', paymentMode: [] })).toBe(false)
  })
  it('different payment mode or range does not match', () => {
    expect(staleMatches(saved({ shipmentType: 'forward', paymentMode: 'cod' }), f, { shipmentType: 'forward', paymentMode: [] })).toBe(false)
    expect(staleMatches(saved({ shipmentType: 'forward', paymentMode: 'all' }), { ...f, end: '2026-12-11' }, { shipmentType: 'forward', paymentMode: [] })).toBe(false)
  })
  it('old copies without the fields count as all', () => {
    expect(staleMatches(saved(), f, { shipmentType: 'all', paymentMode: [] })).toBe(true)
    expect(staleMatches(saved(), f, { shipmentType: 'forward', paymentMode: [] })).toBe(false)
  })
  it('both payment modes selected = all', () => {
    expect(staleKey({ shipmentType: 'forward', paymentMode: ['COD', 'Prepaid'] }).paymentMode).toBe('all')
  })
})
