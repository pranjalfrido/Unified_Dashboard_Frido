// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { computeImport, computeOverall } from '../../api/_importCostCalc.js'
import { computeDomestic } from '../../api/_productCostCalc.js'

// Product Cost Analysis sub-tabs (Phase 2): Overall / Domestic / Import / In-house. Each sub-tab asks the API for its
// own source only; the Import and Overall tabs scroll in their own container down to Gaps; Import states the Journal
// exclusion with ₹ for freight and CHA. Payloads come from the real calculation on small fixtures.
vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))
let id = 0
const row = (ledger, o) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Vendor', ledger_name: ledger, ...o })
const goods = (date, voucher, name, qty, rs) => row('Import of Goods', { date, voucher_no: voucher, product_name: name, quantity: qty, gross_total_rs: rs, gross_total_usd: rs / 85, roe: 85 })
const charge = (ledger, date, voucher, name, rs, o = {}) => row(ledger, { date, voucher_no: voucher, product_name: name, gross_total_rs: rs, ...o })
const shared = { packagingRaw: [], mapping: [{ productid: 'Heel Pad', masterskucode: 'FR-HP1' }], pkgMaster: [], bom: [], itemMaster: new Map([['FR-HP1', { name: 'Heel Pad', category: 'Foot', sub_category: 'Heel' }]]), sales60: new Map([['FR-HP1', { qty: 10, revenue: 5000 }]]), current: [], startMonth: '2026-05', endMonth: '2026-06' }
const importRaw = [goods('2026-05-09', 'INV1', 'Heel Pad', 100, 17000), charge('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 3400),
  charge('Freight Charges ( Import of Goods)', '2026-05-09', 'J1', 'Heel Pad', 900, { voucher_type: 'Journal' }), charge('CHA Charges (Import)', '2026-05-09', 'J2', 'Heel Pad', 150, { voucher_type: 'Journal' })]
const domesticRaw = [{ id: 999, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Dom', voucher_no: 'D1', date: '2026-05-09', product_name: 'Heel Pad', quantity: 100, line_item_gross_total_exc_gst: 20000 }]
const strip = o => { const { _detail, ...x } = o; return { ...x, startMonth: '2026-05', endMonth: '2026-06', loadedAt: '2026-12-03T10:00:00Z' } } // eslint-disable-line no-unused-vars
const imp = computeImport({ ...shared, importRaw })
const dom = computeDomestic({ ...shared, domesticRaw })
const payloads = { import: strip(imp), overall: strip(computeOverall({ ...shared, dom, imp })), domestic: strip(dom) }
const calls = []
vi.mock('../authFetch.js', () => ({ authFetch: vi.fn(async (url, o) => { const b = JSON.parse(o.body); calls.push(b); return { ok: true, status: 200, json: async () => payloads[b.source || 'domestic'] } }) }))

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
async function render(sub, onSub = () => {}) {
  const { default: ProductCostPage } = await import('./ProductCostPage.jsx')
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(createElement(ProductCostPage, { onChannelPnl: () => {}, sub, onSub })) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return { el, root }
}

describe('Product Cost sub-tabs', () => {
  it('opens Overall by default, with 4 tabs, and asks for the overall source only', async () => {
    calls.length = 0
    const onSub = vi.fn()
    const { el, root } = await render(undefined, onSub)
    const tabs = [...el.querySelectorAll('[role=tab]')].map(t => t.textContent)
    expect(tabs).toEqual(expect.arrayContaining(['Overall', 'Domestic', 'Import', 'In-house']))
    expect([...el.querySelectorAll('[role=tab][aria-selected=true]')].map(t => t.textContent)).toContain('Overall')
    expect(calls.map(c => c.source)).toEqual(['overall'])
    const imTab = [...el.querySelectorAll('[role=tab]')].find(t => t.textContent === 'Import')
    await act(async () => { imTab.click() })
    expect(onSub).toHaveBeenCalledWith('import')
    // Overall: source column and SKU bought both ways
    expect(el.textContent).toContain('Both')
    expect(el.querySelector('.page-scroll #pc-gaps')).toBeTruthy()
    act(() => root.unmount())
  })
  it('Import: sections down to Gaps inside the scroll container, journal banner with ₹ freight and CHA', async () => {
    calls.length = 0
    const { el, root } = await render('import')
    expect(calls.map(c => c.source)).toEqual(['import'])
    const sc = el.querySelector('.page-scroll')
    for (const t of ['Landed cost by month', 'SKU cost table', 'Shipments', 'Duty and charges by sub-category', 'Exchange rate', 'Linking quality and reconciliation']) expect(sc.textContent).toContain(t)
    expect([...sc.querySelectorAll('section')].at(-1).id).toBe('pc-gaps')
    expect(sc.textContent).toContain('Includes forwarder Journals')
    expect(sc.textContent).not.toContain('Journals excluded')
    expect(sc.textContent).toContain('FR-HP1')
    act(() => root.unmount())
  })
  it('In-house: placeholder, no API call', async () => {
    calls.length = 0
    const { el, root } = await render('inhouse')
    expect(el.textContent).toContain('In-house: not available yet')
    expect(calls).toHaveLength(0)
    act(() => root.unmount())
  })
})
