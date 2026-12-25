import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildWebsiteActions, websiteLists } from './websiteActionRules.js'
import WebsiteActions from './WebsiteActions.jsx'

const s = (sku, o = {}) => ({ sku, subCategory: 'Sub', stockStatus: 'Sufficient', websiteStatus: 'Stock Out', rtdInvt: 300, totalInvt: 300, avgSale: 5, d2cUnits365: 10, ...o })
const ids = a => a.map(x => x.id)

describe('website vs warehouse actions', () => {
  it('live with critical / no stock: ranked by avg sale, owner Supply, export', () => {
    const a = buildWebsiteActions({ skus: [s('A', { websiteStatus: 'Live', stockStatus: 'Critical', avgSale: 50 }), s('B', { websiteStatus: 'Live', stockStatus: 'Out of Stock', avgSale: 90 })] }).find(x => x.id === 'website-live-no-stock')
    expect(a.action).toMatch(/Sub · B and Sub · A/); expect(a.owner).toBe('Supply'); expect(a.button.kind).toBe('export')
    expect(a.button.rows()).toHaveLength(2)
  })
  it('live with stock, or a live SKU that barely sells, does not fire', () => {
    expect(buildWebsiteActions({ skus: [s('A', { websiteStatus: 'Live', stockStatus: 'Sufficient' }), s('B', { websiteStatus: 'Live', stockStatus: 'Critical', avgSale: 1 })] })
      .some(x => x.id === 'website-live-no-stock')).toBe(false)
  })
  it('stock-out on website with stock at the warehouse: Category', () => {
    const a = buildWebsiteActions({ skus: [s('A'), s('B', { rtdInvt: 900 })] }).find(x => x.id === 'website-stockout-with-stock')
    expect(a.owner).toBe('Category'); expect(a.action).toMatch(/Sub · B and Sub · A/)
  })
  it('floors: no sales or fewer than 50 ready units are left out (the noisy list)', () => {
    const l = websiteLists([s('A', { avgSale: 0 }), s('B', { rtdInvt: 20 }), s('C')])
    expect(l.out.map(x => x.sku)).toEqual(['C']); expect(l.outBeforeFloors).toBe(3)
  })
  it('the page rule (3+ D2C units in 12 months) still applies when the field is loaded', () => {
    expect(websiteLists([s('A', { d2cUnits365: 1 }), s('B', { d2cUnits365: 5 })]).out.map(x => x.sku)).toEqual(['B'])
  })
  it('missing d2cUnits365 on most SKUs: a grey Data check (owner Data), not a business action', () => {
    const skus = [s('A', { d2cUnits365: undefined }), s('B', { d2cUnits365: undefined })]
    const a = buildWebsiteActions({ skus }).find(x => x.id === 'website-d2c-missing')
    expect(a.severity).toBe('data'); expect(a.owner).toBe('Data')
    expect(buildWebsiteActions({ skus: [s('A'), s('B')] }).some(x => x.id === 'website-d2c-missing')).toBe(false)
  })
  it('nothing for an empty feed', () => { expect(buildWebsiteActions({ skus: [] })).toEqual([]); expect(ids(buildWebsiteActions({ skus: [s('A', { websiteStatus: 'Live' })] }))).toEqual([]) })
  it('renders on desktop and phone', () => {
    const a = buildWebsiteActions({ skus: [s('A')] })
    expect(renderToStaticMarkup(h(WebsiteActions, { actions: a }))).toMatch(/Website vs warehouse: what to do/)
    expect(renderToStaticMarkup(h(WebsiteActions, { actions: a, phone: true }))).toMatch(/class="ac ph /)
    expect(renderToStaticMarkup(h(WebsiteActions, { actions: [] }))).toBe('')
  })
})

describe('round 3: website ₹ basis', () => {
  it('atRisk per week when an ASP is known, no ₹ otherwise', () => {
    const skus = [s('A', { websiteStatus: 'Live', stockStatus: 'Critical', avgSale: 50 })]
    const a = buildWebsiteActions({ skus, asp: new Map([['A', 400]]) }).find(x => x.id === 'website-live-no-stock')
    expect(a).toMatchObject({ impactInr: 50 * 400 * 7, impactKind: 'atRisk', impactPer: 'week' })
    expect(buildWebsiteActions({ skus }).find(x => x.id === 'website-live-no-stock').impactInr).toBeNull()
  })
})
