// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { bq, client, memStore } from './packagingFixture.js'

// Product Cost → Packaging tab on a laptop (1366 / 1920) and a phone (390 / 360): the page renders every section from
// the real route (packagingFixture.js through api/product-cost.js, mock review store), filters reach the tables, the
// Excel has one sheet per section, reviewers get the Review bar, and only granted tabs show.
vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))
const books = []
vi.mock('xlsx', async orig => { const X = await orig(); return { ...X, writeFile: (wb, name) => books.push({ name, sheets: wb.SheetNames, wb }) } })
const calls = []
let run, store
let caller = { isAdmin: true, isReviewer: true }
vi.mock('../authFetch.js', () => ({
  authFetch: vi.fn(async (url, o) => {
    const b = JSON.parse(o.body); calls.push(b)
    const r = await run(b, client, { ...caller, user: { id: null, email: 'admin@local' }, store })
    return { ok: r.status < 300, status: r.status, json: async () => r.json }
  }),
}))
beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const pc = await import('../../api/product-cost.js')
  pc.bqSource.load = async () => bq
  pc.bqSource.loadRange = async () => bq.range
  run = pc.runProductCost
  store = memStore()
})
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
async function render(width, props = {}) {
  window.innerWidth = width
  const { default: ProductCostPage } = await import('./ProductCostPage.jsx')
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(createElement(ProductCostPage, { sub: 'packaging', onSub: () => {}, ...props })) })
  // useBreakpoint listens only while mounted: tell it about the new width once the page is up.
  await act(async () => { window.dispatchEvent(new Event('resize')) })
  await settle(20)
  return { el, root }
}
const click = async node => { await act(async () => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })) }); await settle() }

describe('Packaging tab · laptop', () => {
  for (const w of [1366, 1920]) {
    it(`${w}px: tab, KPI tiles, review bar and every section`, async () => {
      const { el, root } = await render(w)
      const t = el.textContent
      expect([...el.querySelectorAll('[role="tab"]')].map(b => b.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/^Packaging/)]))
      expect([...el.querySelectorAll('.pc-kpi-value')].length).toBe(5)
      for (const s of ['Packaging spend', 'Packaging materials', 'Rate movement', 'Vendor spend', 'Packaging cost by product', 'Bought vs used', 'Data health', 'Review · Jun 26']) expect(t).toContain(s)
      expect(t).toContain('FR-MAIL-PKG')
      for (const n of ['Zeta Gel Heel Cushion', 'Omega Lumbar Belt']) expect(t).not.toContain(n)
      root.unmount(); el.remove()
    })
  }
  it('filters reach the tables; Excel has one sheet per section', async () => {
    const { el, root } = await render(1366)
    await act(async () => { const i = el.querySelector('input[aria-label="Packaging SKU or name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'heel box'); i.dispatchEvent(new Event('input', { bubbles: true })) })
    await settle()
    const mats = el.querySelector('#pkg-materials').textContent
    expect(mats).toContain('FR-HEEL-BOX-PKG'); expect(mats).not.toContain('FR-MAIL-PKG')
    await click([...el.querySelectorAll('button')].find(b => b.textContent === 'Download Excel'))
    const book = books.at(-1)
    expect(book.sheets).toEqual(['KPIs', 'Materials', 'Rate movement', 'Cost by sub-category', 'Bought vs used', 'Vendor spend', 'Same item 2+ vendors'])
    expect(book.name).toMatch(/_filtered\.xlsx$/)
    root.unmount(); el.remove()
  })
  it('a row opens the read-only drill-down: lines, rate history, products', async () => {
    caller = { isAdmin: false, isReviewer: false }
    const { el, root } = await render(1366, { sources: ['packaging'] })
    expect(el.textContent).not.toContain('Review ·')
    expect(el.textContent).not.toContain('Data health')
    expect([...el.querySelectorAll('[role="tab"]')].map(b => b.textContent.replace(/\d.*$/, '').trim())).toEqual(['Packaging'])
    await click([...el.querySelectorAll('#pkg-materials tbody tr')].find(r => r.textContent.includes('FR-MAIL-PKG')))
    const d = document.body.querySelector('.pkg-detail')
    expect(d.textContent).toContain('Rate history'); expect(d.textContent).toContain('Pack Two'); expect(d.textContent).toContain('FR-BT1')
    expect(document.body.querySelector('.pc-review-block')).toBeNull() // no review actions without the key
    caller = { isAdmin: true, isReviewer: true }
    root.unmount(); el.remove()
  })
})

describe('Packaging tab · phone', () => {
  for (const w of [390, 360]) {
    it(`${w}px (12 Dec redesign): order, 6 KPI tiles, compact review row, row cards (no tables), Data health mini cards`, async () => {
      const { el, root } = await render(w)
      const t = el.textContent
      expect(el.querySelectorAll('.pkg-tiles > *').length, t.slice(0, 300)).toBe(6)
      expect(t).toContain('Rate moved')
      // Preview → KPIs → Review → sections, in that order
      const at = s => t.indexOf(s)
      const order = ['Preview', 'Spend', 'Review ·', 'Packaging materials', 'Rate movement', 'Packaging cost by product', 'Bought vs used', 'Vendor spend', 'Data health']
      for (const s of order) expect(at(s), s).toBeGreaterThan(-1)
      expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b))
      expect(el.querySelector('#pc-review').textContent).toMatch(/Review · \w{3} \d{2} · \d+\/\d+/)
      expect(el.querySelectorAll('#pkg-materials table, #pkg-products table, #pkg-bought-used table, #pkg-vendors table').length).toBe(0)
      expect(el.querySelectorAll('#pkg-materials .pkgm-row').length).toBeGreaterThan(0)
      expect(el.querySelectorAll('#pc-gaps button').length).toBeGreaterThan(0)
      // Components on the product sheet / laptop: "N items", never "one BOM — open for lines"
      expect(t).not.toContain('one BOM')
      root.unmount(); el.remove()
    })
  }
  it('bought vs used: chips Over-bought / Under-bought / Not used / Not bought filter the rows', async () => {
    const { el, root } = await render(390)
    const sec = el.querySelector('#pkg-bought-used')
    for (const g of ['Over-bought', 'Under-bought', 'Not used', 'Not bought']) expect(sec.textContent).toContain(g)
    const all = sec.querySelectorAll('.pkgm-row').length
    await click([...sec.querySelectorAll('button')].find(b => b.textContent.startsWith('Not bought')))
    expect(sec.querySelectorAll('.pkgm-row').length).toBeLessThanOrEqual(all)
    root.unmount(); el.remove()
  })
  it('rate movement row opens the sheet with the monthly trend', async () => {
    const { el, root } = await render(390)
    await click([...el.querySelectorAll('#pkg-movement button')].find(b => b.textContent.includes('FR-MAIL-PKG')))
    expect(document.body.querySelector('.pkg-history')).not.toBeNull()
    root.unmount(); el.remove()
  })
})

describe('Packaging-only user', () => {
  it('opens only the Packaging tab and asks for nothing else', async () => {
    caller = { isAdmin: false, isReviewer: false }
    calls.length = 0
    const { el, root } = await render(1366, { sources: ['packaging'], sub: 'overall' })
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every(c => c.source === 'packaging')).toBe(true)
    expect(el.textContent).not.toMatch(/SKU cost explorer/)
    caller = { isAdmin: true, isReviewer: true }
    root.unmount(); el.remove()
  })
})
