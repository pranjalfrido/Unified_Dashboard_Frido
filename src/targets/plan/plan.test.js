import { describe, it, expect } from 'vitest'
import { burnUpGeometry, bridgeAxis, verdict, peakMonths } from './geometry.js'
import { rs, leverLine } from './format.js'
import { planCsv } from './planCsv.js'

const plan = { closed: false, label: 'January', dim: 31, daily: [{ net: 10 }, { net: 20 }, { net: 30 }], proj: { target: 310, projected: 186, sofar: 60, gap: 124, pct: 60, k: 3 }, channels: [{ label: 'Amazon', target: 100, projected: 80, pct: 80, gap: 20 }], levers: [{ label: 'Push', owner: 'Marketing', value: 5 }], otherValue: 2, products: [] }
describe('plan helpers', () => {
  it('burn-up: cumulative actual, pace ends at projection, needed path ends at target', () => {
    const g = burnUpGeometry(plan)
    expect(g.actual.map(p => p.y)).toEqual([0, 10, 30, 60]); expect(g.pace[1]).toEqual({ x: 31, y: 186 }); expect(g.need[1]).toEqual({ x: 31, y: 310 }); expect(g.ymax).toBeGreaterThan(310)
    expect(burnUpGeometry({ ...plan, closed: true }).pace).toBeNull()
  })
  it('bridge axis starts near the lowest value, not at zero', () => {
    const steps = [{ kind: 'start', value: 48.05e7 }, { kind: 'lever', from: 48.05e7, value: 0.95e7 }, { kind: 'open', from: 50e7, value: 1.3e7 }, { kind: 'end', value: 51.31e7 }]
    const a = bridgeAxis(steps, 51.31e7); expect(a.lo).toBeGreaterThan(40e7); expect(a.lo).toBeLessThan(48.05e7); expect(a.hi).toBeGreaterThan(51.31e7)
  })
  it('formats and verdict', () => {
    expect(rs(480500000)).toBe('₹48.05 Cr'); expect(rs(325000)).toBe('₹3.3 L'); expect(rs(4200)).toBe('₹4.2 K'); expect(rs(null)).toBe('–')
    expect(verdict(plan)).toContain('short'); expect(verdict({ ...plan, closed: true, proj: { ...plan.proj, gap: -5 } })).toContain('above')
    expect(peakMonths([{ label: 'A', value: 1 }, { label: 'B', value: 3 }, { label: 'C', value: 2 }])).toEqual(['B', 'C'])
    expect(leverLine({ id: 'recovery', items: [] })).toMatch(/target/)
  })
  it('csv has channels and levers, escapes commas', () => { const t = planCsv({ ...plan, ym: '2027-01', channels: [{ label: 'A, B', target: 1, projected: 1, pct: 1, gap: 0 }] }); expect(t).toContain('"A, B"'); expect(t).toContain("Other teams' levers") })
})
