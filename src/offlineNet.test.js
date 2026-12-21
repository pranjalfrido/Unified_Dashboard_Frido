import { describe, it, expect } from 'vitest'
import fs from 'fs'
import { offlineNet, offlineNetFromParts } from './offlineNet.js'
import { offlineNetFromTotals, applyOfflinePrev } from '../api/_bq.js'
import { channelRows } from './overview/desktop/channelsData.js'
import { offlineBreakdown } from './sales/desktop/channelView.js'
import { grossBreakdown } from './overview/desktop/paceData.js'

const snake = r => ({ SubChannel: r.subChannel, rev_sales: r.revSales, exc_rev_sales: r.excRevSales, cn_rev: r.cnRev, cn_exc_rev: r.cnExcRev, orders: r.orders, units: r.units })
const cached = (() => { try { return JSON.parse(fs.readFileSync('public/pnl-data.json', 'utf8')) } catch { return null } })()

describe('offlineNet (front end)', () => {
  const rows = [
    { subChannel: 'Offline_B2B_Savio', revSales: 118, excRevSales: 100, cnRev: 11.8, cnExcRev: 10, orders: 3, units: 9 },
    { subChannel: 'Stockist_X', revSales: 59, excRevSales: 50, cnRev: 5.9, cnExcRev: 5, orders: 2, units: 4 },
  ]
  it('net = ex-GST sales minus |ex-GST credit notes| (a feed with CNs stored negative gives the same net)', () => {
    const t = offlineNet(rows)
    expect(t.netRev).toBeCloseTo(135, 9); expect(t.cnExcRev).toBeCloseTo(15, 9); expect(t.cnRev).toBeCloseTo(17.7, 9)
    expect(offlineNet(rows, r => r.subChannel.startsWith('Stockist')).netRev).toBeCloseTo(45, 9)
    expect(offlineNetFromParts(100, -10)).toBe(90)
    expect(offlineNet(rows.map(r => ({ ...r, cnRev: -r.cnRev, cnExcRev: -r.cnExcRev }))).netRev).toBeCloseTo(135, 9)
    expect(offlineNet(null).netRev).toBe(0)
  })
  it('matches the server helper (one definition)', () => {
    const s = offlineNetFromTotals(rows.map(snake))
    const f = offlineNet(rows)
    expect(s.netRev).toBeCloseTo(f.netRev, 9); expect(s.excRev).toBeCloseTo(f.excRevSales, 9)
    expect(s.cnRev).toBeCloseTo(f.cnRev, 9); expect(s.returnRev).toBeCloseTo(f.cnRev, 9)
  })
})

describe('previous-period Offline override', () => {
  it('replaces the gross-as-net entry with sales ex-GST minus CN ex-GST', () => {
    const m = { Shopify: { rev: 1, excRev: 1, netRev: 1 }, offline_sales: { rev: 300, excRev: 250, netRev: 250 } }
    applyOfflinePrev(m, [{ rev_sales: '300', exc_rev_sales: '250', cn_rev: '60', cn_exc_rev: '50' }])
    expect(m.offline_sales).toEqual({ rev: 300, excRev: 250, netRev: 200 }); expect(m.Shopify.netRev).toBe(1)
    const n = { offline_sales: { rev: 5, excRev: 4, netRev: 4 } }
    expect(applyOfflinePrev(n, []).offline_sales.netRev).toBe(4) // no rows: untouched
  })
  it.skipIf(!cached || cached.mtdEnd !== '2026-12-15')('16 Dec cache: Offline vs previous goes from about -22% to about +1%; Overall and current period unchanged', () => {
    const d = cached
    const prevRows = (d.offline.prevBySub || []).map(snake)
    const fixed = applyOfflinePrev(JSON.parse(JSON.stringify(d.prevChMap)), prevRows)
    expect(fixed.offline_sales.rev).toBeCloseTo(d.prevChMap.offline_sales.rev, 0) // gross basis identical
    const before = channelRows({ chMap: d.chMap, prevChMap: d.prevChMap, dailyArr: d.dailyArr, mode: 'net' })
    const after = channelRows({ chMap: d.chMap, prevChMap: fixed, dailyArr: d.dailyArr, mode: 'net' })
    const pick = r => [...r.rows, ...r.folded].find(x => x.key === 'offline_sales')
    const b = pick(before), a = pick(after)
    expect(b.delta).toBeCloseTo(-22.1, 0); expect(a.delta).toBeCloseTo(1.0, 0)
    // current period untouched, every other channel's delta untouched, total unchanged
    expect(a.value).toBe(b.value)
    for (const r of [...before.rows, ...before.folded]) if (r.key !== 'offline_sales') expect([...after.rows, ...after.folded].find(x => x.key === r.key).delta).toBe(r.delta)
    expect(after.total).toBe(before.total)
    // the current-period Offline net on the cache equals the shared definition over the cached sub-channel rows
    expect(offlineNet(d.offline.totalsBySub).netRev).toBeCloseTo(d.chMap.offline_sales.netRev, 0)
  })
})

describe('Credit notes line', () => {
  it('Overview: Credit notes is its own part, taken out of RTO & returns; the parts still add to gross and net is unchanged', () => {
    const d = { totalRev: 1000, netRevenueCalc: 700, cancellRev: 50, rtoRevDirect: 40, returnRev: 60, cirRev: 10, chMap: { offline_sales: { returnRev: 25 } } }
    const withCn = grossBreakdown(d), without = grossBreakdown({ ...d, chMap: {} })
    const v = (b, k) => b.parts.find(p => p.key === k).value
    expect(v(withCn, 'cn')).toBe(25); expect(v(withCn, 'rto')).toBe(75); expect(v(without, 'rto')).toBe(100)
    expect(v(withCn, 'rto') + v(withCn, 'cn')).toBe(v(without, 'rto'))
    expect(v(withCn, 'net')).toBe(700); expect(v(withCn, 'gst')).toBe(v(without, 'gst'))
    expect(withCn.parts.reduce((s, p) => s + p.value, 0)).toBeCloseTo(1000, 9)
  })
  it('Sales > Offline: net, credit notes and GST add up to gross; net equals the shared net', () => {
    const data = { offline: { totalsBySub: [
      { subChannel: 'Offline_B2B_Savio', revSales: 118, excRevSales: 100, cnRev: 11.8, cnExcRev: 10 },
      { subChannel: 'Stockist_X', revSales: 59, excRevSales: 50, cnRev: 0, cnExcRev: 0 }] } }
    const b = offlineBreakdown(data, 'all')
    expect(b.parts.reduce((s, p) => s + p.value, 0)).toBeCloseTo(177, 9)
    expect(b.parts.find(p => p.key === 'net').value).toBeCloseTo(140, 9)
    expect(b.parts.find(p => p.key === 'cn').value).toBeCloseTo(11.8, 9)
    expect(offlineBreakdown(data, 'Stockist').parts.find(p => p.key === 'cn').value).toBe(0)
  })
})
