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
  it('one unit per column', () => {
    const vals = [18600000, 4500000, 45000, 0]
    expect(totalUnit(vals)).toBe('Cr')
    expect(vals.map(rsTotalCol(vals))).toEqual(['₹1.86\u202fCr', '₹0.45\u202fCr', '₹0.00\u202fCr', '₹0.00\u202fCr'])
    expect(rsTotalCol([980000, 45000])(45000)).toBe('₹0.5\u202fL')
    expect(rsTotalCol([800, 40])(40)).toBe('₹40')
  })
  it('the shared fmt() stays the totals format', () => {
    expect(fmt(-1240000)).toBe('−₹12.4\u202fL')
    expect(fmt(1240000)).toBe('₹12.4\u202fL')
  })
})
