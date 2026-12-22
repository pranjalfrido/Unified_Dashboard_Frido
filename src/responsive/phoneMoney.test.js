import { describe, it, expect } from 'vitest'
import { rsTotal, rsUnit, rsTotalDash } from './phoneMoney.js'

describe('phone rupee formats', () => {
  it('totals use Cr / L / K', () => {
    expect(rsTotal(18600000)).toBe('₹1.86 Cr')
    expect(rsTotal(1240000)).toBe('₹12.4 L')
    expect(rsTotal(4200)).toBe('₹4.2 K')
    expect(rsTotal(840)).toBe('₹840')
    expect(rsTotal(-1240000)).toBe('−₹12.4 L')
    expect(rsTotal(null)).toBe('₹0')
  })
  it('per-unit values are whole rupees with Indian grouping', () => {
    expect(rsUnit(1245.4)).toBe('₹1,245')
    expect(rsUnit(15250.6)).toBe('₹15,251')
    expect(rsUnit(58.23)).toBe('₹58')
    expect(rsUnit(-0.2)).toBe('₹0')
    expect(rsUnit(undefined)).toBe('₹0')
  })
  it('rsTotalDash shows a dash for zero / missing', () => {
    expect(rsTotalDash(0)).toBe('—')
    expect(rsTotalDash(1240000)).toBe('₹12.4 L')
  })
})
