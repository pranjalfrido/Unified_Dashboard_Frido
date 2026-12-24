import { describe, it, expect } from 'vitest'
import { bridgeSteps, bridgeBars, roomForAds, comparisonTotals, chartRowsOf } from './pnlV2Data.js'

describe('bridge', () => {
  const kpi = { cogs: 40, cogsPct: 40, gm: 60, gmPct: 60, snd: 10, sndPct: 10, cm1: 50, cm1Pct: 50, spend: 20, spendPct: 20, cm2: 30, cm2Pct: 30 }
  it('adds up gross = returns + gst + net', () => {
    const s = bridgeSteps({ gross: 150, returnRev: 20, net: 100, kpi, prev: null, flags: { showMarketing: true } })
    expect(s.slice(0, 4).map(x => x.key)).toEqual(['gross', 'returns', 'gst', 'net'])
    expect(s[0].value + s[1].value + s[2].value).toBe(s[3].value)
    expect(s.map(x => x.key)).toContain('cm2')
  })
  it('drops steps without a source and labels allocated marketing', () => {
    const s = bridgeSteps({ gross: 100, returnRev: 10, net: 80, kpi: { ...kpi, cm1: null }, flags: { showMarketing: true, spendAllocated: true, creditNotes: true } })
    expect(s.find(x => x.key === 'cm1')).toBeUndefined()
    expect(s.find(x => x.key === 'spend').label).toBe('Marketing (allocated)')
    expect(s.find(x => x.key === 'returns').label).toBe('Credit notes')
  })
  it('costs hang from the previous level', () => {
    const b = bridgeBars([{ kind: 'total', value: 100 }, { kind: 'cost', value: -30 }, { kind: 'total', value: 70 }])
    expect([b[1].from, b[1].to]).toEqual([100, 70])
  })
})
describe('room for ads', () => {
  it('headroom = roas / breakeven - 1', () => {
    const r = roomForAds({ roas: 4, spend: 10, cm1: 50, cm1ExcRev: 200 })
    expect(r.breakeven).toBe(4); expect(r.headroom).toBeCloseTo(0)
  })
  it('falls back to cm1 vs bar without ads, none without data', () => {
    expect(roomForAds({ cm1Pct: 35, cm1Bar: 30 }).mode).toBe('cm1')
    expect(roomForAds({}).mode).toBe('none')
  })
})
describe('totals + chart', () => {
  it('adds only channels that have the figure; allocated spend is not ad spend', () => {
    const t = comparisonTotals([{ gross: 10, net: 8, kpi: { cm1: 2, cm1NetCovered: 8, spend: 1 } }, { gross: 5, net: 4, kpi: { cm1: null, spend: 3 }, allocated: true }])
    expect(t.gross).toBe(15); expect(t.cm1.n).toBe(1); expect(t.spend.value).toBe(1)
  })
  it('net per day sums to the tab net', () => {
    const rows = chartRowsOf({ daily: [{ date: '2026-12-01', rev: 10, excRev: 5 }, { date: '2026-12-01', rev: 0, excRev: 0 }, { date: '2026-12-02', rev: 20, excRev: 15 }], prevDaily: null, net: 40 })
    expect(rows.length).toBe(2); expect(rows.reduce((s, r) => s + r.net, 0)).toBeCloseTo(40)
  })
})
