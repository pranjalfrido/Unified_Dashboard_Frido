import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildAdsActions, adsActionInput, saleOverlap, prevWindow } from './adsActionRules.js'
import { computeAdsRules } from './adsData.js'
import { rankActions } from '../actions/actionModel.js'
import AdsActions from './AdsActions.jsx'

const fmt = v => `₹${Math.round(v)}`
const row = (sub, spend, revenue, cat = 'Cat') => ({ category: cat, subCategory: sub, spend, revenue, roas: spend > 0 ? revenue / spend : 0 })
const model = (o = {}) => {
  const productRows = o.productRows || []
  const watch = computeAdsRules({ rows: productRows, prevByProd: o.prevByProd || null, beRoasByProd: o.beByProd || null, unattributed: o.unattributed || 0, totalSpend: o.totalSpend || 0, fmt })
  return adsActionInput({ tab: null, start: '2026-12-01', end: '2026-12-11', productRows, beByProd: o.beByProd, prevByProd: o.prevByProd, unattributed: 0, totalSpend: 0, ...o, watch })
}
const ids = l => l.map(a => a.id)

describe('sale window guard', () => {
  it('previous period of 1-11 Dec is 20-30 Nov = Black Friday', () => {
    expect(prevWindow('2026-12-01', '2026-12-11')).toEqual({ start: '2026-11-20', end: '2026-11-30' })
    expect(saleOverlap('2026-12-01', '2026-12-11')?.name).toBe('Black Friday')
    expect(saleOverlap('2026-12-15', '2026-12-21')).toBeNull()
  })
})

describe('loss products', () => {
  const beByProd = { A: 6, B: 3, C: 2 }
  const productRows = [row('A', 400000, 2000000), row('B', 300000, 600000), row('C', 200000, 800000)]
  it('fires, names the worst and gives ₹ per week', () => {
    const l = buildAdsActions(model({ productRows, beByProd }))
    const a = l.find(x => x.id.startsWith('ads-loss-products'))
    expect(a.severity).toBe('bad'); expect(a.action).toContain('A'); expect(a.action).toContain('B')
    // A loses 400000-2000000/6=66.7K, B 100K -> 166.7K over 11 days -> per week
    expect(Math.round(a.impactInr)).toBe(Math.round((400000 - 2000000 / 6 + 300000 - 200000) / 11 * 7))
    expect(a.button.kind).toBe('export'); expect(a.owner).toBe('Marketing'); expect(a.perm).toBe('ads:all')
  })
  it('does not fire when every product clears breakeven', () => {
    expect(ids(buildAdsActions(model({ productRows: [row('C', 200000, 800000)], beByProd })))).not.toContain('ads-loss-products-all')
  })
  it('below materiality: a tiny loss is not shown', () => {
    const l = buildAdsActions(model({ productRows: [row('A', 12000, 60000)], beByProd: { A: 6 } }))
    expect(l.find(x => x.id.startsWith('ads-loss'))).toBeUndefined()
  })
})

describe('no sales and campaigns below breakeven', () => {
  const campaigns = [
    { platform: 'Meta', adType: 'x', campaign: 'Meta big', spend: 900000, revenue: 0 },
    { platform: 'Flipkart', adType: 'pla', campaign: 'FK dead', spend: 50000, revenue: 0 },
    { platform: 'Amazon', adType: 'SD', campaign: 'AMZ weak', spend: 100000, revenue: 150000 },
    { platform: 'Amazon', adType: 'SP', campaign: 'AMZ fine', spend: 100000, revenue: 900000 },
    { platform: 'Amazon', adType: 'SP', campaign: 'AMZ tiny', spend: 5000, revenue: 100 },
  ]
  const m = model({ campaigns, campaignsStatus: 'ready', channelBE: { Amazon: 5 } })
  it('skips Meta and names the no-sales campaign', () => {
    const a = buildAdsActions(m).find(x => x.id === 'ads-no-sales-all')
    expect(a.action).toContain('FK dead'); expect(a.action).not.toContain('Meta big')
    expect(a.impactInr).toBeCloseTo(50000 / 11 * 7, 5)
  })
  it('flags the campaign below its platform breakeven only', () => {
    const a = buildAdsActions(m).find(x => x.id === 'ads-campaigns-below-be-all')
    expect(a.action).toContain('AMZ weak'); expect(a.action).not.toContain('AMZ fine'); expect(a.action).not.toContain('AMZ tiny')
    expect(a.impactInr).toBeCloseTo((100000 - 150000 / 5) / 11 * 7, 5)
  })
  it('falls back to ad types when campaigns are not loaded (phone)', () => {
    const a = buildAdsActions(model({ adTypes: [{ platform: 'Amazon', adType: 'Sponsored Display', spend: 330000, revenue: 480000 }], channelBE: { Amazon: 5.12 } })).find(x => x.id.startsWith('ads-campaigns-below'))
    expect(a.problem).toContain('ad type'); expect(a.action).toContain('Amazon Sponsored Display')
  })
  it('stays silent with nothing to flag', () => {
    expect(buildAdsActions(model({ campaigns: [campaigns[2]], campaignsStatus: 'ready', channelBE: { Amazon: 1 } }))).toEqual([])
  })
})

describe('spend up, ROAS down, with the sale guard', () => {
  const productRows = [row('P', 300000, 900000)]
  const prevByProd = { P: { spend: 100000, revenue: 600000 } }
  it('fires and softens when the previous period was a sale', () => {
    const a = buildAdsActions(model({ productRows, prevByProd })).find(x => x.id.startsWith('ads-spend-up'))
    expect(a.severity).toBe('warn'); expect(a.why).toContain('Black Friday'); expect(a.action).toContain('Hold')
    expect(a.impactInr).toBeCloseTo(200000 / 11 * 7, 5)
  })
  it('is a bad card in a normal week', () => {
    const a = buildAdsActions(model({ productRows, prevByProd, start: '2026-12-15', end: '2026-12-21' })).find(x => x.id.startsWith('ads-spend-up'))
    expect(a.severity).toBe('bad'); expect(a.action).toContain('Return budget')
  })
  it('does not fire when spend is flat', () => {
    expect(buildAdsActions(model({ productRows, prevByProd: { P: { spend: 290000, revenue: 1000000 } } })).find(x => x.id.startsWith('ads-spend-up'))).toBeUndefined()
  })
})

describe('scale up (good)', () => {
  const channelRows = [{ id: 'Amazon', label: 'Amazon', spend: 400000, prevSpend: 420000, rev: 4500000, roas: 11.25, be: 5 }, { id: 'D2C', label: 'D2C', spend: 9e6, prevSpend: 9.5e6, rev: 3.5e7, roas: 3.9, be: 3.92 }]
  it('names the channel well above breakeven with flat spend, not the marginal one', () => {
    const l = buildAdsActions(model({ channelRows }))
    const a = l.find(x => x.id === 'ads-scale-channels')
    expect(a.severity).toBe('good'); expect(a.action).toContain('Amazon'); expect(a.action).not.toContain('D2C')
    expect(l.find(x => x.id === 'ads-channels-below-be')).toBeUndefined() // D2C is within the 2% tolerance
  })
  it('does not scale a product whose spend jumped', () => {
    const l = buildAdsActions(model({ productRows: [row('S', 100000, 800000)], beByProd: { S: 3 }, prevByProd: { S: { spend: 40000, revenue: 400000 } } }))
    expect(l.find(x => x.id.startsWith('ads-scale-products'))).toBeUndefined()
    const l2 = buildAdsActions(model({ productRows: [row('S', 100000, 800000)], beByProd: { S: 3 }, prevByProd: { S: { spend: 150000, revenue: 900000 } } }))
    expect(l2.find(x => x.id.startsWith('ads-scale-products')).action).toContain('S')
  })
  it('flags a channel well below breakeven', () => {
    const a = buildAdsActions(model({ channelRows: [{ id: 'Flipkart', label: 'Flipkart', spend: 500000, prevSpend: 500000, rev: 1000000, roas: 2, be: 3.5 }] })).find(x => x.id === 'ads-channels-below-be')
    expect(a.problem).toContain('Flipkart 2.00x vs 3.50x')
  })
})

describe('data check and ranking', () => {
  it('unattributed share above the bar is a grey Data check, never a business action', () => {
    const a = buildAdsActions(model({ unattributed: 400000, totalSpend: 1000000, campaigns: [{ platform: 'Meta', adType: 'x', campaign: 'ABO All Products', spend: 400000, revenue: 0, products: '' }], campaignsStatus: 'ready' })).find(x => x.id.startsWith('ads-unattributed'))
    expect(a.severity).toBe('data'); expect(a.owner).toBe('Data'); expect(a.impactInr).toBeNull(); expect(a.why).toContain('ABO All Products')
  })
  it('below the bar: no data check; CRED and empty input: nothing', () => {
    expect(buildAdsActions(model({ unattributed: 100000, totalSpend: 1000000 }))).toEqual([])
    expect(buildAdsActions({ ...model(), tab: 'CRED' })).toEqual([])
    expect(buildAdsActions(null)).toEqual([])
  })
  it('ranks bad before warn before good before data', () => {
    const l = rankActions(buildAdsActions(model({
      productRows: [row('A', 400000, 2000000)], beByProd: { A: 6 }, unattributed: 400000, totalSpend: 1000000,
      channelRows: [{ id: 'Amazon', label: 'Amazon', spend: 400000, prevSpend: 420000, rev: 4500000, roas: 11.25, be: 5 }] })))
    expect(l.map(a => a.severity)).toEqual(['bad', 'good', 'data'])
  })
})

describe('render', () => {
  it('draws the card list', () => {
    const html = renderToStaticMarkup(createElement(AdsActions, { model: { tab: null, start: '2026-12-01', end: '2026-12-11', watch: computeAdsRules({ rows: [row('A', 400000, 2000000)], beRoasByProd: { A: 6 }, fmt }), productRows: [row('A', 400000, 2000000)], beByProd: { A: 6 } } }))
    expect(html).toContain('What to do'); expect(html).toContain('Lower bids or pause ads on A')
  })
})
