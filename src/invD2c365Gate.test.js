import { describe, it, expect } from 'vitest'
import { shouldRunD2c365, D2C365_SQL } from '../scripts/inv-d2c365.mjs'

const NOW = Date.parse('2026-12-21T21:10:00Z')
const ago = h => new Date(NOW - h * 3600000).toISOString()

describe('12-month D2C units gate (nightly only)', () => {
  it('hourly run with a fresh stamp carries forward', () => {
    expect(shouldRunD2c365({ nightly: false, prevAsOf: ago(1), now: NOW }).run).toBe(false)
    expect(shouldRunD2c365({ nightly: false, prevAsOf: ago(30), now: NOW }).run).toBe(false)
  })
  it('hourly run without any previous value waits for the nightly window', () => {
    expect(shouldRunD2c365({ nightly: false, prevAsOf: null, now: NOW }).run).toBe(false)
  })
  it('nightly window runs when missing or older than 12 h, not when done earlier the same night', () => {
    expect(shouldRunD2c365({ nightly: true, prevAsOf: null, now: NOW }).run).toBe(true)
    expect(shouldRunD2c365({ nightly: true, prevAsOf: ago(24), now: NOW }).run).toBe(true)
    expect(shouldRunD2c365({ nightly: true, prevAsOf: ago(2), now: NOW }).run).toBe(false)
  })
  it('catch-up after a missed night (over 36 h old)', () => {
    expect(shouldRunD2c365({ nightly: false, prevAsOf: ago(37), now: NOW }).run).toBe(true)
  })
  it('query is D2C only and bounded to 365 days', () => {
    expect(D2C365_SQL).toMatch(/SubChannel IN \('MyFrido', 'Mobility'\)/)
    expect(D2C365_SQL).toMatch(/INTERVAL 365 DAY/)
  })
})
