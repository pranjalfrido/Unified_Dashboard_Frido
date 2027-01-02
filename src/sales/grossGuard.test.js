// Guard: no channel or sub-tab may show gross revenue of 0 while it has orders or net revenue, and the sub-tabs add up to their channel.
// Root cause of the live bug (Amazon Vendor Central, Nov 2026): the VC gross tile read amzVC.resolvedAgg.gross, which is built from
// SKU rows and reads 0 when a range returns none, while chMap / the account rows carried the revenue. The "no SKU rows" variant
// below reproduces that condition on every data file we have.
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { splitLegacyIntl } from '../intlSplit.js'
import { CHANNELS, channelView, amazonScope, chSummary, extrasOf, D2C_SUBS } from './desktop/channelView.js'
import { buildParity } from './salesParityMobile.js'
import { vcGrossOf } from './vcGross.js'

const FILES = ['public/sales-data.json', 'public/sales-data-lastmonth.json'].filter(existsSync)
const noVcSkuRows = d => { const c = structuredClone(d); if (c.amzVC) { delete c.amzVC.resolvedAgg; c.amzVC.resolvedDailySKU = [] } return c }
const variants = FILES.flatMap(f => { const d = splitLegacyIntl(JSON.parse(readFileSync(f, 'utf8'))); return [[f, d], [`${f} (no VC SKU rows)`, noVcSkuRows(d)]] })
const ids = Object.keys(CHANNELS).filter(i => !CHANNELS[i].pending)
const near = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol)
const OFFLINE_SUBS = ['all', 'b2b', 'Stockist', 'MTGT', 'misc']

// every (channel, sub-tab) the page can show
const views = d => {
  const out = []
  for (const id of ids) {
    if (id === 'amazon') { const b = channelView(d, id); out.push([id, b], ['amazon:sc', amazonScope(b, d, 'sc')], ['amazon:vc', amazonScope(b, d, 'vc')]) }
    else if (id === 'shopify') { out.push([id, channelView(d, id)]); for (const s of D2C_SUBS) out.push([`shopify:${s}`, channelView(d, id, { d2cSub: s })]) }
    else if (id === 'offline') for (const s of OFFLINE_SUBS) out.push([`offline:${s}`, channelView(d, id, { sub: s })])
    else out.push([id, channelView(d, id)])
  }
  return out
}

describe.each(variants)('gross guard · %s', (_name, d) => {
  it('gross > 0 whenever orders or net > 0, for every channel and sub-tab', () => {
    for (const [k, v] of views(d)) if (v.nOrders > 0 || v.netRevenueCalc > 0) expect(v.totalRev, `${k} shows gross 0 with orders ${v.nOrders}, net ${v.netRevenueCalc}`).toBeGreaterThan(0)
  })
  it('Amazon: Seller Central + Vendor Central = Amazon, and VC = the sum of the VC accounts', () => {
    const b = channelView(d, 'amazon'), sc = amazonScope(b, d, 'sc'), vc = amazonScope(b, d, 'vc')
    near(sc.totalRev + vc.totalRev, b.totalRev, 2)
    const acc = (d.amzVC?.accounts || []).reduce((s, a) => s + (a.orderedRev || 0), 0)
    if (acc > 0) { near(vc.totalRev, acc, 0.5); expect(vcGrossOf(d.amzVC)).toBe(acc) }
  })
  it('Amazon tiles (SC gross, VC gross) are > 0 when the sub-tab has orders', () => {
    const e = extrasOf(d, 'amazon'), b = channelView(d, 'amazon')
    if (amazonScope(b, d, 'sc').nOrders > 0) expect(e.scGross.value).toBeGreaterThan(0)
    if (amazonScope(b, d, 'vc').nOrders > 0) expect(e.vcGross.value).toBeGreaterThan(0)
  })
  it('Offline sub-tabs add up to Overall; D2C sub-tabs do not exceed it', () => {
    near(['b2b', 'Stockist', 'MTGT', 'misc'].reduce((s, x) => s + channelView(d, 'offline', { sub: x }).totalRev, 0), channelView(d, 'offline').totalRev, 1)
    const all = channelView(d, 'shopify').totalRev
    expect(D2C_SUBS.reduce((s, x) => s + channelView(d, 'shopify', { d2cSub: x }).totalRev, 0)).toBeLessThanOrEqual(all * 1.001 + 1)
  })
  it('previous-period summaries (and the Amazon SC / VC scopes) keep gross > 0 when they have orders', () => {
    for (const id of ids) {
      const s = chSummary(d, id)
      if (s.nOrders > 0) expect(s.totalRev, `${id} prev`).toBeGreaterThan(0)
      for (const sc of ['sc', 'vc']) { const x = s.scopes?.[sc]; if (x && x.nOrders > 0) expect(x.totalRev, `${id}:${sc} prev`).toBeGreaterThan(0) }
    }
  })
  it('phone tiles: the gross tile of every channel and sub-tab is not ₹0 while orders > 0', () => {
    const filters = { start: d.mtdStart, end: d.mtdEnd }  // the window the cache itself holds, so a refresh never empties it
    const cases = [...ids.filter(i => i !== 'amazon').map(id => ({ id })), { id: 'amazon' }, { id: 'amazon', amzView: 'sc' }, { id: 'amazon', amzView: 'vc' }, ...D2C_SUBS.map(s => ({ id: 'shopify', d2cSub: s })), ...OFFLINE_SUBS.map(s => ({ id: 'offline', offlineSub: s }))]
    const vcOrders = amazonScope(channelView(d, 'amazon'), d, 'vc').nOrders // Vendor Central may have no orders in a short window
    for (const c of cases) {
      const p = buildParity({ ...c, data: d, prevState: null, filters, today: d.mtdEnd })
      if (p.hm.m.nOrders > 0 || p.hm.m.netRevenueCalc > 0) expect(p.hm.m.totalRev, JSON.stringify(c)).toBeGreaterThan(0)
      if (p.extras?.vcGross && vcOrders > 0 && c.amzView !== 'sc') expect(p.extras.vcGross.value).toBeGreaterThan(0)
    }
  })
})

describe('Amazon scoped hero names the sub-tab', () => {
  it('phone name for the SC / VC sub-tabs', () => {
    const [, d] = variants[0]
    const f = { start: d.mtdStart, end: d.mtdEnd }
    expect(buildParity({ id: 'amazon', amzView: 'vc', data: d, prevState: null, filters: f, today: d.mtdEnd }).name).toBe('Amazon Vendor Central')
    expect(buildParity({ id: 'amazon', amzView: 'sc', data: d, prevState: null, filters: f, today: d.mtdEnd }).name).toBe('Amazon Seller Central')
  })
})
