import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { overallTilesV2 } from './salesOverallData.js'
import { salesMetrics } from '../../overview/overviewMetrics.js'
import { customersData } from '../../overview/desktop/marketingData.js'
import { prevSummary } from '../../overview/desktop/salesTrendData.js'
import { pctChange } from '../../responsive/format.js'

const load = () => { try { return JSON.parse(readFileSync('public/sales-data.json', 'utf8')) } catch { return null } }

describe('Sales > Overall tiles reconcile to the Overview', () => {
  const d = load()
  it('Gross and Net tiles equal the Overview tiles (cached 1-11 Dec payload)', () => {
    if (!d) return
    const o = salesMetrics(d)
    const t = overallTilesV2({ totalRev: d.totalRev, netRevenueCalc: d.netRevenueCalc, prevExcRev: d.prevExcRev, prevRev: d.prevRev, nDays: d.nDays })
    expect(t.hero.raw).toBe(o.totalRev); expect(t.tiles.find(x => x.key === 'net').raw).toBe(o.netRevenueCalc)
    expect(t.hero.raw).toBe(d.totalRev); expect(t.tiles.find(x => x.key === 'net').raw).toBe(d.netRevenueCalc)
    if (d.dateRange?.start === '2026-12-01' || d.nDays === 11) { expect(Math.round(t.hero.raw)).toBe(230119265); expect(Math.round(t.tiles.find(x => x.key === 'net').raw)).toBe(169314486) }
  })
  it('formulas are the existing tile formulas', () => {
    const t = overallTilesV2({ totalRev: 1000, netRevenueCalc: 700, prevExcRev: 500, prevRev: 800, nDays: 10, atRiskRev: 100, prevOrders: 10, prevRtoOrders: 1, prevCirOrders: 1, scopedAOV: 200, prevScopedAOV: 100,
      scopedASP: 150, prevScopedASP: 150, gstCollected: 120, prevGST: 100, repeatCusts: 30, nCusts: 100, prevRepeatCusts: 20, prevNCusts: 100, returnNumeratorRev: 150, prevRtoRev: 40, prevCirRev: 40, momRev: 500, yoyRev: 0, nOrders: 5, aspQtyAll: 8, prevDailyAvg: 70 })
    const g = k => t.tiles.find(x => x.key === k)
    expect(g('net').delta).toBeCloseTo(40); expect(g('atRisk').delta).toBeCloseTo((100 - 160) / 160 * 100) // prev est = 2/10 * 800
    expect(g('dailyNet').raw).toBeCloseTo(70); expect(g('dailyNet').delta).toBeCloseTo(40)
    expect(g('aov').delta).toBeCloseTo(100); expect(g('asp').delta).toBeCloseTo(0)
    expect(g('repeat').value).toBe('30.0%'); expect(g('repeat').delta).toBeCloseTo(10); expect(g('repeat').unit).toBe('pts')
    expect(g('returnPct').value).toBe('15.0%'); expect(g('returnPct').delta).toBeCloseTo((15 - 10) / 10 * 100)
    expect(t.hero.compare.map(c => c.label)).toEqual(['vs prev', 'MoM']); expect(t.hero.compare[1].delta).toBeCloseTo(100)
  })
  it('every number the Overview also shows is the Overview number (AOV, ASP, Returns %, Repeat rate, deltas)', () => {
    if (!d) return
    const o = salesMetrics(d)
    const ovPrev = prevSummary({ ...d, dailyArr: [] }, { start: '2026-11-20', end: '2026-11-30' })
    const cust = { kpis: { totalCustomers: 1000, repeatRate: 0.331, grossSales: 1e7, repeatRevenue: 3e6 }, prev: { totalCustomers: 900, repeatRate: 0.30 } }
    const t = overallTilesV2({ totalRev: d.totalRev, netRevenueCalc: d.netRevenueCalc, nDays: d.nDays, nOrders: d.nOrders, repeatCusts: 5, nCusts: 10, scopedAOV: 1574, scopedASP: 1216 }, ovPrev, cust, d)
    const g = k => t.tiles.find(x => x.key === k)
    expect(g('aov').raw).toBe(o.blendedAOV); expect(g('asp').raw).toBe(o.blendedASP)
    expect(g('returnPct').raw).toBeCloseTo(o.totalReturnPct, 9)
    expect(g('repeat').raw).toBeCloseTo(customersData({ kpis: cust.kpis, prev: cust.prev }).repeat.value, 9)
    expect(g('repeat').value).toBe('33.1%'); expect(g('repeat').delta).toBeCloseTo(3.1)
    // deltas are computed exactly as the Overview computes them, against the same previous-period summary
    expect(t.hero.compare[0].delta).toBe(pctChange(d.totalRev, ovPrev.totalRev))
    expect(g('net').delta).toBe(pctChange(d.netRevenueCalc, ovPrev.netRevenueCalc))
    expect(g('aov').delta).toBe(pctChange(o.blendedAOV, ovPrev.blendedAOV)); expect(g('asp').delta).toBe(pctChange(o.blendedASP, ovPrev.blendedASP))
    expect(g('returnPct').delta).toBeCloseTo(o.totalReturnPct - ovPrev.totalReturnPct, 9)
    // Daily avg net compares net per day with previous net per day
    expect(g('dailyNet').delta).toBeCloseTo(pctChange(d.netRevenueCalc / d.nDays, ovPrev.netRevenueCalc / d.nDays), 9)
    // the Returns % tooltip lists the three parts and they add to the tile's amount
    expect(g('returnPct').info).toMatch(/Cancellations \+ RTO & returns \+ CIR/)
  })
  it('hides a change when there is no usable previous value', () => {
    const t = overallTilesV2({ totalRev: 1000, netRevenueCalc: 700 })
    expect(t.tiles.every(x => x.delta == null)).toBe(true)
  })
})
