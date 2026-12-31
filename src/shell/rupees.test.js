import { describe, it, expect } from 'vitest'
import { rsTotal, rsUnit, rsTotalCol, totalUnit } from './rupees.js'
import { fmt, fmtUnit } from '../utils.js'

describe('number rule: totals in Cr / L / K, per-unit in whole rupees', () => {
  it('totals', () => {
    expect(rsTotal(124000)).toBe('₹1.2\u202fL')
    expect(rsTotal(1240000)).toBe('₹12.4\u202fL')
    expect(rsTotal(18600000)).toBe('₹1.86\u202fCr')
    expect(rsTotal(45200)).toBe('₹45.2\u202fK')
    expect(rsTotal(840)).toBe('₹840')
    expect(rsTotal(-1240000)).toBe('−₹12.4\u202fL')
    expect(rsTotal(null)).toBe('—')
  })
  it('per-unit values are whole rupees, never L / K', () => {
    expect(rsUnit(1245.4)).toBe('₹1,245')
    expect(rsUnit(125000)).toBe('₹1,25,000')
    expect(fmtUnit(1245.6)).toBe('₹1,246')
    expect(fmtUnit(null)).toBe('₹0')
    expect(rsUnit(null)).toBe('—')
  })
  it('each total in a column picks its own unit', () => {
    const vals = [314300000, 1490000, 45000, 840, 0, -320000]
    expect(totalUnit(vals)).toBe('Cr')
    expect(vals.map(rsTotalCol(vals))).toEqual(['₹31.43 Cr', '₹14.9 L', '₹45.0 K', '₹840', '₹0', '−₹3.2 L'])
    expect(rsTotalCol([1])(null)).toBe('—')
    expect(rsTotalCol([1], { dash: '' })(undefined)).toBe('')
  })
  it('the shared fmt() stays the totals format', () => {
    expect(fmt(-1240000)).toBe('−₹12.4\u202fL')
    expect(fmt(1240000)).toBe('₹12.4\u202fL')
  })
})
