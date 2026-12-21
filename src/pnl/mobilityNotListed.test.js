import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { mobilityNotListed, mobilityNotListedMap, mobilityNotListedPill, d2cChannelNet } from '../../api/_d2cNet.js'
import { accumSubCat, d2cOverallRows } from './d2cNetPnl.js'
import { buildFinancialRows } from './financialRows.js'
import { matrixRows } from '../sales/salesMobileData.js'

const row = rev => ({ subChannelRows: { mobility: { rev } } })
const synth = { mobilityNetBySubCat: { A: 100 }, skuMap: { Mobility: { A: { s1: row(500) }, B: { s2: row(300), s3: row(200) }, C: { s4: row(0) } }, Footwear: { B: { s5: { subChannelRows: { myfrido: { rev: 999 } } } } } } }

describe('Mobility whitelist guard: helper', () => {
  it('lists products with Mobility gross > 0 that have no whitelist entry, with gross and count', () => {
    const r = mobilityNotListed(synth)
    expect(r.count).toBe(1)
    expect(r.items).toEqual([{ key: 'Mobility::B', category: 'Mobility', subCategory: 'B', gross: 500 }])
    expect(r.gross).toBe(500)
    expect(mobilityNotListedMap(r)).toEqual({ 'Mobility::B': 500 })
  })
  it('flags nothing when the whitelist or the row detail is not in the payload', () => {
    expect(mobilityNotListed({ skuMap: synth.skuMap }).count).toBe(0)
    expect(mobilityNotListed({ mobilityNetBySubCat: {} }).reliable).toBe(false)
    expect(mobilityNotListed(null).count).toBe(0)
  })
  it('pill text: singular and plural', () => {
    expect(mobilityNotListedPill(1)).toBe('1 product not on Mobility list')
    expect(mobilityNotListedPill(2)).toBe('2 products not on Mobility list')
  })
})

// Pinned to the 1-15 Dec 2026 cache; the nightly cache has moved on, so these skip unless that window is on disk.
const PINNED = (() => { try { return JSON.parse(readFileSync('public/pnl-data.json', 'utf8')).mtdEnd === '2026-12-15' } catch { return false } })()
describe.skipIf(!PINNED)('Mobility whitelist guard: cached data (1-15 Dec 2026)', () => {
  for (const f of ['public/pnl-data.json', 'public/sales-data.json']) {
    const raw = JSON.parse(readFileSync(f, 'utf8')), sh = raw.shopify
    const nl = mobilityNotListed(sh)
    it(`${f}: finds the two known products`, () => {
      expect(nl.reliable).toBe(true)
      expect(nl.items.map(i => [i.subCategory, i.gross])).toEqual([['Travel and Shower Commode Wheelchair', 34000], ['Heavy Duty Foldable Wheelchair - Wide', 21999]])
      expect(nl.count).toBe(2)
      expect(mobilityNotListedPill(nl.count)).toBe('2 products not on Mobility list')
    })
  }
  const raw = JSON.parse(readFileSync('public/pnl-data.json', 'utf8')), sh = raw.shopify
  const nl = mobilityNotListed(sh), helper = d2cChannelNet(sh, raw.subChannelMap)
  it('P&L tie-out still holds with the guard: Product P&L sum == channel net, flagged rows carry net 0 for their Mobility part', () => {
    const all = accumSubCat(sh, null)
    const r = d2cOverallRows(sh, all, raw.subChannelMap)
    const rows = buildFinancialRows({ subCatData: all, skuData: {}, mobilityNetBySubCat: r.override, netScale: r.netScale }).allRows
    expect(Math.abs(rows.reduce((s, x) => s + x.net, 0) - helper.net)).toBeLessThan(0.5)
    for (const it of nl.items) {
      const x = rows.find(y => `${y.cat}::${y.sc}` === it.key)
      expect(x).toBeTruthy()          // the row is shown, not hidden
      expect(x.gross).toBeGreaterThanOrEqual(it.gross - 1)
      expect(r.override[it.key]).toBe(0)
    }
  })
  it('Sales Mobility matrix: zeroing the flagged rows makes the table net tie to the sub-tab headline net', () => {
    const sales = JSON.parse(readFileSync('public/sales-data.json', 'utf8')), s = sales.shopify
    const mob = accumSubCat(s, 'mobility'), wl = {}
    Object.entries(s.mobilityNetBySubCat).forEach(([sc, v]) => { const cat = Object.keys(mob).find(c => mob[c][sc]) || 'Others'; wl[`${cat}::${sc}`] = (wl[`${cat}::${sc}`] || 0) + v })
    let raw2 = 0; Object.values(mob).forEach(m => Object.values(m).forEach(x => { const g = x.rev, gst = g > 0 ? (g - x.excRev) / g : 0; raw2 += (g - x.cancelRev - x.rtoRev - x.cirRev) * (1 - gst) }))
    const netRev = sales.subChannelMap.Mobility.netRev
    const { allRows } = matrixRows({ subCatData: mob, mobilityNetBySubCat: wl, netScale: netRev / raw2 })
    const map = mobilityNotListedMap(mobilityNotListed(s))
    const total = allRows.reduce((t, r) => t + (map[`${r.cat}::${r.sc}`] != null ? 0 : r.net), 0)
    expect(Object.keys(map).length).toBe(2)
    expect(Math.abs(total - netRev)).toBeLessThan(1)
  })
})
