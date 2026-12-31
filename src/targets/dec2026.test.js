import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { cardState, targetFor, monthBounds } from './targetModel.js'
import { yearPlan, yearTitles } from './planModel.js'

const f = JSON.parse(readFileSync(new URL('../../api/data/targets/net_revenue_2027.json', import.meta.url), 'utf8'))

describe('December 2026 net target', () => {
  it('is ₹54.17 Cr in the same file, on the net definition', () => {
    expect(f.months['2026-12']).toBe(541700000); expect(targetFor(f, '2026-12')).toBe(541700000)
    expect(f.notes).toMatch(/netRevenueCalc/); expect(f.notes).toMatch(/2026-12/)
  })
  it('card state A for 1–26 Dec (today 27 Dec) and 1–25 Dec (today 26 Dec)', () => {
    expect(cardState({ start: '2026-12-01', end: '2026-12-26', today: '2026-12-27', targets: f })).toMatchObject({ state: 'A', ym: '2026-12', target: 541700000 })
    expect(cardState({ start: '2026-12-01', end: '2026-12-25', today: '2026-12-26', targets: f }).state).toBe('A')
  })
  it('card state B for the whole of December once it is over', () => {
    expect(cardState({ start: '2026-12-01', end: '2026-12-31', today: '2027-01-02', targets: f })).toMatchObject({ state: 'B', ym: '2026-12', target: 541700000 })
  })
  it('November 2026 still has no target (state D)', () => {
    expect(cardState({ start: '2026-11-01', end: '2026-11-25', today: '2026-11-26', targets: f }).state).toBe('D')
  })
  it('the plan bars: 2027 stays "Full year" with 12 bars; Dec 2026 shows the next 12 months', () => {
    const y27 = yearPlan(f, '2027-01'); expect(y27).toHaveLength(12); expect(y27[0].ym).toBe('2027-01')
    expect(yearTitles(y27, '2027-01')).toEqual({ title: 'The 2027 plan', total: 'Full year' })
    const y26 = yearPlan(f, '2026-12'); expect(y26).toHaveLength(12); expect(y26[0].ym).toBe('2026-12'); expect(y26[11].ym).toBe('2027-11')
    expect(yearTitles(y26, '2026-12')).toEqual({ title: 'The next 12 months', total: 'Next 12 months' })
  })
  it('Dec has 31 days: ₹54.17 Cr is about ₹1.75 Cr a day', () => { expect(f.months['2026-12'] / monthBounds('2026-12').dim / 1e7).toBeCloseTo(1.7474, 3) })
})
