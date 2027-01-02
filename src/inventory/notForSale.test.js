import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isNotForSale, splitStock, stockFigures, sellableRows, notForSaleText } from './notForSale.js'

const d = JSON.parse(readFileSync(new URL('../../public/inv-data.json', import.meta.url), 'utf8'))

describe('not for sale', () => {
  it('matches spare parts and spare covers only', () => {
    expect(isNotForSale({ category: 'Sparepart (Chair & Mobility)' })).toBe(true)
    expect(isNotForSale({ category: 'Covers', subCategory: 'Wedge Cover' })).toBe(true)
    expect(isNotForSale({ category: 'Covers', subCategory: 'Mattress Protector' })).toBe(false)
    expect(isNotForSale({ category: 'Orthotics', subCategory: 'Cast Covers' })).toBe(false)
  })
  it('splits and adds up', () => {
    const skus = [
      { category: 'Pillows', totalInvt: 100, isDead: true, stockStatus: 'Dead / No Sale' },
      { category: 'Sparepart (Chair & Mobility)', totalInvt: 40, isDead: true, stockStatus: 'Dead / No Sale' },
      { category: 'Covers', subCategory: 'Wedge Cover', totalInvt: 10, stockStatus: 'Excess' },
      { category: 'Pillows', totalInvt: 5, stockStatus: 'Excess' },
    ]
    const r = splitStock(skus)
    expect(r.sellable).toMatchObject({ deadUnits: 100, deadSkus: 1, excessUnits: 5, excessSkus: 1, totalUnits: 105 })
    expect(r.notForSale).toMatchObject({ deadUnits: 40, excessUnits: 10, totalUnits: 50 })
    expect(r.all.deadUnits).toBe(r.sellable.deadUnits + r.notForSale.deadUnits)
  })
  it('lists keep sellable rows; text only when there is stock', () => {
    expect(sellableRows([{ category: 'Covers', subCategory: 'Wedge Cover' }, { category: 'Pillows', subCategory: 'X' }])).toHaveLength(1)
    expect(notForSaleText(0)).toBe('')
    expect(notForSaleText(19143)).toBe('Not for sale: 19,143 units')
  })
  it('full set recompute equals the generator definition (skus.isDead / Excess count)', () => {
    const f = stockFigures(d.skus)
    expect(f.totalUnits).toBe(d.summary.totalInvt)
    expect(f.skus).toBe(d.summary.skuCount)
    expect(f.excessSkus).toBe(d.statusBreakdown.find(x => x.status === 'Excess').count)
    expect(f.deadSkus).toBe(d.skus.filter(s => s.isDead).length)
  })
  it('before / after on the shipped file (read only)', () => {
    const r = splitStock(d.skus)
    console.log(JSON.stringify(r))
    expect(r.notForSale.totalUnits).toBeGreaterThan(0)
    expect(r.sellable.deadUnits + r.notForSale.deadUnits).toBe(r.all.deadUnits)
    expect(r.sellable.excessUnits + r.notForSale.excessUnits).toBe(r.all.excessUnits)
    // spare SKUs remain in the file untouched (supply side reads data.skus)
    expect(d.skus.some(isNotForSale)).toBe(true)
  })
})

describe('overview dead tile', () => {
  const d7 = JSON.parse(readFileSync(new URL('../../public/inv-data-7d.json', import.meta.url), 'utf8'))
  it('on the full set the recompute equals the shipped 7d summary; sellable drops the spare stock', async () => {
    const f = stockFigures(d7.skus)
    expect(f.deadUnits).toBe(d7.summary.deadStockUnits)
    expect(f.deadSkus).toBe(d7.summary.deadStockCount)
    const { sellableDead } = await import('../overview/desktop/inventoryData.js')
    const r = sellableDead(d7)
    const s = splitStock(d7.skus)
    console.log('7d', JSON.stringify(s))
    expect(r.units).toBe(s.sellable.deadUnits)
    // sellable + not-for-sale dead stock = the shipped total (strictly less only when spare parts hold dead stock)
    expect(r.units + s.notForSale.deadUnits).toBe(d7.summary.deadStockUnits)
    expect(r.units).toBeLessThanOrEqual(d7.summary.deadStockUnits)
    if (s.notForSale.deadUnits > 0) expect(r.units).toBeLessThan(d7.summary.deadStockUnits)
    expect(r.notForSaleUnits).toBe(s.notForSale.totalUnits)
  })
})
