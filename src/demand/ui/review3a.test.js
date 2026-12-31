import { describe, it, expect } from 'vitest'
import { plannerCols, rowName, breakdownOf, stockoutRows, supplyDemandRows, reasonText, LEGEND_TEXT, CAL_TITLE, PLANNER_COLS } from './plannerModel.js'
import { skuLabel } from '../format.js'

const row = { sku: 'KNEE-BLK-M', name: 'Knee Brace Black M', subCategory: 'Knee Support', product: 'knee', rate: 2, targetDoi: 60, safetyUnits: 20, backlog: 5, stock: 40, putaway: 0, openPo: 10, orderQtyRaw: 75, orderQty: 80, carton: 20, gapDays: 6, gapLoss: 5000, runsOutDate: '2026-01-05', inboundEta: '2026-01-20', gapBeforeInbound: 6, gapBeforeLoss: 5000 }

describe('naming', () => {
  it('SKU rows are "SKU code · sub-category", never the item-master name', () => {
    expect(rowName(row)).toBe('KNEE-BLK-M · Knee Support')
    expect(rowName(row)).toBe(skuLabel(row))
    expect(rowName(row)).not.toMatch(/Knee Brace|Black/)
  })
})
describe('cost access', () => {
  it('without cost access no cost column is in the list', () => {
    expect(plannerCols(false).map(c => c[0])).not.toContain('cost')
    expect(plannerCols(true).map(c => c[0])).toContain('cost')
    expect(plannerCols(false).length).toBe(PLANNER_COLS.length - 1)
  })
})
describe('breakdown', () => {
  it('has the lines and the final quantity', () => {
    const b = breakdownOf(row)
    expect(b.qty).toBe(80)
    expect(b.lines.length).toBeGreaterThanOrEqual(5)
    expect(b.lines.some(l => l.sign === '-' || l.sign < 0)).toBe(true)
  })
})
describe('stock-out before inbound', () => {
  it('lists SKUs with a gap, biggest loss first', () => {
    const out = stockoutRows([row, { ...row, sku: 'B', gapBeforeLoss: 9000 }, { ...row, sku: 'C', gapBeforeInbound: 0 }], new Map())
    expect(out.map(r => r.sku)).toEqual(['B', 'KNEE-BLK-M'])
  })
})
describe('supply vs demand rows', () => {
  it('uses SKU label and plain reasons', () => {
    const plan = { bySku: { A: { subCategory: 'Cushion' } } }
    const idx = new Map([['A', { inStockDays90: 60 }]])
    const [s] = supplyDemandRows([{ sku: 'A', stock: 0, salesAtRisk30: 10, gapRs: 3 }], 'supply', plan, idx)
    expect(s.label).toBe('A · Cushion')
    expect(s.reason).toBe('Out of stock 30 of 90 days')
    expect(s.lost).toBe(10)
    expect(reasonText('demand')).toBe('In stock but slow')
  })
})
describe('texts', () => {
  it('legend and calendar wording', () => {
    expect(LEGEND_TEXT.class).toMatch(/80%/)
    expect(CAL_TITLE).toBe('Latest safe date to place each PO (run-out date − lead time − safety days), by week')
  })
})
