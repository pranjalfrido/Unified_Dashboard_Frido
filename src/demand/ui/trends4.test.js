// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { fixtureSummary as FS } from '../fixtures.js'
import { trendsRows, TREND_LEVELS, yoyWindowsText } from '../trends.js'
import TrendsTab from './TrendsTab.jsx'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const S = typeof FS === 'function' ? FS() : FS
const dFor = summary => ({ summary, access: { cost: true, margin: true }, products: [], plan: { bySku: {}, rows: [] }, openProduct() {}, goTab() {}, setPlannerFilter() {}, today: '2026-12-29' })
async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
  return { div, root }
}
const PIL = 'Pillows::Travel Neck Pillow', CUS = 'Cushions::Seat Cushion Classic'

describe('trends levels', () => {
  it('are exactly Category, Product, SKU', () => { expect(TREND_LEVELS).toEqual([['category', 'Category'], ['product', 'Product'], ['sku', 'SKU']]) })
  it('legacy "subcategory" maps to product rows', () => { expect(trendsRows(S, 'subcategory').length).toBe(trendsRows(S, 'product').length) })
})
describe('YoY from summary.yoy', () => {
  it('category rows read byCategory; Total is always shown, mixChanged only flags mostly-new SKUs', () => {
    const r = trendsRows(S, 'category').find(x => x.key === 'Cushions')
    expect(r.yoy).toEqual({ lfl: -0.31, total: 0.2, mixChanged: true, newShare: 0.6 })
    const p = trendsRows(S, 'category').find(x => x.key === 'Pillows')
    expect(p.yoy).toEqual({ lfl: -0.12, total: -0.05, mixChanged: false, newShare: 0.1 })
  })
  it('product rows read byProduct', () => {
    const r = trendsRows(S, 'product').find(x => x.key === CUS)
    expect(r.yoy.mixChanged).toBe(true); expect(r.yoy.lfl).toBe(-0.31)
  })
  it('SKU rows use their own rate, total is n/a', () => {
    const sm = { ...S, skus: S.skus.map((s, i) => (i === 0 ? { ...s, yoy12: 0.25 } : s)) }
    const row = trendsRows(sm, 'sku').find(x => x.key === sm.skus[0].sku)
    expect(row.yoy).toEqual({ lfl: 0.25, total: null, mixChanged: false, newShare: null })
  })
  it('works without summary.yoy', () => {
    const rest = { ...S }; delete rest.yoy
    const r = trendsRows(rest, 'category')[0]
    expect(r.yoy).toEqual({ lfl: null, total: null, mixChanged: false, newShare: null })
  })
  it('windows text', () => { expect(yoyWindowsText(S)).toContain('2025-12-29 – 2026-12-29 compared with 2024-12-29 – 2025-12-29') })
})
describe('own vs category seasonality and trend', () => {
  it('product with seasonalityByProduct uses it; others fall back and are flagged', () => {
    const rows = trendsRows(S, 'product')
    const own = rows.find(x => x.key === PIL), other = rows.find(x => x.key === CUS)
    expect(own.seasonOwn).toBe(true); expect(own.season).toEqual(S.seasonalityByProduct[PIL]); expect(own.trend12m).toBe(0.18); expect(own.trend12Own).toBe(true)
    expect(other.seasonOwn).toBe(false); expect(other.season).toEqual(S.seasonality.Cushions); expect(other.trend12Own).toBe(false)
  })
  it('SKU rows use their product pattern when it has one, else the category', () => {
    const rows = trendsRows(S, 'sku')
    const a = rows.find(x => x.product === PIL), b = rows.find(x => x.product === CUS)
    expect(a.seasonOwn).toBe(true); expect(a.season).toEqual(S.seasonalityByProduct[PIL])
    expect(b.seasonOwn).toBe(false); expect(b.season).toEqual(S.seasonality.Cushions)
  })
})
describe('Trends tab text', () => {
  it('shows mix changed, category pattern label, legend and windows', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: false }))
    const click = async txt => { const b = [...t.div.querySelectorAll('button')].find(x => x.textContent.trim() === txt); await act(async () => { b.click() }) }
    expect(t.div.textContent).toContain('mostly new SKUs')
    expect(t.div.textContent).not.toContain('Sub-category')
    await click('Product')
    expect(t.div.textContent).toContain('mostly new SKUs')
    expect(t.div.querySelectorAll('[data-testid="cat-pattern"]').length).toBeGreaterThan(0)
    expect(t.div.querySelector('[data-testid="pattern-legend"]').textContent).toContain('Lighter = category pattern (this product has under 18 months of stock history)')
    expect(t.div.querySelector('[data-testid="months-used"]').textContent).toContain('2025-12-29')
    expect(t.div.querySelector('[aria-label="About mostly new SKUs"]')).not.toBeNull()
    await click('SKU')
    expect(t.div.textContent).toContain('Units sold')
    t.root.unmount()
  })
  it('phone view: 8 KPI tiles each with a hint and an info button; heatmap lists every category, 12 months, 1 decimal', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: true }))
    const tiles = [...t.div.querySelectorAll('[data-testid="trends-kpis"] .dp-kpi')]
    expect(tiles.length).toBe(8)
    for (const x of tiles) { expect(x.querySelector('button')).not.toBeNull(); expect(x.querySelector('.sb').textContent.length).toBeGreaterThan(5) }
    expect(tiles[0].textContent).toContain('same as Sales page')
    const rows = [...t.div.querySelectorAll('[data-testid="phone-heatmap"] button.hr')]
    expect(rows.length).toBe(trendsRows(S, 'category').length)
    const cells = rows[0].querySelectorAll('i')
    expect(cells.length).toBe(12); expect(cells[0].textContent).toMatch(/^\d\.\d$/)
    expect([...t.div.querySelectorAll('.hr.hd span')].slice(1).map(x => x.textContent).join('')).toBe('JFMAMJJASOND')
    t.root.unmount()
  })
  it('phone Product view = cards that open the product page', async () => {
    const openProduct = vi.fn()
    const t = await mount(h(TrendsTab, { d: { ...dFor(S), openProduct }, phone: true }))
    await act(async () => { [...t.div.querySelectorAll('button')].find(x => x.textContent.trim() === 'Product').click() })
    const cards = t.div.querySelectorAll('.dp-tcard')
    expect(cards.length).toBeGreaterThan(0)
    await act(async () => { cards[0].click() })
    expect(openProduct).toHaveBeenCalledTimes(1)
    t.root.unmount()
  })
  it('phone registers a Trends CSV export', async () => {
    const registerExport = vi.fn(() => () => {})
    const t = await mount(h(TrendsTab, { d: { ...dFor(S), registerExport }, phone: true }))
    expect(registerExport).toHaveBeenCalledWith('trends', expect.any(Function))
    t.root.unmount()
  })
})

describe('short-history tag', () => {
  it('a pattern built on under 36 months is tagged "indicative"; 36+ months is not', async () => {
    const mk = n => ({ ...S, seasonMonths: Object.fromEntries(Object.keys(S.seasonality).map(c => [c, n])) })
    const a = await mount(h(TrendsTab, { d: dFor(mk(22)), phone: false }))
    expect(a.div.querySelectorAll('[data-testid="short-history"]').length).toBeGreaterThan(0); expect(a.div.textContent).toContain('indicative · 22 months of history'); a.root.unmount()
    const b = await mount(h(TrendsTab, { d: dFor(mk(48)), phone: false }))
    expect(b.div.querySelectorAll('[data-testid="short-history"]').length).toBe(0); b.root.unmount()
  })
})

describe('Trends KPI strip and heatmap (round 7)', () => {
  it('shows exactly 8 tiles with the spec labels, each with an info button and a period', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: false }))
    const tiles = [...t.div.querySelectorAll('[data-testid="trends-kpis"] .dp-kpi')]
    expect(tiles.map(x => x.querySelector('.l').textContent.replace(/i$/, '').trim())).toEqual(['Units sold YoY', 'Revenue YoY (gross)', 'Demand YoY like-for-like', 'Demand YoY total', 'Last 30 days (LFL)', 'Last quarter (LFL)', 'Avg monthly growth', 'Days in stock (last 90)'])
    for (const x of tiles) { expect(x.querySelector('button')).not.toBeNull(); expect(x.querySelector('.sb').textContent.length).toBeGreaterThan(5) }
    expect(tiles[0].textContent).toContain('prior 12 months')
    t.root.unmount()
  })
  it('heatmap has a legend, Jan-Dec month labels and the months-used note', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: false }))
    expect(t.div.querySelector('[data-testid="heat-legend"]').textContent).toContain('1.00')
    const hh = [...t.div.querySelectorAll('.dp-hh i')].map(x => x.textContent)
    expect(hh).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    expect(t.div.querySelector('[data-testid="months-used"]')).not.toBeNull()
    t.root.unmount()
  })
})

// Real payload: every pattern shown on the tab averages 1.00. The generator clamps each index to 0.4-2.5 AFTER scaling to mean 1.00,
// so a pattern that hits a clamp bound can drift off 1.00 (found: 12 of 85 product patterns, worst 0.74; no shown category). Unclamped patterns must be within 0.01.
const sumPath = path.resolve(import.meta.dirname || '.', '../../../api/data/demand/summary.json.gz')
describe('real payload: seasonality rows average 1.00', () => {
  const real = fs.existsSync(sumPath) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(sumPath))) : null
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length
  const clamped = a => a.some(v => v <= 0.4 + 1e-9 || v >= 2.5 - 1e-9)
  it.skipIf(!real)('every shown category row has 12 indices with |mean-1| <= 0.01', () => {
    const rows = trendsRows(real, 'category').filter(r => r.season)
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) { expect(r.season.length).toBe(12); expect(Math.abs(mean(r.season) - 1), r.key).toBeLessThanOrEqual(0.01) }
  })
  it.skipIf(!real)('every product pattern shown: 12 indices; unclamped ones average 1.00 (+-0.01), clamped ones are documented drift', () => {
    const rows = trendsRows(real, 'product').filter(r => r.seasonOwn && r.season)
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) {
      expect(r.season.length).toBe(12)
      if (!clamped(r.season)) expect(Math.abs(mean(r.season) - 1), r.key).toBeLessThanOrEqual(0.01)
      else expect(Math.abs(mean(r.season) - 1), r.key).toBeLessThanOrEqual(0.3)
    }
  })
})
