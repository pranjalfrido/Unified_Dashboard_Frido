import { describe, it, expect } from 'vitest'
import { boughtCode, srcRangeOf, sourceOf, groupSourceOf, sourceRank, filterRows, kpis, valueBought, movementAll, movementBySub, savingsBySub, whereOf, boughtSplit, boughtByMonth } from './productCostViews.js'

// Items 11, 15, 16, 18, 19 (docs/PRODUCT_COST_REPORT.md, "Round 4").
describe('Source (item 11): sources bought from in the picked month range', () => {
  // Overall rows: domestic qty dq, import qty iq; carried rows have no qty and the source of the rate in use.
  const rows = [
    { k: 'DOM', m: '2026-09', qty: 10, dq: 10, src: 'domestic', rb: 'ledger' },
    { k: 'DOM', m: '2026-10', qty: 0, src: 'domestic', rb: 'carried', rf: '2026-09' },
    { k: 'BOTH', m: '2026-09', qty: 5, iq: 5, src: 'import', rb: 'ledger' },
    { k: 'BOTH', m: '2026-10', qty: 8, dq: 8, src: 'domestic', rb: 'ledger' },
    { k: 'MIX', m: '2026-10', qty: 6, dq: 2, iq: 4, src: 'both', rb: 'ledger' },
    { k: 'OLD', m: '2026-09', qty: 0, src: 'import', rb: 'carried', rf: '2026-05' },
    { k: 'OLD', m: '2026-10', qty: 0, src: 'import', rb: 'carried', rf: '2026-05' },
  ]
  const at = (k, m) => rows.find(r => r.k === k && r.m === m)
  it('single source: a SKU bought only domestic shows "Dom"', () => {
    const sr = srcRangeOf(rows, 'overall')
    expect(sr.DOM).toBe('D')
    expect(sourceOf(at('DOM', '2026-10'), sr)).toEqual({ codes: 'D', text: 'Dom', carried: false })
  })
  it('both: across months or in one month, in the fixed order "Dom, Imp"', () => {
    const sr = srcRangeOf(rows, 'overall')
    expect(sr.BOTH).toBe('DI'); expect(sr.MIX).toBe('DI')
    expect(sourceOf(at('BOTH', '2026-10'), sr).text).toBe('Dom, Imp')
    expect(sourceOf(at('MIX', '2026-10'), sr).text).toBe('Dom, Imp')
  })
  it('carried only: no purchase in the range → the source of the rate in use, marked carried', () => {
    const sr = srcRangeOf(rows, 'overall')
    expect(sr.OLD).toBeUndefined()
    expect(sourceOf(at('OLD', '2026-10'), sr)).toEqual({ codes: 'I', text: 'Imp', carried: true })
  })
  it('range change: October only drops September purchases (DOM becomes carried, BOTH becomes Dom)', () => {
    const sr = srcRangeOf(rows.filter(r => r.m === '2026-10'), 'overall')
    expect(sourceOf(at('DOM', '2026-10'), sr)).toEqual({ codes: 'D', text: 'Dom', carried: true })
    expect(sourceOf(at('BOTH', '2026-10'), sr)).toEqual({ codes: 'D', text: 'Dom', carried: false })
  })
  it('groups: union of bought sources; carried only when none of its SKUs was bought; sort ranks bought first', () => {
    const sr = srcRangeOf(rows, 'overall')
    expect(groupSourceOf([at('DOM', '2026-10'), at('OLD', '2026-10')], sr)).toEqual({ codes: 'D', text: 'Dom', carried: false })
    expect(groupSourceOf([at('DOM', '2026-10'), at('BOTH', '2026-10')], sr).text).toBe('Dom, Imp')
    expect(groupSourceOf([at('OLD', '2026-10')], sr)).toEqual({ codes: 'I', text: 'Imp', carried: true })
    expect(sourceRank(sourceOf(at('DOM', '2026-10'), sr))).toBeLessThan(sourceRank(sourceOf(at('OLD', '2026-10'), sr)))
  })
  it('Domestic and Import tabs: every purchase is that tab\'s source', () => {
    expect(boughtCode({ qty: 3, rb: 'ledger' }, 'domestic')).toBe('D')
    expect(boughtCode({ qty: 3, rb: 'ledger', landed: 10 }, 'import')).toBe('I')
    expect(boughtCode({ qty: 0, rb: 'carried' }, 'import')).toBe('')
  })
})

describe('Naming (item 15) and filters (item 19)', () => {
  const skus = { A: { name: 'Frido Secret Product Name', cat: 'Orthotics', sub: 'Belts' }, B: { name: 'Other', cat: 'Pillows', sub: 'Neck' } }
  const rows = [{ k: 'A', m: '2026-10', vendor: 'V1' }, { k: 'B', m: '2026-10', vendor: 'V2' }]
  it('a SKU is described as "Sub-category · Category"', () => {
    expect(whereOf(skus.A)).toBe('Belts · Orthotics')
  })
  it('search matches SKU code, sub-category and category, never the product name', () => {
    expect(filterRows(rows, skus, { search: 'secret' }).map(r => r.k)).toEqual([])
    expect(filterRows(rows, skus, { search: 'belts' }).map(r => r.k)).toEqual(['A'])
    expect(filterRows(rows, skus, { search: 'pillow' }).map(r => r.k)).toEqual(['B'])
    expect(filterRows(rows, skus, { search: 'b' }).map(r => r.k)).toEqual(['A', 'B'])
  })
  it('category / sub-category / vendor are multi-select lists (empty = all)', () => {
    expect(filterRows(rows, skus, { category: [], sub: [], vendor: [] })).toHaveLength(2)
    expect(filterRows(rows, skus, { category: ['Orthotics', 'Pillows'] })).toHaveLength(2)
    expect(filterRows(rows, skus, { category: ['Pillows'] }).map(r => r.k)).toEqual(['B'])
    expect(filterRows(rows, skus, { vendor: ['V1'] }).map(r => r.k)).toEqual(['A'])
    expect(filterRows(rows, skus, { category: 'Orthotics' }).map(r => r.k)).toEqual(['A']) // a plain string still works
  })
})

describe('Purchase spend KPI (item 18): the SKU table\'s Value bought basis', () => {
  it('equals Σ Value bought of the end month; the change needs the month before', () => {
    const rows = [
      { k: 'A', m: '2026-10', qty: 10, spend: 1000, cogs: 1 }, // domestic / Overall: spend
      { k: 'B', m: '2026-10', qty: 4, landed: 250, spend: 800, cogs: 1 }, // import: qty × landed
      { k: 'A', m: '2026-09', qty: 5, spend: 400, cogs: 1 },
    ]
    const k = kpis(rows, {}, [{ m: '2026-10', domestic: 99999, unmappedDomestic: 0 }], '2026-10', 0)
    expect(k.spend.value).toBe(valueBought(rows[0]) + valueBought(rows[1]))
    expect(k.spend.value).toBe(2000)
    expect(k.spend.delta).toBeCloseTo((2000 - 400) / 400, 10)
    expect(kpis(rows.slice(0, 2), {}, [], '2026-10', 0).spend.delta).toBeNull()
  })
})

describe('Cost movement and Vendor savings by sub-category (item 16)', () => {
  const skus = {
    A: { cat: 'Orthotics', sub: 'Belts', qty30: 30, rev30: 3000 },
    B: { cat: 'Orthotics', sub: 'Belts', qty30: 10, rev30: 1000 },
    C: { cat: 'Pillows', sub: 'Neck', qty30: 0, rev30: 0, qty60: 0, rev60: 0 },
  }
  const rows = [
    { k: 'A', m: '2026-10', cogs: 110, prev: 100, rate: 110, prevRate: 100, pack: 0, prevPack: 0 },
    { k: 'B', m: '2026-10', cogs: 180, prev: 200, rate: 180, prevRate: 200, pack: 0, prevPack: 0, vendor: 'V2', prevVendor: 'V1' },
    { k: 'C', m: '2026-10', cogs: 55, prev: 50, rate: 50, prevRate: 50, pack: 5, prevPack: 0 },
  ]
  it('SKU level keeps every SKU (no top-10 cut) with its cause', () => {
    const all = movementAll(rows, skus)
    expect(all.up.map(x => x.k)).toEqual(['A', 'C'])
    expect(all.down.map(x => x.k)).toEqual(['B'])
    expect(all.down[0].cause).toBe('Vendor')
  })
  it('sub-category change is weighted by units sold; equal weights when none sold; most common cause', () => {
    const by = movementBySub(rows, skus)
    // Belts: now (110×30 + 180×10)/40 = 127.5, prev (100×30 + 200×10)/40 = 125 → +2%
    const belts = by.up.find(x => x.sub === 'Belts')
    expect(belts.now).toBeCloseTo(127.5, 10); expect(belts.prev).toBeCloseTo(125, 10); expect(belts.dPct).toBeCloseTo(0.02, 10)
    expect(belts.nMoved).toBe(2); expect(belts.cat).toBe('Orthotics')
    expect(belts.skus.map(x => x.k)).toEqual(['A', 'B']) // largest change first (10% vs 10%: stable)
    const neck = by.up.find(x => x.sub === 'Neck')
    expect(neck.dPct).toBeCloseTo(0.1, 10); expect(neck.cause).toBe('Packaging')
    expect(by.down).toHaveLength(0)
  })
  it('vendor savings by sub-category: ₹ summed, best vendor by ₹ saving, rate range over its SKUs', () => {
    const list = [
      { sku: 'A', key: 'A', saving: 500, vendors: [{ vendor: 'V1', rate: 10 }, { vendor: 'V2', rate: 12 }] },
      { sku: 'B', key: 'B', saving: 900, vendors: [{ vendor: 'V3', rate: 20 }, { vendor: 'V1', rate: 25 }] },
      { sku: 'C', key: 'C', saving: 100, vendors: [{ vendor: 'V9', rate: 5 }, { vendor: 'V8', rate: 6 }] },
    ]
    const by = savingsBySub(list, skus)
    expect(by.map(x => x.sub)).toEqual(['Belts', 'Neck'])
    expect(by[0]).toMatchObject({ saving: 1400, n: 2, bestVendor: 'V3', lo: 10, hi: 25, cat: 'Orthotics' })
    expect(by[0].items.map(x => x.sku)).toEqual(['B', 'A'])
  })
})

describe('Where the money goes on the Value bought basis (final polish 1)', () => {
  it('splits each row into domestic + import that add up to Value bought; the end month bar equals the spend tile', () => {
    const rows = [
      { k: 'A', m: '2026-10', qty: 10, dq: 10, spend: 1000, src: 'domestic', cogs: 1 },
      { k: 'B', m: '2026-10', qty: 6, dq: 2, iq: 4, dRate: 100, iRate: 250, spend: 1200, src: 'both', cogs: 1 },
      { k: 'C', m: '2026-10', qty: 3, iq: 3, iRate: 300, spend: 900, src: 'import', cogs: 1 },
      { k: 'D', m: '2026-10', qty: 0, src: 'domestic', rb: 'carried', cogs: 1 },
      { k: 'A', m: '2026-09', qty: 5, dq: 5, spend: 400, src: 'domestic', cogs: 1 },
    ]
    for (const r of rows) { const [a, b] = boughtSplit(r, 'overall'); expect(a + b).toBeCloseTo(valueBought(r), 9) }
    expect(boughtSplit(rows[1], 'overall')).toEqual([200, 1000])
    const bars = boughtByMonth(rows, ['2026-09', '2026-10'], 'overall')
    expect(bars[1]).toEqual({ m: '2026-10', domestic: 1200, import: 1900, total: 3100 })
    expect(bars[1].total).toBe(kpis(rows, {}, [], '2026-10', 0).spend.value)
    expect(boughtSplit({ qty: 2, landed: 50 }, 'import')).toEqual([0, 100])
    expect(boughtSplit({ qty: 2, spend: 80 }, 'domestic')).toEqual([80, 0])
  })
})
