import { describe, it, expect } from 'vitest'
import { pickPnlRow, netRevenueOf } from './pnlUtils.js'
import { buildFinancialRows } from './financialRows.js'

// Regression: P&L ASP showed ₹0 for every non-Offline product. PnLPage's pick() defaulted grossUnits
// to 0, and netRevenueOf() null-checks grossUnits (so an Offline credit-note-only row keeps a real 0),
// so the 0 stuck and financialRows' asp = gross / grossUnits fell to 0.
const rowsFor = subCatData => buildFinancialRows({ subCatData, skuData: {}, adSpendMap: {}, sndBySku: {}, mobilityNetBySubCat: {}, netScale: 1, cogsMonthlyMap: {}, startDate: '2026-12-01', endDate: '2026-12-31' }).allRows
const byProduct = rows => Object.fromEntries(rows.map(r => [r.sc, r]))

describe('P&L ASP (gross ÷ sold units)', () => {
  it('pickPnlRow leaves grossUnits out when the row has none', () => {
    const p = pickPnlRow({ rev: 50000, excRev: 45000, units: 100 })
    expect('grossUnits' in p).toBe(false)
    expect(netRevenueOf(p).grossUnits).toBe(100)
  })

  it('non-Offline rows (D2C/Amazon style: units, no grossUnits) get ASP = gross ÷ units', () => {
    const rows = byProduct(rowsFor({
      Foot: { 'Heel Pad': pickPnlRow({ rev: 100000, excRev: 90000, units: 200, returnRev: 5000 }) },
      Ortho: { Belt: pickPnlRow({ rev: 80000, excRev: 72000, aspUnits: 50 }) },
    }))
    expect(rows['Heel Pad'].asp).toBeCloseTo(500)
    expect(rows.Belt.asp).toBeCloseTo(1600)
  })

  it('Offline rows keep ASP on gross (Sales-only) units, and a credit-note-only row keeps a real 0', () => {
    const rows = byProduct(rowsFor({
      Chairs: {
        Ergo: pickPnlRow({ rev: 120000, excRev: 100000, units: 100, grossUnits: 120 }),
        CNOnly: pickPnlRow({ rev: 0, excRev: 0, units: -3, grossUnits: 0 }),
      },
    }))
    expect(rows.Ergo.grossUnits).toBe(120)
    expect(rows.Ergo.asp).toBeCloseTo(1000)
    expect(rows.CNOnly.grossUnits).toBe(0)
    expect(rows.CNOnly.asp).toBe(0)
  })
})
