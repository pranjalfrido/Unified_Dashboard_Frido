import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { splitLegacyIntl } from './intlSplit.js'
import { addLegacyIntlToChMap } from '../api/_intlSplit.js'
import { channelRows } from './overview/desktop/channelsData.js'
import { entityRows, CHANNELS } from './sales/desktop/channelView.js'
import { overallRoas } from '../scripts/weekly-review/assemble.mjs'

const sumOf = (m, f) => Object.values(m).reduce((s, v) => s + (v[f] || 0), 0)
const clone = o => JSON.parse(JSON.stringify(o))

// An old-style payload: International (legacy Shopify part 1000 + Amazon part 200) still inside Shopify.
const oldPayload = () => ({
  chMap: { Shopify: { rev: 11000, excRev: 9000, netRev: 7500, orders: 90, qty: 120 }, Amazon: { rev: 5000, excRev: 4200, netRev: 3800, orders: 40, qty: 50 }, International: { rev: 200, excRev: 190, netRev: 180, orders: 3, qty: 3 } },
  prevChMap: { Shopify: { rev: 9000, excRev: 7600, netRev: 6000 }, International: { rev: 100, excRev: 95, netRev: 90 } },
  international: { totals: { rev: 1200, excRev: 1090, orders: 10, units: 12 }, prevRev: 400, prevExcRev: 380 },
})

describe('splitLegacyIntl (old cache files)', () => {
  it('moves what International held inside D2C into chMap.International; D2C = India only', () => {
    const d = splitLegacyIntl(oldPayload())
    expect(d.chMap.Shopify).toEqual({ rev: 10000, excRev: 8100, netRev: 6600, orders: 90, qty: 120 }) // orders / units untouched
    expect(d.chMap.International.rev).toBe(1200); expect(d.chMap.International.excRev).toBe(1090)
    expect(d.chMap.International.netRev).toBe(180 + 900) // existing Amazon part + legacy ex-GST (no returns known)
    expect(d.chMap.International.orders).toBe(10); expect(d.chMap.International.qty).toBe(12) // total, not summed with the Amazon 3
    expect(d.prevChMap.Shopify.rev).toBe(9000 - 300); expect(d.prevChMap.International.rev).toBe(400)
  })
  it('Overall is unchanged: the sum of chMap before == after (gross, ex-GST, net)', () => {
    const a = oldPayload(), b = splitLegacyIntl(oldPayload())
    for (const f of ['rev', 'excRev', 'netRev']) { expect(sumOf(b.chMap, f)).toBeCloseTo(sumOf(a.chMap, f), 9); expect(sumOf(b.prevChMap, f)).toBeCloseTo(sumOf(a.prevChMap, f), 9) }
  })
  it('never subtracts twice: a split payload (or a second call) is left alone', () => {
    const once = splitLegacyIntl(oldPayload()), snap = clone(once)
    expect(splitLegacyIntl(once)).toEqual(snap)
    const fresh = clone(snap); fresh.international.totals.chMapSplit = true
    expect(splitLegacyIntl(fresh)).toEqual(snap)
  })
  it('a payload without International, or without chMap, is returned as is', () => {
    const none = { chMap: { Shopify: { rev: 5, excRev: 4, netRev: 3 } }, international: { totals: {} } }
    expect(splitLegacyIntl(clone(none)).chMap).toEqual(none.chMap)
    expect(splitLegacyIntl(null)).toBeNull(); expect(splitLegacyIntl({ a: 1 })).toEqual({ a: 1 })
  })
})

describe('addLegacyIntlToChMap (api/bq.js)', () => {
  it('puts the legacy Shopify International table in chMap.International, not Shopify', () => {
    const m = { Shopify: { rev: 100, excRev: 80, netRev: 70, orders: 5, qty: 6 } }
    addLegacyIntlToChMap(m, { intl_rev: '6736', intl_exc_rev: '5729' }, { orders: '164', units: '180' })
    expect(m.Shopify).toEqual({ rev: 100, excRev: 80, netRev: 70, orders: 5, qty: 6 })
    expect(m.International).toEqual({ rev: 6736, excRev: 5729, netRev: 5729, orders: 164, qty: 180 })
  })
  it('adds to the Amazon International part without counting its orders twice', () => {
    const m = { International: { rev: 218, excRev: 185, netRev: 180, orders: 3, qty: 3 } }
    addLegacyIntlToChMap(m, { intl_rev: 3266, intl_exc_rev: 2767 }, { orders: 72, units: 76 })
    expect(m.International).toEqual({ rev: 3484, excRev: 2952, netRev: 2947, orders: 72, qty: 76 })
  })
  it('nothing to add (no legacy rows) leaves chMap alone; previous period keeps money only', () => {
    const m = { Shopify: { rev: 1 } }; addLegacyIntlToChMap(m, { intl_rev: null, intl_exc_rev: null }, { orders: 1 })
    expect(m).toEqual({ Shopify: { rev: 1 } })
    const p = {}; addLegacyIntlToChMap(p, { intl_rev: 50, intl_exc_rev: 40 })
    expect(p.International).toEqual({ rev: 50, excRev: 40, netRev: 40 })
  })
  it('net revenue leaves cancelled orders out when the row carries intl_net_rev', () => {
    const m = {}; addLegacyIntlToChMap(m, { intl_rev: 100, intl_exc_rev: 90, intl_net_rev: 80 })
    expect(m.International).toEqual({ rev: 100, excRev: 90, netRev: 80 })
  })
})

describe('pages read the split chMap', () => {
  it('Overview rows: International is its own row (not inside D2C); the row sum is the same as before', () => {
    const before = oldPayload(), after = splitLegacyIntl(oldPayload())
    const rb = channelRows({ chMap: before.chMap }), ra = channelRows({ chMap: after.chMap })
    const all = r => [...r.rows, ...r.folded]
    expect(all(rb).find(x => x.key === 'International').value).toBe(200)
    expect(all(ra).find(x => x.key === 'International').value).toBe(1200)
    expect(all(ra).find(x => x.key === 'Shopify').value).toBe(10000)
    expect(ra.sum).toBeCloseTo(rb.sum, 9)
  })
  it('Weekly review / Ads overall ROAS has no International in the numerator and D2C ROAS drops it', () => {
    const ads = [{ spend: 1000 }]
    const a = oldPayload(), b = splitLegacyIntl(oldPayload())
    expect(overallRoas(b.chMap, ads)).toBeCloseTo((8100 + 4200) / 1000, 9)
    expect(overallRoas(a.chMap, ads)).toBeCloseTo((9000 + 4200) / 1000, 9)
  })
})

describe('real cached payloads (before / after the split)', () => {
  for (const f of ['public/sales-data.json', 'public/sales-data-lastmonth.json']) {
    it(`${f}: Overall identical; D2C loses exactly International; Sales D2C tab has no International row`, () => {
      if (!existsSync(f)) return
      const raw = JSON.parse(readFileSync(f, 'utf8')), d = splitLegacyIntl(JSON.parse(readFileSync(f, 'utf8')))
      if (raw.international?.totals?.chMapSplit) return // regenerated: already split
      for (const k of ['rev', 'excRev', 'netRev']) { expect(sumOf(d.chMap, k)).toBeCloseTo(sumOf(raw.chMap, k), 4); expect(sumOf(d.prevChMap, k)).toBeCloseTo(sumOf(raw.prevChMap, k), 4) }
      expect(d.totalRev).toBe(raw.totalRev); expect(d.netRevenueCalc).toBe(raw.netRevenueCalc); expect(d.nOrders).toBe(raw.nOrders)
      expect(d.chMap.Shopify.orders).toBe(raw.chMap.Shopify.orders); expect(d.chMap.Shopify.qty).toBe(raw.chMap.Shopify.qty)
      expect(raw.chMap.Shopify.rev - d.chMap.Shopify.rev).toBeCloseTo(d.international.totals.rev - (raw.chMap.International?.rev || 0), 6)
      expect(d.chMap.International.rev).toBeCloseTo(d.international.totals.rev, 6)
      expect(entityRows(d, 'shopify', {}).rows.map(r => r.key)).not.toContain('International')
      expect(CHANNELS.shopify.dailyKeys).toEqual(['Shopify'])
    })
  }
})
