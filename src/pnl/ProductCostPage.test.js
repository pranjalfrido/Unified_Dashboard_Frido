// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { computeImport, computeOverall } from '../../api/_importCostCalc.js'
import { computeDomestic } from '../../api/_productCostCalc.js'

// Product Cost Analysis page (layout per docs/PRODUCT_COST_REDESIGN_PROMPT.md). Payloads are the real calculation on
// small fixtures, shaped by the server's own summaryOf (end month rows, gap counts and cards, KPI series).
vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))
const downloads = []
vi.mock('./productCostFmt.js', async orig => ({ ...(await orig()), download: (name, rows) => downloads.push({ name, rows }) }))
let id = 0
const row = (ledger, o) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Vendor', ledger_name: ledger, ...o })
const goods = (date, voucher, name, qty, rs) => row('Import of Goods', { date, voucher_no: voucher, product_name: name, quantity: qty, gross_total_rs: rs, gross_total_usd: rs / 85, roe: 85 })
const charge = (ledger, date, voucher, name, rs, o = {}) => row(ledger, { date, voucher_no: voucher, product_name: name, gross_total_rs: rs, ...o })
const dom = (date, name, qty, value, vendor = 'Dom V') => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: vendor, voucher_no: `D${id}`, date, product_name: name, quantity: qty, line_item_gross_total_exc_gst: value })
const mapping = [{ productid: 'Heel Pad', masterskucode: 'FR-HP1' }, { productid: 'Chair ï¿½ Tan', masterskucode: 'FR-CH1' }, { productid: 'Belt', masterskucode: 'FR-BT1' }]
const shared = {
  packagingRaw: [], mapping, pkgMaster: [], bom: [],
  itemMaster: new Map([['FR-HP1', { name: 'Heel Pad', category: 'Foot', sub_category: 'Heel' }], ['FR-CH1', { name: 'ErgoLuxe Chair ï¿½ Tan', category: 'Furniture', sub_category: 'Chairs' }], ['FR-BT1', { name: 'Belt', category: 'Ortho', sub_category: 'Belts' }]]),
  sales60: new Map([['FR-HP1', { qty: 10, revenue: 5000 }], ['FR-CH1', { qty: 2, revenue: 1000 }], ['FR-BT1', { qty: 5, revenue: 900 }]]), current: [{ sku: 'FR-CH1', month: '2026-06-01', cogs: 300, cogs_source: 'actual' }],
  startMonth: '2026-05', endMonth: '2026-06',
}
const importRaw = [goods('2026-05-09', 'INV1', 'Heel Pad', 100, 17000), charge('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 3400),
  charge('Freight Charges ( Import of Goods)', '2026-05-09', 'J1', 'Heel Pad', 900, { voucher_type: 'Journal' }), goods('2026-06-09', 'INV2', 'Mystery part', 5, 999)]
const domesticRaw = [dom('2026-05-09', 'Chair ï¿½ Tan', 2, 1000), dom('2026-06-09', 'Chair ï¿½ Tan', 2, 1400), dom('2026-05-09', 'Belt', 10, 2000), dom('2026-06-09', 'Belt', 10, 2000, 'Other V'), dom('2026-06-20', 'Seat cover', 3, 300)]
let summaryOf, cleanNames
const calcs = {}
const calls = []
vi.mock('../authFetch.js', () => ({
  authFetch: vi.fn(async (url, o) => {
    const b = JSON.parse(o.body); calls.push(b)
    const c = calcs[b.source || 'domestic']
    const json = b.action === 'rows' ? cleanNames({ month: b.month, rows: c.rows.filter(r => r.m === b.month), skus: c.skus })
      : b.action === 'gaps' ? cleanNames({ gaps: c.gaps })
        : b.action === 'detail' ? { trend: [], bom: [], lines: [], sourceLines: [], shipments: [] }
          : { ...summaryOf(c, '2026-06'), startMonth: '2026-05', endMonth: '2026-06', source: b.source, loadedAt: '2026-12-03T10:00:00Z' }
    return { ok: true, status: 200, json: async () => json }
  }),
}))

beforeAll(async () => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ summaryOf, cleanNames } = await import('../../api/product-cost.js'))
  calcs.import = computeImport({ ...shared, importRaw })
  calcs.domestic = computeDomestic({ ...shared, domesticRaw })
  calcs.overall = computeOverall({ ...shared, dom: calcs.domestic, imp: calcs.import })
})
async function render(sub, onSub = () => {}, onCtrl) {
  const { default: ProductCostPage } = await import('./ProductCostPage.jsx')
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(createElement(ProductCostPage, { sub, onSub, onCtrl })) })
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return { el, root }
}
const text = el => el.textContent

describe('Product Cost Analysis page', () => {
  it('opens Overall by default with 4 source tabs, asks for its own source only, and hands the month range to the top bar', async () => {
    calls.length = 0
    const onSub = vi.fn(), onCtrl = vi.fn()
    const { el, root } = await render(undefined, onSub, onCtrl)
    expect([...el.querySelectorAll('[role=tab]')].map(t => t.childNodes[0].textContent)).toEqual(['Overall', 'Domestic', 'Import', 'In-house'])
    expect(el.querySelector('[role=tab][aria-selected=true]').childNodes[0].textContent).toBe('Overall')
    expect(new Set(calls.map(c => c.source))).toEqual(new Set(['overall']))
    const ctrl = onCtrl.mock.calls.filter(c => c[0]).at(-1)[0]
    expect(ctrl.months[0]).toBe('2026-04')
    expect(ctrl.sub).toBe('overall')
    await act(async () => { [...el.querySelectorAll('[role=tab]')].find(t => t.childNodes[0].textContent === 'Import').click() })
    expect(onSub).toHaveBeenCalledWith('import')
    act(() => root.unmount())
  })
  it('Overall (mockup layout): 6 KPI tiles, money + attention, SKU explorer, cost movement + vendor savings, data health last', async () => {
    const { el, root } = await render('overall')
    const sc = el.querySelector('.page-scroll')
    const t = text(sc)
    for (const s of ['Purchase spend', 'COGS / unit vs', 'COGS % of price', 'SKUs costed', 'Value mapped', 'Not in COGS', 'Where the money goes', 'Spend by source', 'Cost build-up', 'Needs attention', 'SKU cost explorer', 'Cost movement', 'Vendor savings', 'Data health']) expect(t).toContain(s)
    for (const s of ['Vendor opportunities', 'New vs current COGS', 'Margin check', 'Same SKU bought domestic and import', 'Channel-wise P&L', 'Top 10 by spend']) expect(t).not.toContain(s)
    expect(el.querySelectorAll('.pc-kpi')).toHaveLength(6)
    expect(sc.lastElementChild.lastElementChild.id).toBe('pc-gaps')
    expect(t).not.toMatch(/ï¿½/)
    act(() => root.unmount())
  })
  it('top bar: breadcrumb with the Preview pill, and the Calculated time', async () => {
    const { PcCrumb, PcCalculated } = await import('./pcDesk.jsx')
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement('div', null, createElement(PcCrumb), createElement(PcCalculated, { at: '2026-12-03T06:45:00Z' }))) })
    expect(text(el)).toMatch(/P&L\s*\/\s*Product Cost Analysis/)
    expect(text(el)).toContain('Preview · not used in P&L')
    expect(text(el)).toMatch(/Calculated 3 Dec, \d\d:\d\d/)
    act(() => root.unmount())
  })
  it('Gaps are cards sorted by ₹ at stake; a card opens its list in the drawer', async () => {
    const { el, root } = await render('domestic')
    const gaps = el.querySelector('#pc-gaps')
    const cards = [...gaps.querySelectorAll('button')]
    expect(cards.length).toBeGreaterThan(1)
    expect(text(cards[0])).toContain('Fix in')
    await act(async () => { cards[0].click() })
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    const dlg = document.querySelector('[role=dialog]')
    expect(dlg).toBeTruthy()
    expect(text(dlg)).toMatch(/rows/)
    act(() => root.unmount())
  })
  it('SKU explorer, SKU view: quick-filter chips filter the table; a row opens the drawer; ASP column; no pager', async () => {
    const { el, root } = await render('domestic')
    const sk = el.querySelector('#pc-skus')
    const seg = label => [...sk.querySelectorAll('button')].find(b => b.textContent === label)
    await act(async () => { seg('SKU').click() })
    const rows = () => sk.querySelectorAll('.pc-skurow').length
    expect(rows()).toBe(2)
    expect(text(sk)).toContain('ASP')
    expect(text(sk.querySelector('.pc-sku-count'))).toBe('2 SKUs')
    expect([...sk.querySelectorAll('button')].some(b => /^[‹›]$/.test(b.textContent))).toBe(false) // no pager
    const chip = [...sk.querySelectorAll('button')].find(b => b.textContent.startsWith('Rising > 10%'))
    await act(async () => { chip.click() })
    expect(rows()).toBe(1) // the chair: 500 → 700
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    await act(async () => { sk.querySelector('.pc-skurow').click() })
    expect(text(document.querySelector('[role=dialog]'))).toContain('FR-CH1')
    act(() => root.unmount())
  })
  it('SKU explorer grouped view: Sub-category by default (toggle Sub-category · SKU only); groups expand to SKUs; chips filter inside groups', async () => {
    const { el, root } = await render('domestic')
    const sk = el.querySelector('#pc-skus')
    const btn = label => [...sk.querySelectorAll('button')].find(b => b.textContent === label)
    // Default: Sub-category groups, collapsed
    expect(btn('Sub-category').getAttribute('aria-pressed')).toBe('true')
    const groups = () => [...sk.querySelectorAll('.pc-grouprow')]
    expect(groups().length).toBe(2) // Chairs, Belts
    expect(sk.querySelectorAll('.pc-skurow')).toHaveLength(0)
    expect(text(groups()[0])).toMatch(/1 SKU/)
    await act(async () => { groups()[0].click() })
    expect(sk.querySelectorAll('.pc-skurow')).toHaveLength(1)
    // SKU row: SKU-master name, then SKU code · Category › Sub-category
    expect(text(sk.querySelector('.pc-skurow'))).toMatch(/FR-(CH|BT)1 · (Furniture › Chairs|Ortho › Belts)/)
    // No Category view; each sub-category row names its category in the grey line
    expect(btn('Category')).toBeUndefined()
    expect(text(groups().find(g => /Chairs/.test(text(g))))).toMatch(/1 SKU · Furniture/)
    // Collapse all, then Expand all opens every sub-category
    await act(async () => { btn('Collapse all').click() })
    expect(sk.querySelectorAll('.pc-skurow')).toHaveLength(0)
    await act(async () => { btn('Expand all').click() })
    expect(sk.querySelectorAll('.pc-group-sub').length).toBe(2)
    expect(sk.querySelectorAll('.pc-skurow')).toHaveLength(2)
    // A chip filters inside the groups: only the chair's group is left
    const chip = [...sk.querySelectorAll('button')].find(b => b.textContent.startsWith('Rising > 10%'))
    await act(async () => { chip.click() })
    expect(sk.querySelectorAll('.pc-skurow')).toHaveLength(1)
    expect(sk.querySelectorAll('.pc-group-sub')).toHaveLength(1)
    act(() => root.unmount())
  })
  it('Import (mockup skeleton): KPIs, landed by month, shipments + duty by sub-category, movement + vendors, reconciliation card in Data health, Journals note as small text', async () => {
    const { el, root } = await render('import')
    const t = text(el.querySelector('.page-scroll'))
    for (const s of ['Goods spend', 'Landed ÷ goods', 'Duty %', 'Freight + CHA %', 'Shipments pending', 'Flagged shipments', 'Landed cost by month', 'Needs attention', 'SKU cost explorer', 'Shipments', 'Duty and charges by sub-category', 'Cost movement', 'Import vendors', 'Data health', 'Reconciled to Tally ✓']) expect(t).toContain(s)
    expect(el.querySelectorAll('.pc-kpi')).toHaveLength(6)
    expect([...el.querySelector('.pc-bar2').querySelectorAll('button')].at(-1).textContent).toBe('Download Excel')
    expect(t).toMatch(/Incl. forwarder Journals|includes forwarder Journals/)
    expect(t).not.toContain('Journals excluded')
    act(() => root.unmount())
  })
  it('mockup: second bar ends with Download Excel; neutral spend delta; scopes shown; SKU table sticky header; lists scroll in their cards', async () => {
    const { el, root } = await render('domestic')
    const bar = el.querySelector('.pc-bar2')
    expect([...bar.querySelectorAll('button')].at(-1).textContent).toBe('Download Excel')
    const spend = [...el.querySelectorAll('.pc-kpi')].find(c => c.textContent.includes('Purchase spend'))
    const badge = spend.querySelector('.pc-kpi-delta')
    if (badge) expect(badge.style.color).toBe('rgb(61, 70, 66)') // grey: spend is neither good nor bad
    expect(el.querySelector('.pc-attention').textContent).toMatch(/Jun 26|May 26 – Jun 26|sales 60 days/)
    expect(text(el.querySelector('#pc-gaps'))).toMatch(/all uploaded months|sold in the last 60 days|picked months/i)
    const box = el.querySelector('.pc-skus-box')
    expect(box.style.maxHeight).toBe('560px'); expect(box.style.overflow).toBe('auto')
    expect(box.querySelector('[role=row]').style.position).toBe('sticky')
    const lists = [...el.querySelectorAll('.pc-list')]
    expect(lists.length).toBeGreaterThanOrEqual(1) // fixture's end month is partial, so Cost movement shows "not compared"
    for (const l of lists) { expect(l.style.maxHeight).toBe('340px'); expect(l.style.overflowY).toBe('auto') }
    act(() => root.unmount())
  })
  it('Needs attention: at most 5 lines in the card, "All N" opens every item in the drawer', async () => {
    const { AttentionCard } = await import('./pcDesk.jsx')
    const items = Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, text: `Line ${i + 1}`, sub: 'Oct 26', value: '₹1', onClick: () => {} }))
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement(AttentionCard, { items })) })
    expect(el.querySelectorAll('.pc-attention > button')).toHaveLength(5)
    const all = [...el.querySelectorAll('button')].find(b => b.textContent === 'All 7')
    expect(all).toBeTruthy()
    await act(async () => { all.click() })
    const dlg = document.querySelector('.pc-drawer')
    expect([...dlg.querySelectorAll('button')].filter(b => /Line \d/.test(b.textContent))).toHaveLength(7)
    act(() => root.unmount())
  })
  it('loading state is a skeleton of the real layout (6 KPI tiles, chart + attention, table rows), no "Calculating" text', async () => {
    const { DeskSkeleton } = await import('./pcDesk.jsx')
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement(DeskSkeleton, { tab: 'overall', onSub: () => {}, counts: {} })) })
    const sk = el.querySelector('.pc-skeleton')
    expect(sk.getAttribute('aria-label')).toBe('Loading product costs')
    expect(sk.querySelector('.pc-kpis').children).toHaveLength(6)
    expect(sk.querySelector('.pc-row2').children).toHaveLength(2)
    expect(el.querySelectorAll('.m-skeleton').length).toBeGreaterThan(80)
    expect(text(el)).not.toMatch(/Calculating|15 seconds/)
    act(() => root.unmount())
  })
  it('Download Excel exports the current view: group rows plus SKU rows with category and sub-category', async () => {
    const { el, root } = await render('domestic')
    downloads.length = 0
    await act(async () => { [...el.querySelector('.pc-bar2').querySelectorAll('button')].at(-1).click() })
    expect(downloads).toHaveLength(1)
    expect(downloads[0].name).toMatch(/by_subcategory/)
    const lv = downloads[0].rows.map(r => r.Level)
    expect(lv.filter(l => l === 'Sub-category')).toHaveLength(2)
    expect(lv.filter(l => l === 'SKU')).toHaveLength(2) // every SKU, expanded or not
    const sku = downloads[0].rows.find(r => r.Level === 'SKU' && r.SKU === 'FR-CH1')
    expect(sku.Category).toBe('Furniture'); expect(sku['Sub-category']).toBe('Chairs')
    expect(sku).toHaveProperty('ASP ex-GST'); expect(sku).toHaveProperty('COGS % of price')
    act(() => root.unmount())
  })
  it('In-house: placeholder, no API call', async () => {
    calls.length = 0
    const { el, root } = await render('inhouse')
    expect(text(el)).toContain('In-house: not available yet')
    expect(calls).toHaveLength(0)
    act(() => root.unmount())
  })
})
