import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { hasWeeklyReviewAccess, hasOverviewAccess, selectAllKeys, WEEKLY_REVIEW_KEY, PERMISSION_TREE } from '../permissionTree.js'
import { requirementFor, isAllowed, WEEKLY_REVIEW_KEY as API_KEY } from '../../api/_permissionMap.js'
import { buildModel, statusVs, paceCalc, weightedCm2, chipOf, addDays } from './weeklyReviewLib.js'
import targets from './weeklyReviewTargets.json'

describe('Weekly review access', () => {
  it('admin yes; overview alone no; null no; explicit key yes', () => {
    expect(hasWeeklyReviewAccess({ isAdmin: true, tabs: [] })).toBe(true)
    expect(hasWeeklyReviewAccess({ isAdmin: false, tabs: ['overview'] })).toBe(false)
    expect(hasWeeklyReviewAccess({ isAdmin: false, tabs: null })).toBe(false)
    expect(hasWeeklyReviewAccess({ isAdmin: false, tabs: ['overview:weekly-review'] })).toBe(true)
    expect(hasWeeklyReviewAccess()).toBe(false)
  })
  it('Select all on Overview does not grant it; Overview access is independent', () => {
    const ov = PERMISSION_TREE.find(n => n.key === 'overview')
    expect(selectAllKeys(ov)).toEqual(['overview'])
    expect(hasOverviewAccess(['overview:weekly-review'])).toBe(false)
    expect(hasOverviewAccess(null)).toBe(true)
  })
  it('API copy of the key matches; /weekly-review.json needs the key or admin', () => {
    expect(API_KEY).toBe(WEEKLY_REVIEW_KEY)
    const { specs } = requirementFor('/weekly-review.json')
    expect(isAllowed(specs, { admin: false, tabs: ['overview'] })).toBe(false)
    expect(isAllowed(specs, { admin: false, tabs: ['sales:all'] })).toBe(false)
    expect(isAllowed(specs, { admin: false, tabs: [WEEKLY_REVIEW_KEY] })).toBe(true)
    expect(isAllowed(specs, { admin: true, tabs: [] })).toBe(true)
  })
})

const file = JSON.parse(readFileSync(new URL('../../public/weekly-review.json', import.meta.url), 'utf8'))
const week = file.reviewWeek?.start || file.weeks[file.weeks.length - 1].start

describe('weeklyReviewLib', () => {
  it('status rules', () => {
    expect(statusVs(100, 100, true)).toBe('on')
    expect(statusVs(96, 100, true)).toBe('watch')
    expect(statusVs(50, 100, true)).toBe('off')
    expect(statusVs(5, 5, false)).toBe('on')
    expect(statusVs(null, 5, true)).toBeNull()
  })
  it('pace and weighted CM2', () => {
    const p = paceCalc(310, 15, 31, 620)
    expect(p).toBeTruthy()
    expect(weightedCm2([{ net: 100, cm2: 10 }, { net: 100, cm2: 0 }]).pct).toBeCloseTo(5, 5)
    expect(chipOf(null, 'x')).toBeNull()
  })
  it('builds a model from the real file: 7 tiles at most, P&L channels, warehouses (No AWB last, no OOS)', () => {
    const m = buildModel({ file, weekStart: week, targets, mtd: null })
    expect(m.tiles.length).toBeLessThanOrEqual(7)
    expect(m.channels.pnl.length).toBeLessThanOrEqual(7)
    if (m.warehouses?.rows?.length > 1) {
      const names = m.warehouses.rows.map(r => r.name || r.label)
      expect(String(names[names.length - 1])).toMatch(/No AWB/i)
    }
    expect(JSON.stringify(m.warehouses || {})).not.toMatch(/oos/i)
    expect(m.trend.length).toBeLessThanOrEqual(8)
  })
  it('hides null items instead of showing placeholders', () => {
    const f = JSON.parse(JSON.stringify(file))
    for (const w of f.weeks) { w.ads = null; w.customers = null }
    const m = buildModel({ file: f, weekStart: week, targets, mtd: null })
    expect(JSON.stringify(m)).not.toMatch(/coming soon/i)
    expect(m.tiles.find(t => /ROAS/i.test(t.label || t.name || ''))).toBeUndefined()
  })
  it('no target → no status on the tile', () => {
    const m = buildModel({ file, weekStart: week, targets: {}, mtd: null })
    for (const t of m.tiles) expect(t.status == null).toBe(true)
  })
  it('addDays', () => { expect(addDays('2026-12-30', 3)).toBe('2027-01-02') })
})
