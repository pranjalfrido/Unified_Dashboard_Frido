import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  reorderTopSellers, transferBeforeBuy, overstock, deadStock, allocationOffBand, rawNotReady, leadLongerThanCover,
  oosReorderFirst, oosLongOut, oosButStock, oosDataCheck, buildHealthActions, buildOosActions, coveredLines, HEALTH_LINE_COVERED, OOS_LINE_COVERED,
  vendorRejection, overInwarded, unmappedVendors, buildInwardActions, buildIncomingActions, buildSalesAllocActions, salesCovered, INWARD_LINE_COVERED,
  aspMapOf,
} from './inventoryActionRules.js'
import { rankActions, isDataCheck } from '../actions/actionModel.js'
import ActionList from '../actions/ActionCard.jsx'
import { healthLines } from './desktop/health/healthInsights.js'
import { oosLines } from './desktop/oos/oosInsights.js'
import { inwardInsights } from './desktop/inward/inwardInsights.js'
import { ACTION_INVENTORY as A } from '../config/metricTargets.js'

const loc = (location, totalInvt, avgSale, stockStatus, extra = {}) => ({ location, totalInvt, avgSale, stockStatus, doi: avgSale ? Math.floor(totalInvt / avgSale) : null, rtdInvt: extra.rtdInvt ?? totalInvt, ...extra })
const sku = (name, o = {}) => ({ sku: name, skuKey: name, category: 'Orthotics', subCategory: 'Posture', totalInvt: 100, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 100, avgSale: 10, doi: 10, stockStatus: 'Low', leadTime: 15, inventoryShort: 200, locations: [], ...o })

describe('H1 reorder top sellers', () => {
  const skus = [
    sku('A', { avgSale: 373, totalInvt: 6880, doi: 10, inventoryShort: 4303, stockStatus: 'Low', locations: [loc('PNQ', 100, 200, 'Low'), loc('KOL', 6000, 50, 'Excess')] }),
    sku('B', { avgSale: 96, totalInvt: 0, doi: 0, stockStatus: 'Critical', inventoryShort: 2851, leadTime: 60 }),
    sku('C', { avgSale: 50, stockStatus: 'Sufficient', inventoryShort: 900 }),
    sku('D', { avgSale: 1, stockStatus: 'Low', inventoryShort: 10 }),
  ]
  it('fires for top sellers that are Low / Critical / OOS, with N and "or transfer from"', () => {
    const { action: a } = reorderTopSellers(skus)
    expect(a.id).toBe('inv-reorder'); expect(a.severity).toBe('bad'); expect(a.owner).toBe('Supply')
    expect(a.problem).toContain('2 of your top 50 sellers'); expect(a.action).toContain('Posture · A 4,303 (or transfer from KOL)'); expect(a.action).toContain('Posture · B 2,851'); expect(a.action).toContain('(before open POs / inbound)')
    expect(a.button.kind).toBe('export'); expect(a.button.rows()[0]).toMatchObject({ SKU: 'A', 'Reorder units (before open POs / inbound)': 4303, 'Or transfer from': 'KOL' })
  })
  it('does not fire when every top seller is Sufficient, and ignores a reorder under the minimum units', () => {
    expect(reorderTopSellers([sku('C', { stockStatus: 'Sufficient' })]).action).toBeNull()
    expect(reorderTopSellers([sku('D', { avgSale: 5, inventoryShort: A.reorderMinUnits - 1 })]).action).toBeNull()
  })
  it('only the top 50 by avg sale count', () => {
    const many = Array.from({ length: 60 }, (_, i) => sku(`S${i}`, { avgSale: 1000 - i, stockStatus: 'Sufficient', inventoryShort: 500 }))
    many.push(sku('LOWSELL', { avgSale: 1, stockStatus: 'Critical', inventoryShort: 900 }))
    expect(reorderTopSellers(many).action).toBeNull()
  })
  it('puts a ₹ impact only when the ASP is known', () => {
    expect(reorderTopSellers(skus).action.impactInr).toBeNull()
    expect(reorderTopSellers(skus, { asp: new Map([['A', 500]]) }).action.impactInr).toBe(373 * 500 * 7)
  })
})

describe('H2 transfer before buying / H8 lead time', () => {
  const s = sku('T', { avgSale: 30, stockStatus: 'Sufficient', locations: [loc('MUM', 0, 55, 'Critical'), loc('KOL', 6516, 65, 'Excess')] })
  it('fires when one warehouse is short and another holds Excess; qty is capped by what the donor can spare', () => {
    const a = transferBeforeBuy([s])
    expect(a.severity).toBe('warn'); expect(a.action).toContain('T KOL to MUM')
    expect(a.button.rows()[0]['Transfer units']).toBe(1650) // need 30 x 55, spare 6516 - 45 x 65 = 3591
  })
  it('does not fire without an Excess donor of at least 500 units, or when H1 already names the SKU', () => {
    expect(transferBeforeBuy([sku('T', { locations: [loc('MUM', 0, 55, 'Critical'), loc('KOL', 400, 5, 'Excess')] })])).toBeNull()
    expect(transferBeforeBuy([s], { skip: new Set(['T']) })).toBeNull()
  })
  it('lead time longer than cover: Critical/OOS selling SKUs, not the ones H1 named', () => {
    const l = sku('L', { avgSale: 18, stockStatus: 'Critical', leadTime: 60, doi: 1, productSource: 'Imported' })
    expect(leadLongerThanCover([l]).problem).toContain('1 selling SKUs')
    expect(leadLongerThanCover([l], { skip: new Set(['L']) })).toBeNull()
    expect(leadLongerThanCover([sku('M', { avgSale: 2, stockStatus: 'Critical', leadTime: 60, doi: 1 })])).toBeNull() // under 5 a day
    expect(leadLongerThanCover([sku('N', { avgSale: 18, stockStatus: 'Low', leadTime: 60, doi: 1 })])).toBeNull()
  })
})

describe('H3 overstock and dead stock', () => {
  const skus = [sku('X1', { stockStatus: 'Excess', totalInvt: 15000, doi: 50 }), sku('X2', { stockStatus: 'Excess', totalInvt: 900 }), sku('D1', { stockStatus: 'Excess', totalInvt: 23199, doi: 11599 })]
  const locations = [loc('KOL', 1000, 12, 'Excess'), loc('PNQ', 800, 30, 'Sufficient')]
  it('names Excess SKUs of 1,000+ units, the warehouses in Excess, and leaves dead-stock SKUs to the dead card', () => {
    const a = overstock(skus, locations, { deadSkus: new Set(['D1']) })
    expect(a.problem).toContain('1 SKUs hold 15,000 units'); expect(a.problem).toContain('1 of 2 warehouses are in Excess'); expect(a.action).toContain('X1')
    expect(a.action).not.toContain('D1'); expect(a.impactInr).toBeNull()
  })
  it('does not fire without an Excess SKU of 1,000+ units', () => { expect(overstock([skus[1]], locations)).toBeNull() })
  const dead = [{ category: 'Personal Care', subCategory: 'Cold & Hot Therapy Cap', totalInvt: 51008, avgSale: 19, doi: 2684, skus: [{ sku: 'FR-CHTC-PNK1', totalInvt: 23199, avgSale: 2, doi: 11599 }] }]
  it('dead stock names the sub-categories and the biggest SKUs; hides under the minimum units', () => {
    expect(deadStock(dead).problem).toContain('Cold & Hot Therapy Cap: 51,008 units'); expect(deadStock(dead).action).toContain('FR-CHTC-PNK1')
    expect(deadStock([{ ...dead[0], totalInvt: 50 }])).toBeNull(); expect(deadStock([])).toBeNull()
  })
})

describe('H4 allocation, H7 raw not ready', () => {
  const locs = [loc('PNQ', 505748, 2790, 'Excess', { allocationPct: 121 }), loc('GGN', 400000, 2731, 'Excess', { allocationPct: 168 }), loc('CHN', 910, 64, 'Low', { allocationPct: 1 }), loc('MUM', 5000, 792, 'Sufficient', { allocationPct: 70.2 })]
  it('names warehouses outside the band that have real volume; CHN (64 a day) is noise', () => {
    const a = allocationOffBand(locs)
    expect(a.problem).toContain('PNQ (121%)'); expect(a.problem).toContain('GGN (168%)'); expect(a.problem).not.toContain('CHN'); expect(a.severity).toBe('warn')
  })
  it('red when a warehouse with volume ships under 70%; silent inside the band or below the volume floor', () => {
    expect(allocationOffBand([loc('MUM', 5000, 800, 'Low', { allocationPct: 60 })]).severity).toBe('bad')
    expect(allocationOffBand([locs[3]])).toBeNull(); expect(allocationOffBand([locs[2]])).toBeNull()
  })
  it('raw stock not ready: raw >= 500 and ready under 7 days of sale', () => {
    const a = rawNotReady([sku('R1', { rawInvt: 10350, rtdInvt: 0, avgSale: 260 }), sku('R2', { rawInvt: 30000, rtdInvt: 90000, avgSale: 100 }), sku('R3', { rawInvt: 400, rtdInvt: 0, avgSale: 50 })])
    expect(a.severity).toBe('bad'); expect(a.problem).toContain('1 SKUs hold 10,350 units'); expect(a.action).toContain('R1')
    expect(rawNotReady([sku('R2', { rawInvt: 30000, rtdInvt: 90000, avgSale: 100 })])).toBeNull()
  })
})

describe('Out-of-stock loss', () => {
  const oos = (name, o = {}) => ({ sku: name, skuKey: name, name: name, category: 'Ergo Furniture', subCategory: 'Chairs', daysOos: 10, dailyLoss: 5000, lossToDate: 50000, asp: 5000, avgDailySale: 1, leadTime: 30, ...o })
  const rows = [oos('FR-AMEC-B1', { dailyLoss: 73100, lossToDate: 900000 }), oos('B', { dailyLoss: 53900 }), ...Array.from({ length: 8 }, (_, i) => oos(`C${i}`))]
  it('O1: reorder first, top 10 by daily loss, ₹ = a week of the daily loss', () => {
    const a = oosReorderFirst(rows)
    expect(a.problem).toContain('10 selling SKUs are out of stock'); expect(a.action).toContain('FR-AMEC-B1 (₹73.1\u00a0K a day)')
    expect(a.impactInr).toBe(rows.reduce((s, r) => s + r.dailyLoss, 0) * 7); expect(a.button.rows()).toHaveLength(10); expect(a.button.rows()[0].Priority).toBe(1)
  })
  it('O1 below the ₹ materiality floor, or with no rows, does not show', () => {
    expect(oosReorderFirst([oos('tiny', { dailyLoss: 100 })])).toBeNull(); expect(oosReorderFirst([])).toBeNull()
  })
  it('O2: 5+ SKUs out for over 30 days; fewer is not a pattern', () => {
    const long = Array.from({ length: 5 }, (_, i) => oos(`L${i}`, { daysOos: 60 + i, leadTime: i ? 30 : null, lossToDate: 100000 }))
    const a = oosLongOut([...long, oos('short')])
    expect(a.problem).toContain('5 SKUs have been out of stock for over 30 days'); expect(a.why).toContain('1 of them have no lead time'); expect(a.owner).toBe('Category')
    expect(oosLongOut(long.slice(0, 4))).toBeNull()
  })
  const inv = [sku('FR-AMEC-B1', { totalInvt: 97, rtdInvt: 97, locations: [loc('PNQ', 97, 3, 'Excess')] }), sku('FR-3DPPC-B1', { totalInvt: 5, rtdInvt: 0 })]
  it('O3: on the OOS list yet stock exists; ignores a handful of units', () => {
    const a = oosButStock(rows, inv)
    expect(a.problem).toContain('1 SKUs on the out-of-stock list still show 97 units'); expect(a.action).toContain('FR-AMEC-B1 (97 units at PNQ)'); expect(a.owner).toBe('Ops')
    expect(oosButStock(rows, [sku('FR-AMEC-B1', { totalInvt: 5 })])).toBeNull()
  })
  it('O5 data check is grey, owner Data, never a business action', () => {
    const d = oosDataCheck([oos('ZZ', { name: null, category: 'Uncategorized' }), oos('ok')])
    expect(isDataCheck(d)).toBe(true); expect(d.owner).toBe('Data'); expect(d.impactInr).toBeNull()
    expect(oosDataCheck([oos('ok')])).toBeNull()
  })
  it('the Health list takes OOS cards only after the OOS file has loaded', () => {
    expect(buildHealthActions({ skus: inv, locations: [], dead: [], oosRows: null }).some(a => a.id === 'inv-oos-reorder')).toBe(false)
    expect(buildHealthActions({ skus: inv, locations: [], dead: [], oosRows: rows }).map(a => a.id)).toEqual(expect.arrayContaining(['inv-oos-reorder', 'inv-oos-has-stock']))
    expect(buildOosActions({ rows }).map(a => a.id)).toContain('inv-oos-reorder')
  })
})

describe('Inward', () => {
  // 30-day shape: 24 Nov - 23 Dec. One real vendor over the limit, one pseudo vendor, one internal.
  const v30 = [
    { vendor: 'Kiyoshi Chemicals', sourceType: 'Domestic', units: 1971, rejected: 512, rejectionPct: 20.6, lastGrn: '2026-12-20' },
    { vendor: 'b2b_retrun_and_excess_qty', sourceType: 'Domestic', units: 1000, rejected: 200, rejectionPct: 16.7 },
    { vendor: 'BLR_INTERNAL', sourceType: 'Inhouse', units: 9000, rejected: 120, rejectionPct: 1.3 },
    { vendor: 'M-Fab Pvt Ltd', sourceType: 'Domestic', units: 40000, rejected: 100, rejectionPct: 0.2 },
  ]
  // 1-12 Dec shape: nobody over 3%.
  const v12 = [{ vendor: 'Kiyoshi Chemicals', sourceType: 'Domestic', units: 1040, rejected: 20, rejectionPct: 1.9 }, { vendor: 'K G Shoe Exports', sourceType: 'Domestic', units: 1693, rejected: 16, rejectionPct: 0.9 }]
  it('vendor rejection fires on the 30-day shape (Kiyoshi 20.6%), excluding pseudo / internal vendors', () => {
    const a = vendorRejection(v30)
    expect(a.severity).toBe('bad'); expect(a.problem).toContain('Kiyoshi Chemicals 20.6% (512 of 2,483 units)'); expect(a.problem).not.toContain('b2b_retrun'); expect(a.action).toContain('hold the next PO for Kiyoshi Chemicals')
    expect(a.button.rows()).toHaveLength(1)
  })
  it('does not fire on the 1-12 Dec shape, nor below 500 received units', () => {
    expect(vendorRejection(v12)).toBeNull()
    expect(vendorRejection([{ vendor: 'Small Co', units: 100, rejected: 50, rejectionPct: 33 }])).toBeNull()
  })
  it('between 3% and 10% the card is amber', () => { expect(vendorRejection([{ vendor: 'V', units: 2000, rejected: 100, rejectionPct: 4.8 }]).severity).toBe('warn') })
  const skus = [{ sku: 'FR-OPPC-XL1', units: 13080, salesUnits: 2399 }, { sku: 'FR-TNP-WC-CB1', units: 11591, salesUnits: 1350 }, { sku: 'OK', units: 5000, salesUnits: 4000 }, { sku: 'SMALL', units: 1500, salesUnits: 0 }]
  it('over-inwarding: 2,000+ units in and under 25% sold; names the main vendor when known', () => {
    const a = overInwarded(skus, { mainVendorOf: s => (s.sku === 'FR-OPPC-XL1' ? 'M-Fab' : null) })
    expect(a.problem).toContain('2 SKUs took in 24,671 units but sold only 3,749'); expect(a.action).toContain('FR-OPPC-XL1 (in 13,080, sold 2,399, M-Fab)')
    expect(overInwarded([skus[2], skus[3]])).toBeNull()
  })
  it('unmapped vendors are a Data check, not an action; hidden below the floor', () => {
    const data = { kpis: { cur: { units: 203493 } }, vendors: [{ vendor: 'SHANGHAI ICE', sourceType: 'Unmapped', units: 10000, grns: 2 }], sourceMix: [{ sourceType: 'Domestic', units: 184536 }, { sourceType: 'Unmapped', units: 18957 }], skus: [] }
    const d = unmappedVendors(data)
    expect(isDataCheck(d)).toBe(true); expect(d.problem).toContain('18,957 units (9% of inward)')
    expect(unmappedVendors({ ...data, sourceMix: [{ sourceType: 'Domestic', units: 200000 }, { sourceType: 'Unmapped', units: 50 }] })).toBeNull()
    expect(buildInwardActions({ data }).some(isDataCheck)).toBe(true)
    expect(buildInwardActions({ data: {} })).toEqual([])
  })
  it('the old rejection / unmapped sentences go when their card shows (same numbers elsewhere untouched)', () => {
    const data = { kpis: { cur: { units: 238454, ratio: 0.99, rejected: 600, rejectionPct: 3.5 }, prev: { units: 389000 } }, vendors: v30, skus: [], sourceMix: [{ sourceType: 'Domestic', units: 150000, grns: 100 }, { sourceType: 'Unmapped', units: 18957, grns: 10 }] }
    const acts = buildInwardActions({ data })
    const skip = coveredLines(acts, INWARD_LINE_COVERED)
    expect(inwardInsights(data).some(l => l.id === 'rejection')).toBe(true)
    expect(inwardInsights(data, skip).some(l => l.id === 'rejection' || l.id === 'unmapped')).toBe(false)
    expect(inwardInsights(data, skip).length % 2).toBe(0)
  })
})

describe('Incoming (expected dates)', () => {
  const line = (o = {}) => ({ vendor: 'V1', po: 'PO1', sku: 'S1', status: 'stale', pending: 500, overdueDays: 40, unit: 'pcs', eta: '2026-11-01', ...o })
  it('overdue pieces by vendor with the PO list; red when a line has had no GRN in 30 days', () => {
    const [a] = buildIncomingActions({ lines: [line(), line({ po: 'PO2', status: 'arriving', overdueDays: 5 }), line({ vendor: 'V2', pending: 100 }), line({ status: 'due30' })], vendorPerf: { V1: { fill: 0.62 } } })
    expect(a.severity).toBe('bad'); expect(a.problem).toContain('1 vendor is past the expected date on 1,000 pieces'); expect(a.why).toContain('62%'); expect(a.button.rows()).toHaveLength(2)
  })
  it('nothing overdue, or below the minimum pieces, or unit unclear: no card', () => {
    expect(buildIncomingActions({ lines: [line({ status: 'due30' })] })).toEqual([]); expect(buildIncomingActions({ lines: [line({ pending: 50 })] })).toEqual([])
    expect(buildIncomingActions({ lines: [line({ unit: 'unclear' })] })).toEqual([]); expect(buildIncomingActions({})).toEqual([])
  })
})

describe('Sales & allocation', () => {
  const fs = { hasStock: true, total: 120000, ready: 17203, none: 37565 }
  const lists = { avoidSku: [{ sku: 'FR-CCASS-07-OG1', subCategory: 'Slippers', nearest: 'PNQ', loc: 'GGN', qty: 708, rev: 400000 }], placeSku: [{ sku: 'FR-TNP-WC-W1', subCategory: 'Pillow', nearest: 'PNQ', loc: 'GGN', qty: 1338, rev: 600000 }] }
  const regions = [{ code: 'CHN', demand: 5433, none: 5303 }]
  it('routing fix fires under the fill target with 500+ avoidable units, and covers the "fill" line', () => {
    const acts = buildSalesAllocActions({ fs, lists, regions, swap: { a: 'PNQ', b: 'GGN', ab: 16496, ba: 12510, min: 12510 }, fillRate: 0.5 })
    const r = acts.find(a => a.id === 'inv-route'), p = acts.find(a => a.id === 'inv-place')
    expect(r.owner).toBe('Ops'); expect(r.problem).toContain('17,203 units (14%)'); expect(r.action).toContain('FR-CCASS-07-OG1 (PNQ region from GGN, 708)')
    expect(p.owner).toBe('Supply'); expect(p.action).toContain('rebalance PNQ and GGN'); expect(p.why).toContain('Chennai 5,303 of 5,433')
    expect([...salesCovered(acts)].sort()).toEqual(['fill', 'gap', 'swap'])
  })
  it('does not fire at or above the target fill rate, or below the minimum units', () => {
    expect(buildSalesAllocActions({ fs, lists, regions, fillRate: 0.92 }).some(a => a.id === 'inv-route')).toBe(false)
    expect(buildSalesAllocActions({ fs: { ...fs, ready: 100, none: 100 }, lists, regions, fillRate: 0.5 })).toEqual([])
    expect(buildSalesAllocActions({ fs: { ...fs, hasStock: false }, lists, fillRate: 0.5 })).toEqual([])
  })
  it('surge cover: last-day sale at least doubled and ready stock under 3 days', () => {
    const riser = { sku: 'FR-IMP-EHP1', compareVal: 49, lastVal: 1883 }
    const health = [sku('FR-IMP-EHP1', { rtdInvt: 0, rawInvt: 10350, totalInvt: 10350 })]
    const [a] = buildSalesAllocActions({ riserSkus: [riser, { sku: 'SLOW', compareVal: 100, lastVal: 150 }], healthSkus: [...health, sku('SLOW', { rtdInvt: 0 })] })
    expect(a.id).toBe('inv-surge'); expect(a.severity).toBe('bad'); expect(a.why).toContain('49 to 1,883'); expect(a.why).toContain('10,350 units sit raw'); expect(a.action).toContain('Release the raw stock')
    expect(buildSalesAllocActions({ riserSkus: [riser], healthSkus: [sku('FR-IMP-EHP1', { rtdInvt: 9000 })] })).toEqual([])
  })
})

describe('ranking, line replacement, render', () => {
  it('ranks bad before warn and ₹ inside a severity; data checks last', () => {
    const acts = rankActions(buildOosActions({ rows: [{ sku: 'ZZ', name: null, category: 'Uncategorized', dailyLoss: 90000, lossToDate: 1e6, daysOos: 40 }] }))
    expect(acts.map(a => a.id)).toEqual(['inv-oos-reorder', 'inv-oos-data'])
  })
  it('Health: a sentence is dropped only when its card shows; counts stay even; numbers elsewhere untouched', () => {
    const locations = [loc('PNQ', 505748, 2790, 'Excess', { allocationPct: 121 }), loc('GGN', 400000, 2731, 'Excess', { allocationPct: 168 }), loc('KOL', 20000, 900, 'Excess', { allocationPct: 85 })]
    const skus = [sku('X1', { stockStatus: 'Excess', totalInvt: 15000, doi: 50 })]
    const oosSummary = { skus: 107, loss: 9990000, daily: 520000 }
    const acts = buildHealthActions({ skus, locations, dead: [], oosRows: [{ sku: 'q', category: 'c', dailyLoss: 90000, lossToDate: 1e6, daysOos: 5 }] })
    const covered = coveredLines(acts, HEALTH_LINE_COVERED)
    expect(covered.has('alloc')).toBe(true); expect(covered.has('excess')).toBe(true); expect(covered.has('oos')).toBe(true)
    const before = healthLines({ locations, skus, dead: [], oosSummary }), after = healthLines({ locations, skus, dead: [], oosSummary, skip: covered })
    expect(before.some(l => l.id === 'alloc')).toBe(true); expect(after.some(l => ['alloc', 'excess', 'oos'].includes(l.id))).toBe(false)
    expect(after.length % 2).toBe(0)
    // nothing covered -> the page is unchanged
    expect(healthLines({ locations, skus, dead: [], oosSummary, skip: new Set() }).map(l => l.text)).toEqual(before.map(l => l.text))
  })
  it('OOS tab: per-day and long lines go when their cards show', () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ sku: `S${i}`, category: 'Ergo', subCategory: 'x', daysOos: 40, dailyLoss: 20000, lossToDate: 800000, name: 'n' }))
    const acts = buildOosActions({ rows })
    const skip = coveredLines(acts, OOS_LINE_COVERED)
    expect(oosLines({ rows, byCat: [['Ergo', 4800000]] }).some(l => l.id === 'perday')).toBe(true)
    expect(oosLines({ rows, byCat: [['Ergo', 4800000]], skip }).some(l => l.id === 'perday' || l.id === 'long')).toBe(false)
  })
  it('renders desktop and phone cards with the problem, the action and the button', () => {
    const acts = buildHealthActions({ skus: [sku('A', { avgSale: 373, stockStatus: 'Critical', inventoryShort: 4303 })], locations: [], dead: [], oosRows: null })
    const d = renderToStaticMarkup(h(ActionList, { actions: acts, phone: false })), p = renderToStaticMarkup(h(ActionList, { actions: acts, phone: true }))
    for (const html of [d, p]) { expect(html).toContain('top 50 sellers'); expect(html).toContain('Reorder 4,303 units'); expect(html).toContain('Export PO draft') }
    expect(p).toContain('ac ph')
  })
})

describe('round 2: names, ₹ at risk, "before open POs / inbound"', () => {
  it('stock-out cards carry ₹ a week at risk: own ASP, else the sub-category median ASP', () => {
    const skus = [sku('A', { avgSale: 100, stockStatus: 'Critical', inventoryShort: 3000 }), sku('B', { avgSale: 50, stockStatus: 'Critical', inventoryShort: 1500 })]
    const oos = [{ sku: 'A', subCategory: 'Posture', asp: 400, dailyLoss: 1, lossToDate: 1 }, { sku: 'Z', subCategory: 'Posture', asp: 600, dailyLoss: 1, lossToDate: 1 }]
    const a = reorderTopSellers(skus, { asp: aspMapOf(oos, skus) }).action
    expect(a.impactInr).toBe(100 * 400 * 7 + 50 * 600 * 7) // B has no own ASP: median of Posture rows (600)
    expect(reorderTopSellers(skus).action.impactInr).toBeNull() // no OOS rows: no ₹, never a guess
  })
  it('names carry product + code and unit counts say they are before open POs', () => {
    const a = oosReorderFirst([{ sku: 'FR-TNP-SB1', name: 'Heel Protector', category: 'c', dailyLoss: 90000, lossToDate: 1e6, daysOos: 5 }])
    expect(a.action).toContain('Heel Protector · FR-TNP-SB1')
    expect(a.button.rows()[0]['Suggested qty (30 days, before open POs / inbound)']).toBeDefined()
  })
  it('Health with 8+ cards shows 6, then Show all N', () => {
    const acts = Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, page: 'inventory', severity: 'warn', owner: 'Supply', problem: `P${i}`, action: 'Do', why: 'w', impactInr: 1e6 - i }))
    const html = renderToStaticMarkup(h(ActionList, { actions: acts }))
    expect(html).toContain('Show all 9'); expect((html.match(/P\d/g) || []).length).toBe(6)
  })
})

describe('round 3: ₹ basis (impactKind + impactPer) is explicit on every card with a ₹', () => {
  const KINDS = ['loss', 'atRisk', 'held', 'value'], PERS = ['day', 'week', 'month', 'once']
  it('stock-out / reorder cards are atRisk per week; OOS loss cards are loss per week', () => {
    const skus = [sku('A', { avgSale: 100, stockStatus: 'Critical', inventoryShort: 3000, leadTime: 60, doi: 1 })]
    const oos = [{ sku: 'A', name: 'N', category: 'c', subCategory: 'Posture', asp: 400, dailyLoss: 90000, lossToDate: 1e6, daysOos: 40, avgDailySale: 3 }]
    const acts = buildHealthActions({ skus, locations: [], dead: [], oosRows: oos })
    const by = id => acts.find(a => a.id === id)
    expect(by('inv-reorder')).toMatchObject({ impactKind: 'atRisk', impactPer: 'week' })
    expect(by('inv-oos-reorder')).toMatchObject({ impactKind: 'loss', impactPer: 'week' })
    const withInr = [...acts, ...buildOosActions({ rows: oos })].filter(a => a.impactInr != null)
    expect(withInr.length).toBeGreaterThan(1)
    for (const a of withInr) { expect(KINDS).toContain(a.impactKind); expect(PERS).toContain(a.impactPer); expect(a.impactKind === 'held' ? a.impactPer === 'once' : true).toBe(true) }
  })
})
