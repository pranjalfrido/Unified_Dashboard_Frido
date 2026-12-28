import { describe, it, expect } from 'vitest'
import { channelRows } from './channelsData.js'
import { splitLegacyIntl } from '../../intlSplit.js'

const chMap = { Shopify: { rev: 1000, netRev: 700, orders: 10 }, Amazon: { rev: 500, netRev: 400, orders: 5 }, Zepto: { rev: 5, netRev: 4, orders: 1 }, CRED: { rev: 3, netRev: 3, orders: 1 }, Gone: { rev: 0, netRev: 0, orders: 0 } }
const prevChMap = { Shopify: { rev: 800, netRev: 700 }, Amazon: { rev: 600, netRev: 300 } }
const dailyArr = [{ date: 'a', Shopify: 400, Shopify_net: 999, Amazon: 200, Zepto: 2, CRED: 1 }, { date: 'b', Shopify: 600, Amazon: 300, Zepto: 3, CRED: 2 }]

describe('channelRows', () => {
  it('gross: sorted, shares add up, ▲/▼ vs previous, AOV, net as the other column', () => {
    const r = channelRows({ chMap, prevChMap, dailyArr, chReturn: { Shopify: 26, Amazon: null }, mode: 'gross' })
    expect(r.rows.map(x => x.key)).toEqual(['Shopify', 'Amazon']); expect(r.count).toBe(4)
    expect(r.rows[0].delta).toBeCloseTo(25); expect(r.rows[1].delta).toBeCloseTo(-100 / 6)
    expect(r.rows[0].aov).toBe(100); expect(r.rows[0].other).toBe(700)
    expect(r.rows.reduce((s, x) => s + x.share, 0) + r.foldedShare).toBeCloseTo(100)
  })
  it('return % status uses the channel limits; no data stays null', () => {
    const r = channelRows({ chMap, prevChMap, dailyArr, chReturn: { Shopify: 26, Amazon: null } })
    expect(r.rows[0].returnStatus).toBe('bad'); expect(r.rows[1].returnPct).toBe(null); expect(r.rows[1].returnStatus).toBe(null)
  })
  it('channels under 1% fold into one row with their combined value and share', () => {
    const r = channelRows({ chMap, prevChMap, dailyArr })
    expect(r.folded.map(x => x.key).sort()).toEqual(['CRED', 'Zepto']); expect(r.foldedTotal).toBe(8); expect(r.foldedShare).toBeCloseTo(8 / 1508 * 100)
  })
  it('net mode uses chMap netRev, never the cached _net, and the sparkline sums back to it', () => {
    const r = channelRows({ chMap, prevChMap, dailyArr, mode: 'net' })
    const s = r.rows.find(x => x.key === 'Shopify')
    expect(s.value).toBe(700); expect(s.spark.reduce((a, b) => a + b, 0)).toBeCloseTo(700) // not 999-based
    expect(s.delta).toBeCloseTo(0); expect(s.other).toBe(1000); expect(r.rows[1].delta).toBeCloseTo(100 / 3)
  })
  it('a missing previous channel gives no ▲/▼', () => {
    expect(channelRows({ chMap, prevChMap: {}, dailyArr }).rows[0].delta).toBe(null)
  })
  it('reconciles to the page tiles: rows + adjustment == Gross tile, and == Net tile; shares on the tile total', () => {
    const g = channelRows({ chMap, prevChMap, dailyArr, mode: 'gross', tileTotal: 1500 }) // channels sum to 1508, tile says 1500
    const all = [...g.rows, ...g.folded]
    expect(all.reduce((s, r) => s + r.value, 0) + g.adjustment).toBeCloseTo(1500, 6)
    expect(g.adjustment).toBeCloseTo(-8); expect(g.total).toBe(1500)
    expect(all.reduce((s, r) => s + r.share, 0) + g.adjustmentShare).toBeCloseTo(100, 6)
    expect(g.rows[0].share).toBeCloseTo(1000 / 1500 * 100)
    const n = channelRows({ chMap, prevChMap, dailyArr, mode: 'net', tileTotal: 1107 }) // net rows sum to 1107 exactly
    expect([...n.rows, ...n.folded].reduce((s, r) => s + r.value, 0) + n.adjustment).toBeCloseTo(1107, 6)
    expect(n.adjustment).toBe(0)
  })
  it('International never folds, even under 1%', () => {
    const r = channelRows({ chMap: { ...chMap, International: { rev: 4, netRev: 4, orders: 1 } } })
    expect(r.rows.map(x => x.key)).toEqual(['Shopify', 'Amazon', 'International'])
    expect(r.folded.map(x => x.key).sort()).toEqual(['CRED', 'Zepto']); expect(r.foldedTotal).toBe(8)
  })
  it('real cached payload: Σ channel net == Net tile; gross gap is surfaced, not hidden', async () => {
    const fs = await import('node:fs')
    let d; try { d = splitLegacyIntl(JSON.parse(fs.readFileSync('public/sales-data.json', 'utf8'))) } catch { return }
    const g = channelRows({ chMap: d.chMap, tileTotal: d.totalRev }), n = channelRows({ chMap: d.chMap, mode: 'net', tileTotal: d.netRevenueCalc })
    expect(g.sum + g.adjustment).toBeCloseTo(d.totalRev, 0); expect(n.sum + n.adjustment).toBeCloseTo(d.netRevenueCalc, 0)
    expect(Math.abs(n.adjustment)).toBeLessThan(1)
  })
})
