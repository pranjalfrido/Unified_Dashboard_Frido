import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { d2cChannelNet, d2cSubNet, applyD2cSubChannelNet } from '../../api/_d2cNet.js'
import { accumSubCat, d2cOverallRows, netOfRows, sub1Scale, withD2cChannelNet } from './d2cNetPnl.js'
import { buildFinancialRows } from './financialRows.js'
import { netScaleSums } from '../../api/_pnlAgg.js'

const raw = JSON.parse(readFileSync('public/pnl-data.json', 'utf8'))
const sh = raw.shopify
describe('P&L D2C net follows option C (same helper as Sales)', () => {
  const d = withD2cChannelNet(raw)
  const helper = d2cChannelNet(sh, raw.subChannelMap)
  it('P&L channel net = helper = MyFrido + Mobility, and the Overall net is the sum of the channels', () => {
    expect(Math.abs(d.chMap.Shopify.netRev - (helper.bySub.MyFrido + helper.bySub.Mobility))).toBeLessThan(0.5)
    expect(Math.abs(d.netRevenueCalc - Object.values(d.chMap).reduce((s, v) => s + (v.netRev || 0), 0))).toBeLessThan(1)
  })
  it('is idempotent: a payload already on the new basis (rebuilt cache) is returned unchanged', () => {
    expect(withD2cChannelNet(d)).toBe(d)
    const chMap = JSON.parse(JSON.stringify(raw.chMap)); applyD2cSubChannelNet(chMap, sh, raw.subChannelMap)
    const rebuilt = { ...raw, chMap, netRevenueCalc: d.netRevenueCalc }
    expect(withD2cChannelNet(rebuilt)).toBe(rebuilt)
  })
  it('D2C Overall Product P&L rows add up to the channel net (the P&L tab number)', () => {
    const all = accumSubCat(sh, null)
    const r = d2cOverallRows(sh, all, raw.subChannelMap)
    expect(Math.abs(r.net - helper.net)).toBeLessThan(0.5)
    expect(r.orphan).toBe(0)
    const rows = buildFinancialRows({ subCatData: all, skuData: {}, mobilityNetBySubCat: r.override, netScale: r.netScale }).allRows
    expect(Math.abs(rows.reduce((s, x) => s + x.net, 0) - helper.net)).toBeLessThan(0.5)
  })
  it('Mobility rows carry the manager whitelist net; MyFrido rows tie to the Sales MyFrido net', () => {
    const mob = accumSubCat(sh, 'mobility'), my = accumSubCat(sh, 'myfrido')
    expect(Math.abs(netOfRows(my, sub1Scale(sh, my, 'myfrido', raw.subChannelMap)).net - d2cSubNet(sh, 'MyFrido', raw.subChannelMap.MyFrido).net)).toBeLessThan(0.5)
    const r = d2cOverallRows(sh, accumSubCat(sh, null), raw.subChannelMap)
    const wl = Object.values(sh.mobilityNetBySubCat).reduce((s, v) => s + v, 0)
    expect(Math.abs(wl - raw.subChannelMap.Mobility.netRev)).toBeLessThan(0.5)
    expect(Object.keys(mob).length).toBeGreaterThan(0)
    expect(Object.keys(r.override).length).toBeGreaterThan(0)
  })
  it('gives the same net from the live reductions (pnl_detail ships pnlAgg, no rows) and leaves a payload without inputs alone', () => {
    const rows = sh.resolvedDailySKU
    const slim = { ...raw, shopify: { ...sh, resolvedDailySKU: undefined, pnlAgg: { netScale: { notIntl: netScaleSums(rows.filter(r => r.subChannel !== 'shopify international')), myfrido: netScaleSums(rows.filter(r => r.subChannel === 'myfrido')), mobility: netScaleSums(rows.filter(r => r.subChannel === 'mobility')) } } } }
    expect(Math.abs(withD2cChannelNet(slim).chMap.Shopify.netRev - d.chMap.Shopify.netRev)).toBeLessThan(0.5)
    const none = { ...raw, shopify: { ...sh, resolvedDailySKU: undefined } }
    expect(withD2cChannelNet(none)).toBe(none)
  })
  it('does nothing when the payload has no D2C block', () => {
    const x = { chMap: {}, netRevenueCalc: 5 }
    expect(withD2cChannelNet(x)).toBe(x)
  })
})
