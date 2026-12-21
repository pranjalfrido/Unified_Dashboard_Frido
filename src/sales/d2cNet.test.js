import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { splitLegacyIntl } from './../intlSplit.js'
import { applyD2cSubChannelNet, d2cChannelNet, d2cSubNet } from '../../api/_d2cNet.js'
import { d2cSubTotals } from './desktop/channelView.js'

const d = splitLegacyIntl(JSON.parse(readFileSync('public/sales-data.json', 'utf8')))
describe('D2C net = MyFrido net + Mobility net (option C)', () => {
  it('the channel net after the shared rule equals the sum of the two sub-tab nets, and the Overall net moves by the same amount', () => {
    const chMap = JSON.parse(JSON.stringify(d.chMap)), before = Object.values(chMap).reduce((s, v) => s + (v.netRev || 0), 0)
    const r = applyD2cSubChannelNet(chMap, d.shopify, d.subChannelMap)
    expect(r).not.toBeNull()
    const subs = d2cSubTotals(d, 'MyFrido').net + d2cSubTotals(d, 'Mobility').net
    expect(Math.abs(chMap.Shopify.netRev - subs)).toBeLessThan(0.5)
    const after = Object.values(chMap).reduce((s, v) => s + (v.netRev || 0), 0)
    expect(Math.abs((after - before) - (r.after - r.before))).toBeLessThan(0.5)
  })
  it('Mobility keeps its manager-defined net, other sub-channels use (gross - resolved returns) x ex-GST ratio', () => {
    expect(d2cSubNet(d.shopify, 'Mobility', d.subChannelMap.Mobility).net).toBe(d.subChannelMap.Mobility.netRev)
    const my = d2cChannelNet(d.shopify, d.subChannelMap).bySub.MyFrido
    expect(my).toBeGreaterThan(0); expect(my).toBeLessThan(d.subChannelMap.MyFrido.rev)
  })
  it('does nothing when there is no sub-channel data', () => {
    const chMap = { Shopify: { netRev: 5 } }
    expect(applyD2cSubChannelNet(chMap, {}, {})).toBeNull(); expect(chMap.Shopify.netRev).toBe(5)
  })
})
