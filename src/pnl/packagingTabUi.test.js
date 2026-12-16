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
  // The fixture's packaging ledger runs Apr–Jun 2026; the tab defaults to the month before today, so pin today to 3 Jul 2026.
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-07-03T06:00:00Z'))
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
      expect([...el.querySelectorAll('.pc-kpi-value')].length).toBe(6)
      for (const s of ['Packaging spend · Jun', 'Packaging / unit sold', 'Packaging % of goods', 'Packaging SKUs bought', 'Master-priced', 'Rate moved · Jun', 'Jun vs May', 'Apr–Jun 26: 2 of 3', 'Where packaging money goes', 'Needs attention', 'Packaging cost explorer', 'Rate movement', 'Vendor savings', 'Packaging cost by product', 'Bought vs used', 'Data health', 'Review · Jun 26']) expect(t).toContain(s)
      // Layout order as Domestic: tiles → review → money/attention → explorer → movement/savings → products/bought-used → data health
      const ids = ['pc-review', 'pkg-money', 'pkg-explorer', 'pkg-movement', 'pkg-vendors', 'pkg-products', 'pkg-bought-used', 'pc-gaps']
      const pos = ids.map(i => [...el.querySelectorAll('[id]')].findIndex(n => n.id === i))
      expect(pos.every(i => i > -1), ids.join()).toBe(true)
      expect(pos).toEqual([...pos].sort((a, b) => a - b))
      expect(el.querySelector('#pkg-explorer').textContent).toContain('Range total')
      expect(el.querySelector('#pkg-explorer .pkg-unmapped').textContent).toMatch(/of packaging purchases not mapped to a packaging SKU — see Data health$/)
      // the separate Vendor spend table is gone; vendor spend is the "Vendor spend" tab of Vendor savings (Domestic's component)
      expect(el.querySelectorAll('#pkg-vendors table').length).toBe(0)
      await click([...el.querySelectorAll('#pkg-vendors button')].find(b => b.textContent === 'Vendor spend'))
      expect(document.body.textContent).toMatch(/Pack One\d+ SKUs · last \d/)
      await click([...el.querySelectorAll('#pkg-money button')].find(b => b.textContent === 'By vendor'))
      expect(el.querySelector('#pkg-money').textContent).toContain('Pack One')
      for (const n of ['Zeta Gel Heel Cushion', 'Omega Lumbar Belt']) expect(t).not.toContain(n)
      root.unmount(); el.remove()
    })
  }
  it('filters reach the tables; Excel has one sheet per section', async () => {
    const { el, root } = await render(1366)
    await act(async () => { const i = el.querySelector('input[aria-label="Packaging SKU or name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'heel box'); i.dispatchEvent(new Event('input', { bubbles: true })) })
    await settle()
    const ex = el.querySelector('#pkg-explorer')
    await click([...ex.querySelectorAll('button')].find(b => b.textContent === 'SKU'))
    const mats = ex.textContent
    expect(mats).toContain('FR-HEEL-BOX-PKG'); expect(mats).not.toContain('FR-MAIL-PKG')
    await click([...el.querySelectorAll('button')].find(b => b.textContent === 'Download Excel'))
    const book = books.at(-1)
    expect(book.sheets).toEqual(['KPIs', 'Cost explorer', 'Rate movement', 'Vendor savings', 'Vendor rate check', 'Vendor spend', 'Cost by sub-category', 'Bought vs used'])
    // every sheet states its window in row 1; the explorer sheet carries the range columns
    for (const n of book.sheets) expect(String(book.wb.Sheets[n].A1?.v), n).toMatch(/^Window: /)
    const hdr = Object.keys(book.wb.Sheets['Cost explorer']).filter(c => /^[A-Z]+4$/.test(c)).map(c => book.wb.Sheets['Cost explorer'][c].v)
    expect(hdr).toEqual(expect.arrayContaining(['Qty bought Jun 26', 'Value bought ₹ Apr 26 – Jun 26']))
    expect(book.name).toMatch(/_filtered\.xlsx$/)
    root.unmount(); el.remove()
  })
  it('a row opens the read-only drill-down: lines, rate history, products', async () => {
    caller = { isAdmin: false, isReviewer: false }
    const { el, root } = await render(1366, { sources: ['packaging'] })
    expect(el.textContent).not.toContain('Review ·')
    expect(el.textContent).not.toContain('Data health')
    expect([...el.querySelectorAll('[role="tab"]')].map(b => b.textContent.replace(/\d.*$/, '').trim())).toEqual(['Packaging'])
    await click([...el.querySelectorAll('#pkg-explorer button')].find(b => b.textContent === 'SKU'))
    await click([...el.querySelectorAll('#pkg-explorer .pc-skurow')].find(r => r.textContent.includes('FR-MAIL-PKG')))
    const d = document.body.querySelector('.pkg-detail')
    expect(d.textContent).toContain('Rate history'); expect(d.textContent).toContain('Pack Two'); expect(d.textContent).toContain('FR-BT1')
    expect(document.body.querySelector('.pc-review-block')).toBeNull() // no review actions without the key
    caller = { isAdmin: true, isReviewer: true }
    root.unmount(); el.remove()
  })
})

describe('Packaging tab · phone', () => {
  for (const w of [390, 360]) {
    it(`${w}px (12 Dec restyle, as Domestic): order, 6 KPI tiles, compact review row, row cards (no tables), Data health mini cards`, async () => {
      const { el, root } = await render(w)
      const t = el.textContent
      for (const k of ['Spend', 'Per unit', 'of goods', 'SKUs bought', 'Master-priced', 'Rate moved']) expect(t, k).toContain(k)
      expect(t).not.toContain('Vendor spend')
      expect(el.querySelector('#pkg-materials .pkg-unmapped').textContent).toBe('₹100 of packaging purchases not mapped to a packaging SKU — see Data health')
      // Preview → KPIs → Review → sections, in that order
      const at = s => (s === 'Data health' ? t.lastIndexOf(s) : t.indexOf(s)) // the explorer footer also says "see Data health"
      const order = ['Preview', 'Review ·', 'Spend', 'Needs attention', 'Packaging cost explorer', 'Rate movement', 'Vendor savings', 'Packaging cost by product', 'Bought vs used', 'Data health']
      for (const s of order) expect(at(s), s).toBeGreaterThan(-1)
      expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b))
      expect(el.querySelector('#pc-review').textContent).toMatch(/Review · \w{3} \d{2} · \d+\/\d+/)
      expect(el.querySelectorAll('#pkg-materials table, #pkg-products table, #pkg-bought-used table').length).toBe(0)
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
