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
  it('category rows read byCategory; mixChanged hides the total but keeps lfl', () => {
    const r = trendsRows(S, 'category').find(x => x.key === 'Cushions')
    expect(r.yoy).toEqual({ lfl: -0.31, total: null, mixChanged: true })
    const p = trendsRows(S, 'category').find(x => x.key === 'Pillows')
    expect(p.yoy).toEqual({ lfl: -0.12, total: -0.05, mixChanged: false })
  })
  it('product rows read byProduct', () => {
    const r = trendsRows(S, 'product').find(x => x.key === CUS)
    expect(r.yoy.mixChanged).toBe(true); expect(r.yoy.lfl).toBe(-0.31)
  })
  it('SKU rows use their own rate, total is n/a', () => {
    const sm = { ...S, skus: S.skus.map((s, i) => (i === 0 ? { ...s, yoy: 0.25 } : s)) }
    const row = trendsRows(sm, 'sku').find(x => x.key === sm.skus[0].sku)
    expect(row.yoy).toEqual({ lfl: 0.25, total: null, mixChanged: false })
  })
  it('works without summary.yoy', () => {
    const rest = { ...S }; delete rest.yoy
    const r = trendsRows(rest, 'category')[0]
    expect(r.yoy).toEqual({ lfl: null, total: null, mixChanged: false })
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
    expect(t.div.textContent).toContain('mix changed')
    expect(t.div.textContent).not.toContain('Sub-category')
    await click('Product')
    expect(t.div.textContent).toContain('mix changed')
    expect(t.div.querySelectorAll('[data-testid="cat-pattern"]').length).toBeGreaterThan(0)
    expect(t.div.querySelector('[data-testid="pattern-legend"]').textContent).toContain('Lighter = category pattern (this product has under 18 months of stock history)')
    expect(t.div.querySelector('[data-testid="months-used"]').textContent).toContain('2025-12-29')
    expect(t.div.querySelector('[aria-label="About mix changed"]')).not.toBeNull()
    await click('SKU')
    expect(t.div.textContent).toContain('Year on year')
    t.root.unmount()
  })
  it('phone view shows year-on-year lines', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S), phone: true }))
    expect(t.div.textContent).toContain('Year on year · like-for-like')
    t.root.unmount()
  })
})
