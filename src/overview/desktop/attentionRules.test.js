import { describe, it, expect } from 'vitest'
import { buildAttention, MAX_CARDS } from './attentionRules.js'
import { desktopStatus, channelReturnStatus } from '../../config/metricTargets.js'

const ch = (cur, prev) => ({ chMap: Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { rev: v }])), prevChMap: Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { rev: v }])) })

describe('buildAttention', () => {
  it('flags the channel with the largest rupee drop (>=10%)', () => {
    const c = buildAttention(ch({ A: 80, B: 50, C: 100 }, { A: 100, B: 100, C: 100 }))
    expect(c[0].id).toBe('drop-B'); expect(c[0].title).toMatch(/B/)
  })
  it('ignores tiny channels and small drops', () => {
    expect(buildAttention(ch({ A: 95, B: 0 }, { A: 100, B: 0.5 })).filter(x => x.id === 'drop')).toHaveLength(0)
  })
  it('suppresses drop and growth when the range includes today', () => {
    expect(buildAttention({ ...ch({ A: 50, B: 200 }, { A: 100, B: 100 }), partial: true })).toHaveLength(0)
  })
  it('shows growth as the lowest severity', () => {
    const c = buildAttention(ch({ A: 150, B: 100 }, { A: 100, B: 100 }))
    expect(c.map(x => x.severity)).toEqual(['good'])
  })
  it('flags channels above their return limit, worst two by revenue', () => {
    const c = buildAttention({ ...ch({ Shopify: 100, Amazon: 50, Flipkart: 30 }, {}), chReturn: { Shopify: 26, Amazon: 21, Flipkart: 16 } })
    expect(c[0].id).toBe('returns'); expect(c[0].lines).toHaveLength(2)
  })
  it('stock card: top-50 sellers at risk', () => {
    const c = buildAttention({ inv: { loaded: true, criticalLowCount: 10, skus: [{ sku: 'X', stockStatus: 'Critical' }] }, skuRows: [{ sku: 'x', rev: 700 }], days: 7 })
    expect(c[0].id).toBe('stock'); expect(c[0].severity).toBe('warn')
  })
  it('stock card turns red above 250 and stays hidden when nothing is wrong', () => {
    expect(buildAttention({ inv: { loaded: true, criticalLowCount: 300, skus: [] }, skuRows: [] })[0].severity).toBe('bad')
    expect(buildAttention({ inv: { loaded: true, criticalLowCount: 5, skus: [] }, skuRows: [] })).toHaveLength(0)
  })
  it('logistics card only for measures past the red target; skipped when not loaded', () => {
    expect(buildAttention({ logistics: { lDelPct: 85, lRtoPct: 5 } })[0].id).toBe('sla')
    expect(buildAttention({ logistics: { lDelPct: 95 } })).toHaveLength(0)
    expect(buildAttention({})).toHaveLength(0)
  })
  it('caps at MAX_CARDS and orders by severity', () => {
    const c = buildAttention({ ...ch({ A: 50, B: 200, C: 200 }, { A: 100, B: 100, C: 100 }), chReturn: { Shopify: 30 }, logistics: { lDelPct: 80 }, inv: { loaded: true, criticalLowCount: 400, skus: [] }, skuRows: [] })
    expect(c.length).toBeLessThanOrEqual(MAX_CARDS)
    const sev = c.map(x => x.severity); expect(sev).toEqual([...sev].sort((a, b) => ({ bad: 0, warn: 1, good: 2 }[a] - { bad: 0, warn: 1, good: 2 }[b])))
  })
})

describe('soft drop rule', () => {
  it('D2C -9.6% / ₹1.33 Cr appears and ranks before Offline -16.3% / ₹35 L', () => {
    const c = buildAttention(ch({ Shopify: 125.6e6, offline_sales: 18.3e6, Amazon: 54e6 }, { Shopify: 138.9e6, offline_sales: 21.9e6, Amazon: 57e6 }))
    const ids = c.map(x => x.id)
    expect(ids).toContain('drop-Shopify'); expect(ids.indexOf('drop-Shopify')).toBeLessThan(ids.indexOf('drop-offline_sales'))
  })
  it('a 6% drop under ₹50 L stays quiet; a 4% drop of any size too', () => {
    expect(buildAttention(ch({ A: 94e5 }, { A: 100e5 })).filter(x => x.id.startsWith('drop'))).toHaveLength(0)
    expect(buildAttention(ch({ A: 96e7 }, { A: 100e7 })).filter(x => x.id.startsWith('drop'))).toHaveLength(0)
    expect(buildAttention(ch({ A: 94e7 }, { A: 100e7 })).filter(x => x.id.startsWith('drop'))).toHaveLength(1)
  })
})

describe('desktop targets', () => {
  it('status directions', () => {
    expect(desktopStatus('delPct', 88)).toBe('bad'); expect(desktopStatus('delPct', 90.5)).toBe('good'); expect(desktopStatus('delPct', 89.5)).toBe('warn')
    expect(desktopStatus('rtoPct', 9.6)).toBe('bad'); expect(desktopStatus('rasr', 5)).toBe(null); expect(desktopStatus('rtoPct', null)).toBe(null)
    expect(channelReturnStatus('Shopify', 25.1)).toBe('bad'); expect(channelReturnStatus('Nope', 5)).toBe(null)
  })
})
