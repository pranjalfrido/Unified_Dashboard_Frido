import { describe, it, expect } from 'vitest'
import { phoneColumns, labelColumn } from './phoneColumns.js'

// 11 Dec 2026: "Yesterday's top products" came back as | # | SKU | Product | Revenue | Units | and the phone showed only
// the rank and the numbers, never the names.
describe('phoneColumns', () => {
  it('uses the first text column as the label when the first column is a rank', () => {
    const headers = ['#', 'SKU', 'Product', 'Revenue', 'Units']
    const numCols = [false, false, false, true, true]
    expect(labelColumn(headers, numCols)).toBe(1)
    expect(phoneColumns(headers, numCols)).toEqual([1, 3, 4])
  })
  it('works for "Rank" and "Sr No" too', () => {
    for (const h of ['Rank', 'Sr No', 'S.No', 'No.']) expect(labelColumn([h, 'Product', 'Revenue'], [false, false, true])).toBe(1)
  })
  it('leaves a normal table (name first) unchanged', () => {
    const headers = ['Product', 'Revenue', 'Units', 'Orders', 'ASP']
    const numCols = [false, true, true, true, true]
    expect(labelColumn(headers, numCols)).toBe(0)
    expect(phoneColumns(headers, numCols)).toEqual([0, 1, 2]) // same as before this change
  })
  it('keeps the rank column when there is no text column to use', () => {
    expect(phoneColumns(['#', 'Revenue', 'Units'], [false, true, true])).toEqual([0, 1, 2])
  })
  it('the connector\'s own column choice still gets the name label', () => {
    expect(phoneColumns(['#', 'Sub-category', 'Excess value', 'Units'], [false, false, true, true], { key: 'Excess value', show: ['Excess value'] })).toEqual([1, 2])
  })
})
