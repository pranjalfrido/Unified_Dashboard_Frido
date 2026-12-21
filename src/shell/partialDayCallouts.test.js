import { describe, it, expect } from 'vitest'
import { latestIsToday } from '../customer/supportModel.js'
import { momentum3 } from '../inventory/desktop/sales/salesInsights.js'
import { istYesterdayStr } from './partialDay.js'

describe('Support opens on the last complete day', () => {
  it('default day is yesterday in IST, and today is flagged partial', () => {
    const now = new Date('2026-12-12T04:30:00Z') // 10:00 IST on 12 Dec (the fake clock)
    expect(istYesterdayStr(now)).toBe('2026-12-11')
    expect(latestIsToday('day', '2026-12-12', now)).toBe(true)
    expect(latestIsToday('day', '2026-12-11', now)).toBe(false)
    expect(latestIsToday('week', '2026-12-12', now)).toBe(false)
  })
})
describe('Inventory momentum leaves out the partial day', () => {
  const d = (date, qty) => ({ date, qty })
  it('ignores today', () => {
    const rows = [d('2026-12-06', 10), d('2026-12-07', 10), d('2026-12-08', 10), d('2026-12-09', 20), d('2026-12-10', 20), d('2026-12-11', 20), d('2026-12-12', 1)]
    const m = momentum3(rows, '2026-12-12')
    expect(m.last).toBe(60)
    expect(momentum3(rows, '2026-12-20').last).toBe(41)
  })
})
