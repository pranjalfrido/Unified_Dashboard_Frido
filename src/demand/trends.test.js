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
  it('sub-category rows = one per product, use product growth fn when given', () => {
    const rows = trendsRows(S, 'subcategory', { productGrowth: () => ({ lfl: { last30: 0.1, lastQuarter: 0.2, trend12m: 0.3 }, total: { last30: 0.4, lastQuarter: 0.5, trend12m: 0.6 } }) })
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
    const rows = trendsRows(S, 'subcategory')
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
describe('real payload YoY', () => {
  it.skipIf(!fs.existsSync(sumPath))('3 categories: weekly-history YoY is close to the generator seasonalityYoY', () => {
    const real = JSON.parse(zlib.gunzipSync(fs.readFileSync(sumPath)))
    for (const cat of ['Cushions', 'Insoles', 'Pillows']) {
      const lists = real.products.filter(p => p.category === cat).map(p => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, 'history', `${p.slug}.json.gz`)))).weeks)
      const r = yoyFromWeeks(lists, real.asOf)
      expect(r.cur.days).toBeGreaterThan(0)
      expect(r.yoy).not.toBeNull()
      const g = real.seasonalityYoY[cat] - 1
      expect(Math.abs(r.yoy - g)).toBeLessThan(0.15)
    }
  })
})
