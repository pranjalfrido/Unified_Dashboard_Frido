import { describe, it, expect } from 'vitest'
import { marketingData, customersData } from './marketingData.js'

const ads = { totals: [{ platform: 'Meta', spend: 800, revenue: 0, roas: 0 }, { platform: 'Google', spend: 100, revenue: 50, roas: 5 }, { platform: 'Amazon', spend: 300, revenue: 1500, roas: 5 }, { platform: 'Zepto', spend: 0, revenue: 0, roas: 0 }],
  prevTotals: { Meta: { spend: 700 }, Google: { spend: 100 }, Amazon: { spend: 400 } } }
describe('marketingData', () => {
  it('rows add up to total spend, Meta + Google merged, zero-spend hidden', () => {
    const m = marketingData({ ads, chMap: { Shopify: { excRev: 2000 }, Amazon: { excRev: 1000 } }, custKpis: { roas: 2.5, cac: 600 }, custPrev: { cac: 500 } })
    expect(m.spend).toBe(1200); expect(m.rowsSpend).toBe(1200)
    expect(m.rows.map(r => r.name)).toEqual(['Meta + Google', 'Amazon'])
    expect(m.rows[0].roas).toBe(2.5); expect(m.rows[1].roas).toBe(5)
    expect(m.rows[0].delta).toBeCloseTo((900 - 800) / 800 * 100); expect(m.roas).toBeCloseTo(3000 / 1200)
    expect(m.cacDelta).toBeCloseTo(20)
    expect(m.rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(100)
  })
  it('real payload: rows == total spend', async () => {
    const fs = await import('node:fs'); let d; try { d = JSON.parse(fs.readFileSync('public/sales-data.json', 'utf8')) } catch { return }
    const m = marketingData(d); expect(m.rowsSpend).toBeCloseTo(m.spend, 0)
  })
})
describe('customersData', () => {
  it('new + repeat revenue == D2C gross; tiles, points for repeat rate, LTV:CAC target', () => {
    const c = customersData({ kpis: { grossSales: 1000, repeatRevenue: 380, totalCustomers: 100, newCustomers: 67, repeatRate: 0.33, totalOrders: 150, ltv12: 2000, ltvCac: 3.7 }, prev: { totalCustomers: 80, newCustomers: 60, repeatRate: 0.30, totalOrders: 100, ltvCac: 3.5 } })
    expect(c.newRev + c.repeatRev).toBe(1000); expect(c.newCust.share).toBe(67); expect(c.repeat.value).toBeCloseTo(33); expect(c.repeat.delta).toBeCloseTo(3)
    expect(c.opc.value).toBe(1.5); expect(c.opc.delta).toBeCloseTo(20); expect(c.ltvCac.ok).toBe(true)
  })
  it('missing data is not loaded', () => { expect(customersData({}).loaded).toBe(false) })
})
