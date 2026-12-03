// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

// P&L → Product Cost Analysis page structure (fixes before Phase 2):
//  - the page sits in its own scroll container (.page-scroll inside a full-height flex column, like Channel-wise P&L),
//    with every section down to Gaps inside it;
//  - a partial month is labelled and never shows ▲/▼; the page opens on the latest complete month (server default);
//  - the Open gaps tile shows the split by type; COGS composition shows BOM coverage; no-BOM gaps are grouped by
//    sub-category. (Real wheel / keyboard / touch scrolling is checked in a browser, see docs/PRODUCT_COST_REPORT.md.)

const payload = (endMonth) => ({
  startMonth: '2026-08', endMonth, range: endMonth === '2026-09' ? ['2026-08', '2026-09'] : ['2026-08'],
  latestDataMonth: '2026-09', latestCompleteMonth: '2026-08', lastDataDate: '2026-09-15',
  coverage: { '2026-08': { partial: false }, '2026-09': { partial: true, noData: false, lastDate: '2026-09-15' } },
  loadedAt: '2026-12-02T12:00:00Z',
  skus: { 'FR-A1': { sku: 'FR-A1', name: 'Pillow A', cat: 'Pillows', sub: 'Neck', rev60: 100000, qty60: 500 } },
  rows: [
    { k: 'FR-A1', m: '2026-08', qty: 10, spend: 1000, rate: 100, rb: 'ledger', rf: '2026-08', pack: 10, pb: 'ledger', band: 0.08, dexp: 8.8, cogs: 118.8, vendor: 'V1', nv: 1, prev: 110, prevRate: 95, prevPack: 10, prevBand: 0.08, prevVendor: 'V1', cur: 120, curSrc: 'actual' },
    { k: 'FR-A1', m: '2026-09', qty: 5, spend: 600, rate: 120, rb: 'ledger', rf: '2026-09', pack: 10, pb: 'ledger', band: 0.08, dexp: 10.4, cogs: 140.4, vendor: 'V1', nv: 1, prev: 118.8, prevRate: 100, prevPack: 10, prevBand: 0.08, prevVendor: 'V1', cur: 125, curSrc: 'actual' },
  ],
  spendByMonth: [{ m: '2026-08', domestic: 1000, unmappedDomestic: 100, skus: 1 }, { m: '2026-09', domestic: 600, unmappedDomestic: 0, skus: 1 }].filter(x => endMonth === '2026-09' || x.m === '2026-08'),
  vendors: [{ vendor: 'V1', spend: 1600, skus: 1, lastDate: '2026-09-15' }], multiVendor: [], singleVendor: [],
  packagingTop: [], bomCoverage: [], bomSold: { sold: 40, withBom: 3 },
  gaps: {
    unmappedDomestic: [{ name: 'Seat Cover', value: 500, lastDate: '2026-08-02' }], unmappedPackaging: [{ name: 'Film', value: 50 }],
    soldNoCost: [{ sku: 'FR-X', sub: 'Other', revenue60: 10 }],
    noBom: [{ sku: 'FR-B1', name: 'Chair B', sub: 'Chairs', cat: 'Furniture', revenue60: 900 }, { sku: 'FR-B2', name: 'Chair C', sub: 'Chairs', cat: 'Furniture', revenue60: 50 }, { sku: 'FR-C1', name: 'Belt', sub: 'Belts', cat: 'Orthotics', revenue60: 400 }],
    pkgNotInMaster: [], pkgNoCost: [{ pkgSku: 'FR-TAG-PKG' }], multiSku: [],
  },
})

let nextPayload = payload('2026-08')
vi.mock('../authFetch.js', () => ({ authFetch: vi.fn(async () => ({ ok: true, status: 200, json: async () => nextPayload })) }))

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

async function renderPage() {
  const { default: ProductCostPage } = await import('./ProductCostPage.jsx')
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(createElement(ProductCostPage, { onChannelPnl: () => {}, sub: 'domestic' })) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return { el, root }
}

describe('Product Cost Analysis page', () => {
  it('scrolls in its own container, with every section down to Gaps inside it', async () => {
    nextPayload = payload('2026-08')
    const { el, root } = await renderPage()
    const scroller = el.querySelector('.page-scroll')
    expect(scroller).toBeTruthy()
    // the wrapper fills the content area so .page-scroll (flex:1; overflow-y:auto) gets a bounded height
    expect(scroller.parentElement.style.height).toBe('100%')
    expect(scroller.parentElement.style.flexDirection).toBe('column')
    const gaps = el.querySelector('#pc-gaps')
    expect(gaps).toBeTruthy()
    expect(scroller.contains(gaps)).toBe(true)
    for (const t of ['SKU cost table', 'Cost movement', 'Vendor analysis', 'Packaging', 'Margin check', 'New vs current COGS']) expect(scroller.textContent).toContain(t)
    // the last section really is Gaps
    const sections = [...scroller.querySelectorAll('section')]
    expect(sections.at(-1).id).toBe('pc-gaps')
    act(() => root.unmount())
  })

  it('shows the gaps split, BOM coverage and no-BOM SKUs grouped by sub-category', async () => {
    nextPayload = payload('2026-08')
    const { el, root } = await renderPage()
    const text = el.textContent
    for (const t of ['Unmapped names', 'Sold, no cost', 'No BOM', 'Packaging, no cost', 'Two SKUs']) expect(text).toContain(t)
    expect(text).toContain('Packaging BOM covers 3 of 40 SKUs sold')
    // open Gaps: the no-BOM list is by sub-category, biggest revenue first (Chairs 950 before Belts 400)
    const btn = [...el.querySelectorAll('button')].find(b => b.textContent.startsWith('▸ Gaps'))
    await act(async () => { btn.click() })
    const t2 = el.querySelector('#pc-gaps').textContent
    expect(t2).toContain('by sub-category')
    expect(t2.indexOf('Chairs')).toBeLessThan(t2.indexOf('Belts'))
    act(() => root.unmount())
  })

  it('labels a partial month and shows no ▲/▼ for it', async () => {
    nextPayload = payload('2026-09')
    const { el, root } = await renderPage()
    const tiles = [...el.querySelectorAll('button')].filter(b => /Purchase spend|SKUs costed|Avg COGS change|COGS % of selling/.test(b.textContent))
    expect(tiles.length).toBeGreaterThan(0)
    for (const t of tiles) {
      expect(t.textContent).toContain('partial (to 15 Sep)')
      expect(t.textContent).not.toMatch(/[▲▼]/)
    }
    act(() => root.unmount())
  })
})
