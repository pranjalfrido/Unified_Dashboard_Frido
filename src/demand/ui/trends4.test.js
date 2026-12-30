// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { fixtureSummary as FS } from '../fixtures.js'
import { trendsRows, TREND_LEVELS, yoyWindowsText } from '../trends.js'
import TrendsTab from './TrendsTab.jsx'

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
  it('phone view shows year-on-year lines', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: true }))
    expect(t.div.textContent).toContain('Demand YoY · like-for-like'); expect(t.div.textContent).toContain('Units sold YoY'); expect(t.div.textContent).toContain('Revenue YoY')
    t.root.unmount()
  })
})

describe('Trends headline tiles (round 5)', () => {
  it('Units sold YoY, Revenue YoY (gross) and Demand LFL (stock-out adjusted) are shown with the Sales-page numbers', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: false }))
    const txt = t.div.textContent
    expect(txt).toContain('Units sold YoY'); expect(txt).toContain('Revenue YoY (gross)'); expect(txt).toContain('Demand LFL (stock-out adjusted)')
    expect(txt).toContain('+50%'); expect(txt).toContain('+33%')          // fixture salesYoY.all
    expect(t.div.querySelector('table').textContent).not.toContain('12-mo')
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
