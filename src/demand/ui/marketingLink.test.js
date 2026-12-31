import { describe, it, expect } from 'vitest'
import { marketingTag, marketingTagForRows, marketingTileText, canOpenDemand, isMarketingOnly, inventorySubAccess, monthLabel, MARKETING_TAG_INFO } from './marketingLink.js'
import { buildNavModel } from '../../shell/navModel.js'

describe('Marketing push tag', () => {
  it('no tag when the SKU is not pushed', () => {
    expect(marketingTag({ marketingPush: false }, '2027-01')).toBeNull()
    expect(marketingTag({}, '2027-01')).toBeNull()
    expect(marketingTagForRows([{ sku: 'a' }, { sku: 'b', marketingPush: true, notForSale: true }], '2027-01')).toBeNull()
  })
  it('pushed row: text, uplift and the info line with the month', () => {
    const t = marketingTag({ marketingPush: true, marketingX: 1.8, marketingFrom: 'sku' }, '2027-01')
    expect(t.text).toBe('Marketing push'); expect(t.uplift).toBe('× 1.8'); expect(t.estimated).toBe(false)
    expect(t.info).toContain('Planned with the marketing push rate (× uplift) for Jan 2027. The buyer can override.')
    expect(MARKETING_TAG_INFO('2027-01')).toBe('Planned with the marketing push rate (× uplift) for Jan 2027. The buyer can override.')
  })
  it('uplift from the sub-category or default is shown as estimated', () => {
    expect(marketingTag({ marketingPush: true, marketingX: 1.5, marketingFrom: 'default' }, '2027-01').uplift).toBe('× 1.5, estimated')
    expect(marketingTag({ marketingPush: true, marketingX: 1.25, marketingFrom: 'subcategory' }, '2027-01').uplift).toBe('× 1.3, estimated')
  })
  it('buyer override changes the wording', () => {
    expect(marketingTag({ marketingPush: true, marketingX: 2, marketingOverridden: true }, '2027-01').text).toBe('Marketing push (overridden by buyer)')
  })
  it('product tag counts pushed variants', () => {
    const rows = [{ marketingPush: true, marketingX: 2 }, { marketingPush: true, marketingX: 2 }, {}]
    const t = marketingTagForRows(rows, '2027-01')
    expect(t.n).toBe(2); expect(t.count).toBe('2 of 3'); expect(t.text).toBe('Marketing push')
    expect(marketingTagForRows([{ marketingPush: true, marketingOverridden: true }], '2027-01').text).toBe('Marketing push (overridden by buyer)')
  })
  it('month label', () => { expect(monthLabel('2027-01')).toBe('Jan 2027'); expect(monthLabel(null)).toBe('') })
})

describe('Summary tile text', () => {
  it('nothing pushed', () => {
    const t = marketingTileText({ pushed: 0, needMoreStock: 0 })
    expect(t.empty).toBe(true); expect(t.text).toBe('no marketing plan entered yet')
    expect(marketingTileText(undefined).empty).toBe(true)
  })
  it('N SKUs pushed, X need more stock', () => {
    expect(marketingTileText({ pushed: 12, needMoreStock: 3 }).text).toBe('Marketing plan: 12 SKUs pushed next month, 3 need more stock')
    expect(marketingTileText({ pushed: 1, needMoreStock: 1 }).text).toBe('Marketing plan: 1 SKU pushed next month, 1 needs more stock')
    expect(marketingTileText({ pushed: 4, needMoreStock: 0 }).text).toBe('Marketing plan: 4 SKUs pushed next month, 0 need more stock')
  })
})

describe('Who sees Inventory > Demand planning', () => {
  const NAV = t => buildNavModel({
    allowedTabs: t, canProductCost: false, page: 'overview', invTab: 'health', pnlSub: null,
    access: { sales: () => false, ads: () => false, pnl: () => false, cost: () => false, courierAlloc: () => false, docs: () => false, inward: () => false,
      inventory: x => canOpenDemand(x) || x.includes('inventory'), demand: canOpenDemand },
    pnlPagesFor: () => [], go: { setPage() {}, setInvTab() {}, pnlSub() {} }, defaults: { sales: 'all', pnl: 'all', ads: null },
  }).flatMap(g => g.items).find(i => i.id === 'inventory')
  it('marketing-only: Inventory shows Demand planning and nothing else', () => {
    const inv = NAV(['inventory:demand:marketing'])
    expect(inv).toBeDefined(); expect(inv.subs).toEqual([]) /* one page: no sub-menu */; expect(inv.href).toBe('/inventory/demand')
    expect(isMarketingOnly(['inventory:demand:marketing'])).toBe(true)
    expect(inventorySubAccess(['inventory:demand:marketing'])).toEqual({ health: false, sales: false, inward: false, demand: true })
  })
  it('demand-only (full key): sees Demand planning, not the marketing-only flag', () => {
    expect(NAV(['inventory:demand']).href).toBe('/inventory/demand')
    expect(isMarketingOnly(['inventory:demand'])).toBe(false)
    expect(isMarketingOnly(['inventory:demand', 'inventory:demand:marketing'])).toBe(false)
  })
  it('neither key: no Inventory item at all', () => {
    expect(NAV(['overview'])).toBeUndefined()
    expect(canOpenDemand(['inventory:sales'])).toBe(false)
  })
  it('keeps the other sub-tabs only for people holding those keys', () => {
    expect(NAV(['inventory', 'inventory:demand:marketing']).subs.map(s => s.id)).toEqual(['health', 'demand'])
  })
  it('admin (no tabs list) sees it', () => {
    expect(canOpenDemand(null)).toBe(true); expect(isMarketingOnly(null)).toBe(false)
  })
})
