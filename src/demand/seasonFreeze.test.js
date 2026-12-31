import { describe, it, expect } from 'vitest'
import { pickFrozenSeason, frozenBlock, buildFrozenSeason, applyFrozenBlock, SEASON_FROZEN_KEYS } from '../../scripts/demandPure.mjs'

const blk = (v = 1.1) => ({ seasonality: { Pillows: Array(12).fill(v) }, seasonMonths: { Pillows: 24 }, seasonalityYoY: { Pillows: 1.2 }, seasonalityByProduct: {}, productHistory: {} })
const file = (m = '2026-12') => buildFrozenSeason(m, { all: blk(), Import: blk(1.2) })

describe('r9: seasonal factors frozen monthly', () => {
  it('reuses the frozen factors inside the same month (every day, however the numbers moved)', () => {
    for (const d of ['2026-12', '2026-12']) {
      const p = pickFrozenSeason(file('2026-12'), d)
      expect(p.reuse).toBe(true); expect(p.reason).toBe('same month'); expect(p.blocks.all.seasonality.Pillows[0]).toBe(1.1)
    }
  })
  it('recomputes when the month changes (first run of the new month)', () => {
    const p = pickFrozenSeason(file('2026-12'), '2027-01')
    expect(p.reuse).toBe(false); expect(p.reason).toBe('new month'); expect(p.blocks).toBeNull()
    expect(pickFrozenSeason(file('2026-12'), '2027-12').reuse).toBe(false)   // same month number, other year
  })
  it('--refreeze forces a recompute in the same month', () => {
    const p = pickFrozenSeason(file('2026-12'), '2026-12', { force: true })
    expect(p.reuse).toBe(false); expect(p.reason).toBe('forced')
  })
  it('missing or broken file recomputes; a bad month key is an error', () => {
    expect(pickFrozenSeason(null, '2026-12')).toMatchObject({ reuse: false, reason: 'no frozen file' })
    expect(pickFrozenSeason({ frozenFor: 'x', blocks: {} }, '2026-12')).toMatchObject({ reuse: false, reason: 'bad file' })
    expect(pickFrozenSeason({ frozenFor: '2026-12', blocks: { Import: blk() } }, '2026-12')).toMatchObject({ reuse: false, reason: 'bad file' })
    expect(() => pickFrozenSeason(file(), '2026-13')).toThrow()
  })
  it('block keeps exactly the frozen keys and overlays only them on a live block', () => {
    const live = { ...blk(1.5), yoy: { a: 1 }, trend12ByProduct: { p: 0.2 } }
    const fb = frozenBlock(live)
    expect(Object.keys(fb).sort()).toEqual([...SEASON_FROZEN_KEYS].sort())
    const out = applyFrozenBlock(live, blk(1.1))
    expect(out.seasonality.Pillows[0]).toBe(1.1); expect(out.yoy).toEqual({ a: 1 }); expect(out.trend12ByProduct).toEqual({ p: 0.2 })
    expect(applyFrozenBlock(live, undefined)).toBe(live)   // a source with no frozen block stays live
  })
})
