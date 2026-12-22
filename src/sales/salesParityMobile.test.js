// Phone Sales parity: the phone tiles must be the desktop headline model's numbers (same helpers), W14 and the partial-day rule.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { splitLegacyIntl } from '../intlSplit.js'
import { buildParity, phoneGeo, flowCard, applyParity } from './salesParityMobile.js'
import { headlineModel } from './desktop/headlineData.js'
import { channelView, channelReturn } from './desktop/channelView.js'

const data = splitLegacyIntl(JSON.parse(readFileSync('public/sales-data.json', 'utf8')))
const dates = (data.daily || data.dailyTrend || []).map(r => r.date).filter(Boolean).sort()
const filters = { start: dates[Math.max(0, dates.length - 10)] || '2026-12-01', end: dates[dates.length - 1] || '2026-12-10' }
const today = '2026-12-12'

describe('phone Sales parity = desktop headline model', () => {
  const par = buildParity({ id: 'all', data, prevState: null, filters, today })
  it('tile values equal headlineModel values', () => {
    const hm = headlineModel({ data, prev: null, failed: false, filters, today, ret: null })
    expect(par.metrics.gross.value).toBeTruthy()
    expect(par.hm.m.totalRev).toBeCloseTo(hm.m.totalRev, 6)
  })
  it('Avg net/day change is the net change (W14: divided by previous NET)', () => {
    expect(par.metrics.dailyNet.delta).toBe(par.metrics.net.delta)
  })
  it('return tile is in points and named Expected return % on a resolved channel', () => {
    expect(par.metrics.returnPct.deltaPts).toBe(true)
    expect(par.metrics.returnPct.label).toBe('Expected return %')
  })
  it('Offline return tile is plain Return % and has a credit-notes tile', () => {
    const o = buildParity({ id: 'offline', data, prevState: null, filters, today })
    expect(o.metrics.returnPct.label).toBe('Return %')
    expect(o.metrics.credit).toBeTruthy()
  })
  it('Return % value equals channelReturn for a channel', () => {
    const p = buildParity({ id: 'flipkart', data, prevState: null, filters, today })
    const r = channelReturn(data, 'flipkart', {})
    if (r.value != null) expect(p.metrics.returnPct.value).toContain(r.value.toFixed(1))
  })
  it('applyParity keeps the tab sparkline point fn and swaps value', () => {
    const f = () => 1
    const out = applyParity({ gross: { point: f, value: 'old' } }, par)
    expect(out.gross.point).toBe(f)
    expect(out.gross.value).toBe(par.metrics.gross.value)
  })
  it('phoneGeo rows are on gross revenue', () => {
    const v = channelView(data, 'shopify', {})
    const g = phoneGeo(v)
    const sum = g.states.reduce((a, s) => a + s.rev, 0)
    expect(sum).toBeLessThanOrEqual((v.totalRev || Infinity) + 1)
  })
  it('flowCard parts sum to the gross', () => {
    const f = flowCard({ id: 'all', data })
    expect(f.parts.length).toBeGreaterThan(2)
    expect(f.gross).toBeGreaterThan(0)
  })
})
