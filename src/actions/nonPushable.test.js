// Business rule: spare covers / spare parts / raw materials are never pushed for sale. They leave the push / scale / excess / offer cards
// and stay in the supply-side cards (reorder, raw stock not ready, lead time). Sellable products are unchanged.
import { describe, it, expect } from 'vitest'
import { isNonPushable, NON_PUSHABLE_CATEGORIES } from '../config/metricTargets.js'
import { overstock, deadStock, rawNotReady, reorderTopSellers, leadLongerThanCover, buildHealthActions } from '../inventory/inventoryActionRules.js'
import { buildWebsiteActions } from '../inventory/websiteActionRules.js'
import { buildAdsActions, adsActionInput } from '../ads/adsActionRules.js'
import { computeAdsRules } from '../ads/adsData.js'
import { buildSalesActions } from '../sales/salesActionRules.js'

const SPARE = { category: 'Sparepart (Chair & Mobility)', subCategory: 'Sparepart' }
const COVER = { category: 'Covers', subCategory: 'Deep Sleep Pillow Cover' }
const RAW = { category: 'Raw materials', subCategory: 'Foam' }
const SELL = { category: 'Orthotics', subCategory: 'Posture' }
const NP = [SPARE, COVER, RAW]

describe('isNonPushable names (matched in public/inv-data.json and sales-data.json)', () => {
  it('matches spare parts, spare / pillow / wedge covers and raw materials', () => {
    for (const r of NP) expect(isNonPushable(r)).toBe(true)
    expect(isNonPushable({ category: 'Covers', subCategory: 'Wedge Plus Cushion Cover' })).toBe(true)
    expect(isNonPushable({ category: 'Covers', subCategory: 'Latex Pillow Cover - Cooling Cover' })).toBe(true)
    expect(isNonPushable({ category: 'Raw Material', subCategory: '' })).toBe(true)
    expect(NON_PUSHABLE_CATEGORIES).toContain('Spare covers')
  })
  it('keeps sellable covers and products', () => {
    expect(isNonPushable({ category: 'Covers', subCategory: 'Mattress Protector' })).toBe(false) // the whole Covers category is not blocked
    expect(isNonPushable({ category: 'Pillows', subCategory: 'Latex Pillow with Cooling Cover' })).toBe(false)
    expect(isNonPushable(SELL)).toBe(false)
  })
})

const sku = (name, cat, o = {}) => ({ sku: name, category: cat.category, subCategory: cat.subCategory, totalInvt: 5000, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 5000, avgSale: 10, doi: 500, stockStatus: 'Excess', leadTime: 15, inventoryShort: 200, locations: [], ...o })

describe('excess / dead stock cards', () => {
  it('overstock never names a non-pushable SKU, still names the sellable one', () => {
    const skus = [...NP.map((c, i) => sku('NP' + i, c)), sku('SELL1', SELL)]
    const a = overstock(skus, [])
    expect(a.action).toContain('SELL1'); for (let i = 0; i < NP.length; i++) expect(a.action + a.problem + JSON.stringify(a.button.rows())).not.toContain('NP' + i)
    expect(a.problem).toContain('1 SKUs hold 5,000 units')
  })
  it('overstock does not fire when only non-pushable SKUs are in excess', () => {
    expect(overstock(NP.map((c, i) => sku('NP' + i, c)), [])).toBeNull()
  })
  it('dead stock drops non-pushable sub-categories and does not fire on them alone', () => {
    const mk = (c, s) => ({ ...c, totalInvt: 9000, avgSale: 0, doi: 999, skus: [{ sku: s, totalInvt: 9000, avgSale: 0, doi: 999 }] })
    expect(deadStock(NP.map((c, i) => mk(c, 'NP' + i)))).toBeNull()
    const a = deadStock([...NP.map((c, i) => mk(c, 'NP' + i)), mk(SELL, 'SELL1')])
    expect(a.action).toContain('SELL1'); expect(a.problem).toContain('Posture: 9,000 units'); expect(a.action).not.toContain('NP0'); expect(JSON.stringify(a.button.rows())).not.toContain('NP')
  })
  it('the health feed has no overstock / dead card made of non-pushable SKUs only', () => {
    const skus = NP.map((c, i) => sku('NP' + i, c))
    const dead = NP.map((c, i) => ({ ...c, totalInvt: 9000, avgSale: 0, doi: 999, skus: [{ sku: 'NP' + i, totalInvt: 9000 }] }))
    const ids = buildHealthActions({ skus, locations: [], dead, oosRows: null }).map(a => a.id)
    expect(ids).not.toContain('inv-overstock'); expect(ids).not.toContain('inv-dead')
  })
})

describe('supply-side cards still list non-pushable stock', () => {
  it('raw stock not ready keeps spare parts and raw materials', () => {
    const skus = NP.map((c, i) => sku('NP' + i, c, { rawInvt: 500, rtdInvt: 0, stockStatus: 'Low' }))
    const a = rawNotReady(skus)
    expect(a.problem).toContain('3 SKUs hold 1,500 units of raw stock'); expect(a.button.rows().map(r => r.SKU).sort()).toEqual(['NP0', 'NP1', 'NP2'])
  })
  it('reorder of top sellers and lead-time cards keep them', () => {
    const skus = NP.map((c, i) => sku('NP' + i, c, { stockStatus: 'Critical', avgSale: 40, totalInvt: 0, doi: 0, inventoryShort: 900, leadTime: 60 }))
    expect(reorderTopSellers(skus).rows).toHaveLength(3)
    expect(leadLongerThanCover(skus).problem).toContain('3 selling SKUs')
  })
  it('website "live with no stock" keeps them (supply), "switch to Live" does not', () => {
    const w = (name, c, o) => ({ sku: name, ...c, stockStatus: 'Sufficient', websiteStatus: 'Stock Out', rtdInvt: 300, totalInvt: 300, avgSale: 5, d2cUnits365: 10, ...o })
    const live = buildWebsiteActions({ skus: NP.map((c, i) => w('NP' + i, c, { websiteStatus: 'Live', stockStatus: 'Critical', avgSale: 50 })) })
    expect(live.find(a => a.id === 'website-live-no-stock')).toBeTruthy()
    const out = buildWebsiteActions({ skus: [...NP.map((c, i) => w('NP' + i, c)), w('SELL1', SELL)] }).find(a => a.id === 'website-stockout-with-stock')
    expect(out.action).toContain('SELL1'); expect(out.action).not.toContain('NP')
    expect(buildWebsiteActions({ skus: NP.map((c, i) => w('NP' + i, c)) }).find(a => a.id === 'website-stockout-with-stock')).toBeUndefined()
  })
})

describe('ads scale card', () => {
  const fmt = v => `₹${Math.round(v)}`
  const row = (c, spend, revenue) => ({ category: c.category, subCategory: c.subCategory, spend, revenue, roas: revenue / spend })
  const build = rows => {
    const be = Object.fromEntries(rows.map(r => [r.subCategory, 3]))
    const watch = computeAdsRules({ rows, prevByProd: null, beRoasByProd: be, unattributed: 0, totalSpend: 0, fmt })
    return buildAdsActions(adsActionInput({ tab: null, start: '2026-12-01', end: '2026-12-11', productRows: rows, beByProd: be, prevByProd: null, unattributed: 0, totalSpend: 0, watch }))
  }
  it('never scales spend on a spare cover; still scales a sellable product', () => {
    const a = build([row(COVER, 100000, 800000), row(SELL, 100000, 800000)]).find(x => x.id.startsWith('ads-scale-products'))
    expect(a.action).toContain('Posture'); expect(a.action).not.toContain('Pillow Cover')
    expect(build([row(COVER, 100000, 800000)]).find(x => x.id.startsWith('ads-scale-products'))).toBeUndefined()
  })
})

describe('sales "check the listing" card', () => {
  const inv = { skus: [{ sku: 'C1', stockStatus: 'Sufficient', rtdInvt: 500, avgSale: 20 }, { sku: 'P1', stockStatus: 'Sufficient', rtdInvt: 500, avgSale: 20 }, { sku: 'C2', stockStatus: 'Critical', rtdInvt: 5, avgSale: 20 }] }
  const rows = [['C1', COVER], ['P1', SELL], ['C2', COVER]].map(([s, c]) => ({ sku: s, rev: 1e5, units: 1, ...c }))
  const channels = [{ id: 'amazon', name: 'Amazon', cur: { rev: 8e6, orders: 8000 }, prev: { rev: 10e6, orders: 8000 }, comparable: true, skuRows: rows, prevSkuRev: { C1: 1.2e6, P1: 1.2e6, C2: 1.2e6 }, ret: null, subCatMap: {}, reasons: [] }]
  const list = buildSalesActions({ channels, range: { start: '2026-12-01', end: '2026-12-11' }, prevRange: { start: '2026-11-11', end: '2026-11-21' }, inv, today: '2026-12-12', scope: 'amazon' })
  it('lists the sellable SKU for the listing check, not the cover; the cover stays in the reorder card', () => {
    const l = list.find(a => a.id === 'sales-amazon-sku-listing')
    expect(l.action).toContain('P1'); expect(l.action).not.toContain('C1')
    expect(list.find(a => a.id === 'sales-amazon-sku-stock').action).toContain('C2')
  })
})

describe('name rules (proposed): spare parts / covers / raw / bags are never pushed, sellable look-alikes are', () => {
  const np = (category, subCategory, sku) => isNonPushable({ category, subCategory, sku })
  it('excludes', () => {
    expect(np('Spare Parts', 'Wheel')).toBe(true)
    expect(np('Covers', 'Air Cushion Cover')).toBe(true)
    expect(np('Covers', 'Latex Pillow Cover')).toBe(true)
    expect(np('Mobility', 'Joystick Cover AC-FNN01')).toBe(true)
    expect(np('Mobility', 'Wheelchair Accessories', 'SPARE')).toBe(true)
    expect(np('Covers', 'Mattress Protector', 'FR-MP-GY-72X72-COVER')).toBe(true)
    expect(np('Mobility', 'Foldable Travel Wheelchair', 'FR-IMP-TW-BAG')).toBe(true)
    expect(np('Orthotics', 'Some Refill Pack')).toBe(true)
    expect(np('Raw Materials', 'Foam')).toBe(true)
  })
  it('keeps sellable products', () => {
    expect(np('Covers', 'Mattress Protector', 'FR-MP-GY-72X72')).toBe(false)
    expect(np('Covers', 'Mattress Protector - Bamboo Terry Fabric')).toBe(false)
    expect(np('Orthotics', 'Cast Covers')).toBe(false)
    expect(np('Mattress Topper', 'Ultimate Mattress Topper - Cooling Cover')).toBe(false)
    expect(np('Pillows', 'Deep Sleep Pillow with Polycotton Cover')).toBe(false)
    expect(np('Orthotics', 'Orthotics Heel Protector')).toBe(false)
  })
})
