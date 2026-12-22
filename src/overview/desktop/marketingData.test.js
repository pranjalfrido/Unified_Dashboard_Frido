import { describe, it, expect } from 'vitest'
import { marketingData, customersData } from './marketingData.js'
import { splitLegacyIntl } from '../../intlSplit.js'

describe('marketingData', () => {
  const ads = { totals: [{ platform: 'Meta', spend: 800 }, { platform: 'Google', spend: 100 }, { platform: 'Amazon', spend: 300 }, { platform: 'Zepto', spend: 0 }], prevTotals: { Meta: { spend: 700 }, Google: { spend: 100 }, Amazon: { spend: 400 } } }
  const chMap = { Shopify: { excRev: 2700 }, Amazon: { excRev: 1500 }, CRED: { excRev: 300 } }
  it('rows add up to total spend (incl. CRED extra); ROAS = ex-GST channel sales ÷ spend', () => {
    const m = marketingData({ ads, chMap, cred: { additionalSpend: 100 }, custKpis: { cac: 600 }, custPrev: { cac: 500 } })
    expect(m.spend).toBe(1300); expect(m.rowsSpend).toBe(1300)
    expect(m.rows.map(r => r.name)).toEqual(['D2C (Meta + Google)', 'Amazon', 'CRED'])
    expect(m.roas).toBeCloseTo((2700 + 1500 + 300) / 1300); expect(m.rows[0].roas).toBeCloseTo(3); expect(m.rows[1].roas).toBeCloseTo(5)
    expect(m.cacDelta).toBeCloseTo(20); expect(m.rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(100)
  })
  it('ad spend % of sales = spend ÷ ex-GST channel sales (1 / ROAS), change in points vs previous period', () => {
    const prevChMap = { Shopify: { excRev: 2000 }, Amazon: { excRev: 1000 } }
    const m = marketingData({ ads, chMap, prevChMap, cred: { additionalSpend: 100 } })
    expect(m.spendPct).toBeCloseTo(100 / m.roas, 6)
    expect(m.spendPctDelta).toBeCloseTo(m.spendPct - 100 * m.prevSpend / 3000, 6)
    expect(marketingData({ ads, chMap }).spendPctDelta).toBeNull()
  })
  it('real payload equals the Ads page "All" formulas (App.jsx AdsTab): spend, ROAS and D2C ROAS', async () => {
    const fs = await import('node:fs'); let d; try { d = splitLegacyIntl(JSON.parse(fs.readFileSync('public/sales-data.json', 'utf8'))) } catch { return }
    // AdsTab, selPlatform = null:
    const x = k => d.chMap[k]?.excRev || 0
    const allNetRev = x('Shopify') + x('Amazon') + x('Blinkit') + x('Zepto') + x('Instamart') + x('Myntra') + x('Flipkart') + x('CRED')
    const totalSpend = d.ads.totals.reduce((s, t) => s + t.spend, 0) + (d.cred?.additionalSpend || 0)
    const m = marketingData(d)
    expect(m.spend).toBeCloseTo(totalSpend, 4); expect(m.roas).toBeCloseTo(allNetRev / totalSpend, 6); expect(m.rowsSpend).toBeCloseTo(totalSpend, 4)
    const mg = d.ads.totals.filter(t => t.platform === 'Meta' || t.platform === 'Google').reduce((s, t) => s + t.spend, 0)
    expect(m.rows.find(r => r.key === 'D2C').roas).toBeCloseTo(x('Shopify') / mg, 6)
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
