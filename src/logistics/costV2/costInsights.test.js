import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { makeDedupe, percentile, ftlRateLines, ftlSpreadLines, ovFtlLines, ovChange, overviewLines, upTo, driftOf, driftLines, tplSiteLines, tplTrendLines, trendLines, ftlTrendLines, tplWhTrendLines } from './costInsights.js'
import { CostHeadline } from './CostV2Bits.jsx'

describe('cost insights: quality rules', () => {
  it('percentile interpolates', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3)
    expect(percentile([10, 20], 0.1)).toBeCloseTo(11)
    expect(percentile([], 0.5)).toBeNull()
  })
  it('dedupe drops identical text and repeated topics, keeps the first', () => {
    const dd = makeDedupe()
    expect(dd([{ kind: 'watch', text: 'A is big.' }, { kind: 'good', text: 'B', topic: 't1' }])).toHaveLength(2)
    expect(dd([{ kind: 'watch', text: 'a  is big.' }, { kind: 'good', text: 'B again', topic: 't1' }, { kind: 'good', text: 'C' }])).toEqual([{ kind: 'good', text: 'C' }])
  })
  it('rate line compares carriers only on the same vehicle type', () => {
    const rows = [
      { vehicle: '32FT', transporter: 'A', trips: 10, cost: 300000 },
      { vehicle: '14FT', transporter: 'B', trips: 10, cost: 100000 },
    ]
    expect(ftlRateLines(rows)).toEqual([])
    const l = ftlRateLines([...rows, { vehicle: '32FT', transporter: 'B', trips: 10, cost: 200000 }])
    expect(l).toHaveLength(1)
    expect(l[0].text).toMatch(/32FT/)
    expect(ftlRateLines([{ vehicle: 'Not specified', transporter: 'A', trips: 9, cost: 9 }, { vehicle: 'Not specified', transporter: 'B', trips: 9, cost: 90 }])).toEqual([])
  })
  it('rate consistency quotes rupees, never a % spread, and needs 5+ trips', () => {
    const l = ftlSpreadLines([{ lane: 'Pune → Pune', vehicle: '32FT', trips: 6, p10: 10000, p90: 21000 }, { lane: 'X → Y', vehicle: '20FT', trips: 3, p10: 1, p90: 9 }])
    expect(l[0].text).toContain('₹10,000 to ₹21,000')
    expect(l.map(x => x.text).join(' ')).not.toMatch(/\+\d+%/)
    expect(ftlSpreadLines([{ lane: 'X → Y', vehicle: '20FT', trips: 4, p10: 1, p90: 9 }])).toEqual([])
  })
  it('overview FTL line uses a same-vehicle pair, not carrier averages', () => {
    const rows = [{ key: 'A', cost: 100, trips: 10, share: 70, avgCost: 10 }]
    const t = ovFtlLines(rows, [{ vehicle: '32FT', transporter: 'A', trips: 6, cost: 600 }, { vehicle: '32FT', transporter: 'B', trips: 6, cost: 300 }]).map(x => x.text).join(' ')
    expect(t).toMatch(/On 32FT trips/)
  })

  it('Overview: headline badge % and callout % come from one figure and match (Oct and Sep)', () => {
    const months = [
      { raw: '2026-08', month: 'Aug 2026', total: 42000000 },
      { raw: '2026-09', month: 'Sep 2026', total: 42401552 },
      { raw: '2026-10', month: 'Oct 2026', total: 41003539 },
    ]
    for (const [cur, prevIx, total] of [['2026-10', 1, 41003563], ['2026-09', 0, 42401791]]) {
      const chg = ovChange(total, months[prevIx])
      const chip = renderToStaticMarkup(createElement(CostHeadline, { eyebrow: 'Total logistics cost', value: 'x', delta: { pct: chg.pct, up: chg.pct > 0, good: chg.pct <= 0, note: 'vs ' + chg.prev }, parts: [], kpis: [], chart: { rows: months, series: [], mode: 'stack', fmtVal: v => v } }))
      const badge = chip.match(/([\d.]+)% vs /)[1]
      const call = overviewLines({ total, b2cCost: total, b2bCost: 0, tplCost: 0 }, chg).map(l => l.text).join(' ').match(/(?:down|up) ([\d.]+)% on/)[1]
      expect(call, cur).toBe(badge)
    }
  })
  it('trend callouts describe the selected month against the month before it', () => {
    const rows = [
      { raw: '2026-08', month: 'Aug 2026', billed: 100, perTrip: 10 },
      { raw: '2026-09', month: 'Sep 2026', billed: 120, perTrip: 10 },
      { raw: '2026-10', month: 'Oct 2026', billed: 300, perTrip: 10 },
    ]
    const l = ftlTrendLines(upTo(rows, 'raw', '2026-09', 6)).map(x => x.text).join(' ')
    expect(l).toMatch(/Sep 2026 spend is up 20\.0% on Aug 2026/)
    expect(l).not.toMatch(/Oct 2026/)
    expect(upTo(rows, 'raw', null)).toHaveLength(3)
  })
  it('drift starts at the first month with 100+ shipments (rows are pre-filtered by the page) and no line quotes more than 300%', () => {
    expect(driftLines([{ courier: 'X', first: 1, last: 5, months: 3, drift: 400 }]).map(x => x.text).join(' ')).toMatch(/Data check/)
    expect(driftLines([{ courier: 'X', first: 1, last: 5, months: 3, drift: 400 }]).map(x => x.text).join(' ')).not.toMatch(/\d{3}\.\d%/)
    const t = tplTrendLines([{ month: 'A', cost: 1, per_ship: 1 }, { month: 'B', cost: 10, per_ship: 10 }]).map(x => x.text).join(' ')
    expect(t).toMatch(/Data check/)
    expect(trendLines([{ month: 'A', cost: 10, avgCost: 1 }, { month: 'B', cost: 9, avgCost: 9 }]).map(x => x.text).join(' ')).toMatch(/Data check/)
    expect(tplWhTrendLines([{ month: 'A', S: 1 }, { month: 'B', S: 100 }], ['S']).map(x => x.text).join(' ')).toMatch(/Data check/)
  })
  it('3PL sites under 1,000 units get no per-unit line, only a data check', () => {
    const sites = [{ key: 'A', cost: 100000, shipments: 5000 }, { key: 'B', cost: 90000, shipments: 6000 }, { key: 'C', cost: 50000, shipments: 40 }]
    const t = tplSiteLines(sites).map(x => x.text).join(' ')
    expect(t).not.toMatch(/C /)
    expect(t).toMatch(/Data check: 1 site has incomplete unit counts/)
  })
  it('drift skips a first month with under 100 shipments and starts at the first with 100+', () => {
    const pts = [{ m: '2026-04', n: 12, cpk: 10 }, { m: '2026-05', n: 150, cpk: 40 }, { m: '2026-06', n: 200, cpk: 44 }]
    const d = driftOf('X', pts)
    expect(d.first).toBe(40)
    expect(d.months).toBe(2)
    expect(driftOf('X', [{ m: '2026-04', n: 12, cpk: 10 }, { m: '2026-05', n: 90, cpk: 40 }])).toBeNull()
    expect(driftOf('X', [{ m: '2026-04', n: 500, cpk: 10 }])).toBeNull()
  })
})
