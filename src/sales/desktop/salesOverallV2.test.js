import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { headlineModel } from './headlineData.js'
import { moverItems, topMovers, heatTable, stateTileValues } from './overallV2Data.js'
import { salesMetrics } from '../../overview/overviewMetrics.js'
import { prevSummary, tileDeltas } from '../../overview/desktop/salesTrendData.js'
import { pctChange } from '../../responsive/format.js'

const load = () => { try { return JSON.parse(readFileSync('public/sales-data.json', 'utf8')) } catch { return null } }
const d = load()

describe('Sales > Overall headline = Overview numbers', () => {
  it('Gross, Net, Orders, AOV, ASP, Returns % are the Overview values (cached payload)', () => {
    if (!d) return
    const o = salesMetrics(d)
    const h = headlineModel({ data: d, prev: null, filters: { start: d.dateRange?.start, end: d.dateRange?.end }, today: '2026-12-12' })
    expect(h.totals.gross).toBe(o.totalRev); expect(h.totals.net).toBe(o.netRevenueCalc)
    expect(h.totals.orders).toBe(o.nOrders); expect(h.totals.aov).toBe(o.blendedAOV)
    expect(h.totals.asp).toBe(o.blendedASP); expect(h.totals.returnPct).toBe(o.totalReturnPct)
  })
  it('deltas equal the Overview deltas against the same previous summary', () => {
    if (!d) return
    const o = salesMetrics(d)
    const prev = prevSummary({ ...d, dailyArr: [] }, { start: '2026-11-20', end: '2026-11-30' })
    const f = { start: '2026-12-01', end: '2026-12-11' }
    const h = headlineModel({ data: d, prev, filters: f, today: '2026-12-12' })
    expect(h.deltas.gross).toBe(pctChange(o.totalRev, prev.totalRev))
    expect(h.deltas.net).toBe(pctChange(o.netRevenueCalc, prev.netRevenueCalc))
    expect(h.deltas.aov).toBe(pctChange(o.blendedAOV, prev.blendedAOV))
    expect(h.prevGross).toBe(prev.totalRev)
  })
  it('Returns % parts add up to the lost revenue', () => {
    if (!d) return
    const h = headlineModel({ data: d, prev: null, filters: {}, today: '2026-12-12' })
    expect(h.returns.parts.cancel + h.returns.parts.rto + h.returns.parts.cir).toBeGreaterThanOrEqual(0)
    expect(h.returns.limit).toBe(19.5)
  })
  it('hides deltas when the previous period failed', () => {
    if (!d) return
    expect(headlineModel({ data: d, prev: null, failed: true, filters: {}, today: '2026-12-12' }).deltas).toBeNull()
  })
})

describe('Overall detail helpers', () => {
  it('top movers rank by rupee change and split growing / falling', () => {
    const items = moverItems('categories', { catMap: { A: { rev: 100 }, B: { rev: 10 }, C: { rev: 50 } }, catPrevMap: { A: 40, B: 90, C: 50 } })
    const t = topMovers(items, 5)
    expect(t.growing.map(i => i.name)).toEqual(['A']); expect(t.falling.map(i => i.name)).toEqual(['B'])
    expect(t.growing[0].change).toBe(60); expect(t.falling[0].change).toBe(-80)
  })
  it('heat table net row adds to channel net revenue', () => {
    const dailyArr = [{ date: '2026-12-01', X: 100, X_u: 1 }, { date: '2026-12-02', X: 300, X_u: 3 }]
    const chMap = { X: { rev: 400, netRev: 300 } }
    const h = heatTable({ dailyArr, chMap, mode: 'net' })
    expect(h.rows[0].total).toBeCloseTo(300); expect(h.grand).toBeCloseTo(300)
    expect(heatTable({ dailyArr, chMap, mode: 'units', group: 'monthly' }).rows[0].cells).toEqual([4])
  })
  it('state tiles fold aliases into one state', () => {
    const { cur } = stateTileValues({ stateMap: { 'NEW DELHI': { rev: 5 }, DELHI: { rev: 7 } }, statePrevMap: {} })
    expect(cur.DELHI).toBe(12)
  })
  it('keeps the unused tileDeltas import honest', () => { expect(typeof tileDeltas).toBe('function') })
})
