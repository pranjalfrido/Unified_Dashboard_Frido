import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { trendsRows, monthsUsedText, yoyWindows, yoyFromWeeks } from './trends.js'
import { fixtureSummary as FS } from './fixtures.js'

const S = typeof FS === "function" ? FS() : FS
describe('trendsRows', () => {
  it('category rows carry both growth kinds and own seasonality', () => {
    const rows = trendsRows(S, 'category')
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) { expect(r).toHaveProperty('lfl'); expect(r).toHaveProperty('total'); if (r.season) expect(r.season).toHaveLength(12) }
  })
  it('product rows = one per product, use product growth fn when given', () => {
    const rows = trendsRows(S, 'product', { productGrowth: () => ({ lfl: { last30: 0.1, lastQuarter: 0.2, trend12m: 0.3 }, total: { last30: 0.4, lastQuarter: 0.5, trend12m: 0.6 } }) })
    expect(rows.length).toBe(new Set(S.skus.filter(s => !s.notForSale).map(s => s.product)).size)
    expect(rows[0].lfl.last30).toBe(0.1); expect(rows[0].total.last30).toBe(0.4); expect(rows[0].trend12m).toBe(0.3)
  })
  it('sku rows are labelled SKU code · sub-category, never the item name', () => {
    const rows = trendsRows(S, 'sku')
    const s = S.skus.find(x => !x.notForSale)
    const r = rows.find(x => x.key === s.sku)
    expect(r.label).toBe(`${s.sku} · ${s.subCategory}`)
    expect(r.label.startsWith(s.sku)).toBe(true)
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].rev12m).toBeGreaterThanOrEqual(rows[i].rev12m)
  })
  it('falls back to a local product growth without productGrowth', () => {
    const rows = trendsRows(S, 'product')
    expect(rows.every(r => r.total.last30 === null)).toBe(true)
  })
})
describe('category growth uses the real payload keys', () => {
  it('reads likeForLike30 / total30 / likeForLikeQ / totalQ', () => {
    const sm = { skus: [{ sku: 'A', product: 'Cushions::X', category: 'Cushions', rev12m: 5 }], seasonality: {}, growth: { byCategory: { Cushions: { likeForLike30: 0.0996, total30: 0.3699, likeForLikeQ: 0.1208, totalQ: 0.4103 } } } }
    const r = trendsRows(sm, 'category')[0]
    expect(r.lfl).toEqual({ last30: 0.0996, lastQuarter: 0.1208 })
    expect(r.total).toEqual({ last30: 0.3699, lastQuarter: 0.4103 })
  })
})
describe('months text', () => {
  it('windows are complete months', () => {
    const w = yoyWindows('2026-12-29')
    expect(w.cur).toEqual(['2025-12', '2026-11']); expect(w.prev).toEqual(['2024-12', '2025-11'])
  })
  it('states the range from the data', () => {
    const t = monthsUsedText({ asOf: '2026-12-29', firstSalesDate: '2022-02-12', firstStockDate: '2024-05-03' })
    expect(t).toContain('May 2024 – Nov 2026')
  })
})
describe('yoyFromWeeks', () => {
  it('rate-based yoy', () => {
    const wk = [{ w: '2025-03-03', units: 100, inStockDays: 7 }, { w: '2026-03-02', units: 200, inStockDays: 7 }, { w: '2026-04-06', units: 0, inStockDays: 0 }]
    const r = yoyFromWeeks([wk], '2026-12-29')
    expect(r.yoy).toBeCloseTo(1, 5); expect(r.cur.units).toBe(200); expect(r.prev.units).toBe(100)
  })
})
const root = path.resolve(import.meta.dirname || '.', '../../api/data/demand')
const sumPath = path.join(root, 'summary.json.gz')
// Sales-page check: the Sales tab's own SQL (api/bq.js -> api/_bq.js buildQuery, intlRupees) for Dec 2025 - Nov 2026 vs Dec 2024 - Nov 2025 (all channels, all statuses, gross inc GST).
// Snapshot refreshed 31 Dec 2026 (r10): the payload generator and a live run of the Sales-tab SQL agree exactly for the prior-year window (Pillows 737,453; Cushions 426,681). The 30 Dec snapshot was 2 units lower
// because order rows in the CLOSED Dec 2024 - Nov 2025 window were still being corrected upstream (late status/qty edits in the fact table). Compared only while the payload's windows are unchanged.
const SALES_PAGE = { windows: { thisStart: '2025-12-01', thisEnd: '2026-11-30', lastStart: '2024-12-01', lastEnd: '2025-11-30' }, all: { unitsThis: 4898742, unitsLast: 2491689, revThis: 6443299052, revLast: 3563612610 }, cats: { Cushions: [457904, 426681, 657973265, 664496057], Insoles: [350872, 445939, 251191641, 278659472], Pillows: [1027786, 737453, 1037916102, 929186066], Footwear: [1121466, 196668, 1465509253, 225008142] } }
describe('real payload: units and gross revenue YoY equal the Sales page', () => {
  const real = fs.existsSync(sumPath) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(sumPath))) : null
  const same = !!real?.salesYoY && JSON.stringify(real.salesYoY.windows) === JSON.stringify(SALES_PAGE.windows)
  it.skipIf(!same)('all categories', () => {
    for (const k of Object.keys(SALES_PAGE.all)) expect(Math.abs(real.salesYoY.all[k] - SALES_PAGE.all[k])).toBeLessThanOrEqual(1)
  })
  for (const [cat, [uT, uL, rT, rL]] of Object.entries(SALES_PAGE.cats)) {
    it.skipIf(!same)(cat, () => {
      const c = real.salesYoY.byCategory[cat]
      expect(c.unitsThis).toBe(uT); expect(c.unitsLast).toBe(uL); expect(Math.abs(c.revThis - rT)).toBeLessThanOrEqual(1); expect(Math.abs(c.revLast - rL)).toBeLessThanOrEqual(1)
      const row = trendsRows(real, 'category').find(x => x.key === cat)
      expect(row.sales.unitsYoy).toBeCloseTo(uT / uL - 1, 3); expect(row.sales.revYoy).toBeCloseTo(rT / rL - 1, 3)
    })
  }
})

describe('Spare Parts are not a Trends category; for-sale Covers are (r9)', () => {
  const extra = c => ({ ...S.skus[0], sku: 'X-' + c, category: c, subCategory: c + ' sub', product: `${c}::${c} sub`, notForSale: false })
  const sm = { ...S, skus: [...S.skus, extra('Spare Parts'), extra('Covers')], seasonality: { ...S.seasonality, 'Spare Parts': S.seasonality[Object.keys(S.seasonality)[0]], Covers: S.seasonality[Object.keys(S.seasonality)[0]] }, yoy: { ...S.yoy, byCategory: { ...S.yoy.byCategory, Covers: { lfl: 0.1, total: 0.1, mixChanged: false } } } }
  for (const level of ['category', 'product', 'sku']) {
    it(level + ' rows leave them out', () => {
      const rows = trendsRows(sm, level)
      expect(rows.some(r => r.category === 'Spare Parts' || r.key === 'Spare Parts')).toBe(false)
      expect(rows.some(r => r.category === 'Covers' || r.key === 'Covers')).toBe(true)   // a Covers SKU that is for sale stays in Trends
      expect(rows.length).toBeGreaterThan(0)
    })
  }
})
describe('sales columns', () => {
  it('category and product rows carry units / revenue YoY from summary.salesYoY; SKU rows from the bySku array', () => {
    const c = trendsRows(S, 'category').find(r => r.key === 'Pillows')
    expect(c.sales.unitsYoy).toBe(0.25); expect(c.sales.revYoy).toBe(0.125)
    const sm = { ...S, salesYoY: { ...S.salesYoY, bySku: { [S.skus[0].sku]: [150, 100, 300, 200] } } }
    const r = trendsRows(sm, 'sku').find(x => x.key === S.skus[0].sku)
    expect(r.sales.unitsYoy).toBeCloseTo(0.5); expect(r.sales.revYoy).toBeCloseTo(0.5)
    expect(trendsRows({ ...S, salesYoY: undefined }, 'category')[0].sales.unitsYoy).toBeNull()
  })
})

describe('history length behind each pattern', () => {
  it('category rows carry the months of history; product rows only when the pattern is its own', () => {
    const sm = { ...S, seasonMonths: { Pillows: 22 }, productHistory: { 'Pillows::Travel Neck Pillow': { monthsInStock: 30 } } }
    expect(trendsRows(sm, 'category').find(r => r.key === 'Pillows').histMonths).toBe(22)
    const p = trendsRows(sm, 'product').find(r => r.key === 'Pillows::Travel Neck Pillow')
    expect(p.seasonOwn).toBe(true); expect(p.histMonths).toBe(30)
    expect(trendsRows(sm, 'product').find(r => !r.seasonOwn).histMonths).toBeNull()
  })
})
