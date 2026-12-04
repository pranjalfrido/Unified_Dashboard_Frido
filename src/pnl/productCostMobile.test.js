// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { computeImport, computeOverall } from '../../api/_importCostCalc.js'
import { computeDomestic } from '../../api/_productCostCalc.js'

// Product Cost Analysis on a phone (docs/PRODUCT_COST_MOBILE_PROMPT.md) + the P&L title switcher. Same fixtures as
// ProductCostPage.test.js (the real calculation, shaped by the server's summaryOf); the window starts at 390 px.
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
  // SKU-master names are kept distinct from the Tally names and sub-categories, so the naming test can find any leak.
  itemMaster: new Map([['FR-HP1', { name: 'Zeta Gel Heel Cushion', category: 'Foot', sub_category: 'Heel' }], ['FR-CH1', { name: 'ErgoLuxe Chair ï¿½ Tan', category: 'Furniture', sub_category: 'Chairs' }], ['FR-BT1', { name: 'Kappa Posture Strap', category: 'Ortho', sub_category: 'Belts' }]]),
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
        : b.action === 'detail' ? (globalThis.__pcDetail || { trend: [], bom: [], lines: [], sourceLines: [], shipments: [] })
          : { ...summaryOf(c, '2026-06'), startMonth: '2026-05', endMonth: '2026-06', source: b.source, loadedAt: '2026-12-03T10:00:00Z' }
    return { ok: true, status: 200, json: async () => json }
  }),
}))

beforeAll(async () => {
  Object.defineProperty(window, 'innerWidth', { value: 390, writable: true, configurable: true })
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
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const resize = async w => { window.innerWidth = w; await act(async () => { window.dispatchEvent(new Event('resize')) }); await settle() }
// Phone tile values (MasterTrendCard tiles) and laptop tile values (.pc-kpi-value), in order.
const phoneTiles = el => [...el.querySelectorAll('.master-tiles button')].map(b => b.children[1].children[0].textContent)
const deskTiles = el => [...el.querySelectorAll('.pc-kpi .pc-kpi-value')].map(v => v.textContent)

describe('P&L pages list and the phone title switcher', () => {
  it('one list of P&L pages: Channel-wise P&L always, Product Cost only with access', async () => {
    const { pnlPagesFor, PNL_PAGES } = await import('./pnlPages.js')
    expect(pnlPagesFor({ canProductCost: false }).map(p => p.id)).toEqual(['channel'])
    expect(pnlPagesFor({ canProductCost: true }).map(p => [p.label, p.short])).toEqual([['Channel-wise P&L', 'P&L'], ['Product Cost Analysis', 'Product Cost']])
    expect(PNL_PAGES.every(p => p.desc && p.icon)).toBe(true)
  })
  it('MobilePageHeader: title + ▾ opens "Switch to" with ✓ on the current page; one page = plain title, no ▾', async () => {
    const { default: MobilePageHeader } = await import('../responsive/MobilePageHeader.jsx')
    const pick = vi.fn()
    const items = [{ id: 'channel', label: 'P&L', desc: 'By channel · revenue to CM2', icon: '₹', current: true, onSelect: vi.fn() }, { id: 'product-cost', label: 'Product Cost', desc: 'COGS per SKU from purchase ledgers', icon: '◧', onSelect: pick }]
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement(MobilePageHeader, { title: 'P&L', sub: 'Overall', switcher: { label: 'Switch P&L page', items } })) })
    const btn = el.querySelector('.mph-switch')
    expect(btn.getAttribute('aria-haspopup')).toBe('menu')
    expect(btn.querySelector('b').textContent).toBe('P&L')
    expect(btn.querySelector('.mph-caret')).toBeTruthy()
    expect(text(btn)).toBe('P&LOverall') // the context stays after the ▾ (an icon, no text)
    await act(async () => { btn.click() })
    const menu = document.querySelector('.mph-swmenu')
    expect(text(menu)).toContain('Switch to')
    const rows = [...menu.querySelectorAll('[role=menuitem]')]
    expect(rows.map(r => r.querySelector('b').textContent)).toEqual(['P&L', 'Product Cost'])
    expect(rows[0].getAttribute('aria-current')).toBe('page')
    expect(text(rows[0])).toContain('✓')
    await act(async () => { rows[1].click() })
    expect(pick).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.mph-swmenu')).toBeNull()
    await act(async () => { root.render(createElement(MobilePageHeader, { title: 'P&L', sub: 'Overall', switcher: { items: items.slice(0, 1) } })) })
    expect(el.querySelector('.mph-switch')).toBeNull()
    expect(el.querySelector('.mph-title b').textContent).toBe('P&L')
    act(() => root.unmount())
  })
  it('source chips: In-house is faded but can be tapped', async () => {
    const { default: MobilePageHeader } = await import('../responsive/MobilePageHeader.jsx')
    const onChip = vi.fn()
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement(MobilePageHeader, { title: 'Product Cost', chips: [{ id: 'overall', label: 'Overall' }, { id: 'inhouse', label: 'In-house', dim: true }], activeChip: 'overall', onChip })) })
    const ih = [...el.querySelectorAll('.mph-chip')].find(c => c.textContent === 'In-house')
    expect(ih.className).toContain('mph-dim')
    expect(ih.disabled).toBe(false)
    await act(async () => { ih.click() })
    expect(onChip).toHaveBeenCalledWith('inhouse')
    act(() => root.unmount())
  })
})

describe('SearchableMultiSelect: optional selectedText', () => {
  it('without it: "<label> · N selected" (every other page); with it: the page\'s own text', async () => {
    const { SearchableMultiSelect } = await import('../inventory/theme.jsx')
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    const base = { options: ['A', 'B', 'C'], selected: ['A', 'B'], onChange: () => {} }
    await act(async () => { root.render(createElement(SearchableMultiSelect, { ...base, label: 'Category' })) })
    expect(text(el.querySelector('button span'))).toBe('Category · 2 selected')
    await act(async () => { root.render(createElement(SearchableMultiSelect, { ...base, label: 'Sub-category', selectedText: n => `Sub-cat · ${n}` })) })
    expect(text(el.querySelector('button span'))).toBe('Sub-cat · 2')
    await act(async () => { root.render(createElement(SearchableMultiSelect, { ...base, selected: ['A'], label: 'Sub-category', selectedText: n => `Sub-cat · ${n}` })) })
    expect(text(el.querySelector('button span'))).toBe('A') // one pick: its name, as before
    act(() => root.unmount())
  })
})

describe('Product Cost on a phone', () => {
  it('Overall: preview strip, trend card with 6 tiles, sections in mockup order; same 6 KPI values and top sub-category rows as the laptop', async () => {
    const onCtrl = vi.fn()
    const { el, root } = await render('overall', () => {}, onCtrl)
    const t = text(el)
    expect(t).toContain('Preview · Not used in P&L yet')
    expect([...el.querySelectorAll('.master-tiles button')].map(b => b.children[0].textContent)).toEqual(['Spend', 'COGS/unit Δ', 'COGS % price', 'SKUs costed', 'Mapped', 'Not in COGS'])
    const order = ['Needs attention', 'SKU cost', 'Cost movement', 'Vendor savings', 'Data health'].map(s => t.indexOf(s))
    expect(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1]))).toBe(true)
    expect(el.querySelector('.pc-kpi')).toBeNull() // no laptop parts on a phone
    const phone = phoneTiles(el)
    const subs = [...el.querySelectorAll('#pc-skus .pcm-row')].slice(0, 5).map(r => [r.querySelector('.pcm-name').textContent, r.querySelector('.pcm-val').textContent])
    expect(subs.length).toBeGreaterThan(0)
    // Header handoff: filter count and the "Filtered:" strip (none yet)
    const ctrl = onCtrl.mock.calls.filter(c => c[0]).at(-1)[0]
    expect(ctrl.filterCount).toBe(0)
    expect(ctrl.strip.items).toEqual([])
    // Same page on a laptop
    await resize(1366)
    expect(deskTiles(el)).toEqual(phone)
    const groups = [...el.querySelectorAll('.pc-grouprow')].slice(0, 5)
    expect(groups.map(g => g.querySelector('span[title]').textContent)).toEqual(subs.map(s => s[0]))
    subs.forEach(([, sales], i) => expect(text(groups[i])).toContain(sales))
    await resize(390)
    act(() => root.unmount())
  })
  it('never shows a SKU-master product name (sub-category / SKU code only), in the page or a sheet', async () => {
    const { el, root } = await render('domestic')
    const names = ['Zeta Gel Heel Cushion', 'ErgoLuxe Chair', 'Kappa Posture Strap']
    for (const n of names) expect(text(el)).not.toContain(n)
    await act(async () => { el.querySelector('#pc-skus .pcm-row').click() })
    await settle()
    const dlg = document.querySelector('[role=dialog]')
    expect(text(dlg)).toMatch(/COGS build-up · per unit/i)
    for (const n of names) expect(text(dlg)).not.toContain(n)
    const sku = dlg.querySelector('.pcm-row')
    await act(async () => { sku.click() })
    await settle()
    expect(text(document.querySelector('[role=dialog]'))).toMatch(/FR-(CH|BT)1/)
    for (const n of names) expect(text(document.querySelector('[role=dialog]'))).not.toContain(n)
    act(() => root.unmount())
  })
  it('Import: Goods spend hero, the laptop\'s 6 tiles and values, Shipments and Duty by sub-category', async () => {
    const { el, root } = await render('import')
    expect([...el.querySelectorAll('.master-tiles button')].map(b => b.children[0].textContent)).toEqual(['Goods', 'Landed ÷ goods', 'Duty %', 'Frt + CHA %', 'Pending', 'Flagged'])
    expect(text(el)).toContain('Goods spend')
    for (const s of ['Shipments', 'Duty by sub-category', 'Data health']) expect(text(el)).toContain(s)
    expect(text(el)).not.toContain('Vendor savings')
    const phone = phoneTiles(el)
    await resize(1366)
    expect(deskTiles(el)).toEqual(phone)
    await resize(390)
    act(() => root.unmount())
  })
  it('In-house: a placeholder card, no data request', async () => {
    calls.length = 0
    const { el, root } = await render('inhouse')
    expect(text(el)).toContain('Not available yet')
    expect(calls).toHaveLength(0)
    act(() => root.unmount())
  })
  it('a filter shows up in the header strip and count; ✕ on the strip clears it', async () => {
    const onCtrl = vi.fn()
    const { root } = await render('domestic', () => {}, onCtrl)
    const last = () => onCtrl.mock.calls.filter(c => c[0]).at(-1)[0]
    await act(async () => { last().openFilters() })
    const sheet = document.querySelector('[role=dialog]')
    await act(async () => { [...sheet.querySelectorAll('button')].find(b => b.textContent.startsWith('Category')).click() })
    const box = [...document.querySelectorAll('[role=dialog] label')].find(l => l.textContent.includes('Furniture'))
    await act(async () => { box.querySelector('input').click() })
    await act(async () => { [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.startsWith('Apply')).click() })
    await settle()
    expect(last().filterCount).toBe(1)
    expect(last().strip.items).toEqual([{ key: 'category', label: 'Category', text: 'Furniture' }])
    await act(async () => { last().strip.onRemove('category') })
    await settle()
    expect(last().filterCount).toBe(0)
    act(() => root.unmount())
  })
  it('SKU cost rows: name + sales 60d, meta + COGS % pill, a full-width third line with whole rupees; no per-row "sales 60d"', async () => {
    const { el, root } = await render('overall')
    const rows = [...el.querySelectorAll('#pc-skus .pcm-cost')]
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) {
      expect(r.querySelector('.pcm-meta').textContent).toMatch(/^\d[\d,]* SKUs? · /)
      const l3 = r.querySelector('.pcm-l3')
      expect(l3.style.gridColumn).toBe('1 / -1')
      expect(l3.textContent).toMatch(/^COGS (₹[\d,]+|—) · ASP (₹[\d,]+|—)( · [+−]\d+\.\d% vs \w{3})?$/) // no paise
      expect(r.textContent).not.toContain('sales 60d')
    }
    // SKU level: "Sub-category · Source"
    await act(async () => { [...el.querySelectorAll('#pc-skus [role=tab], #pc-skus button')].find(b => b.textContent === 'SKU').click() })
    await settle()
    const sku = el.querySelector('#pc-skus .pcm-cost')
    expect(sku.querySelector('.pcm-name').textContent).toMatch(/^FR-/)
    expect(sku.querySelector('.pcm-meta').textContent).not.toMatch(/SKUs/)
    act(() => root.unmount())
  })
  const NB = String.fromCharCode(160)
  it('SKU sheet: one path line "‹ Category › Sub-category · …" as the back link; purchase lines as phone rows; build-up chips + P&L COGS line, no "Margin:" sentence', async () => {
    globalThis.__pcDetail = { trend: [], bom: [], sourceLines: [], shipments: [], lines: [{ date: '2026-10-03', voucher: 'PV-101', vendor: 'Acme Traders', name: 'Tally line name', qty: 336, rate: 270, value: 90720 }, { date: '2026-10-09', voucher: 'PV-102', vendor: 'Beta Co', name: 'Other Tally name', qty: 10, rate: 269.5, value: 2695 }] }
    const { el, root } = await render('domestic')
    await act(async () => { el.querySelector('#pc-skus .pcm-row').click() })
    await settle()
    const subName = document.querySelector('[role=dialog]').getAttribute('aria-label')
    await act(async () => { document.querySelector('[role=dialog] .pcm-cost').click() })
    await settle(); await settle()
    const dlg = document.querySelector('[role=dialog]')
    const path = dlg.querySelector('.pcm-path')
    expect(path.tagName).toBe('BUTTON')
    expect(path.textContent.startsWith(`‹${NB}`)).toBe(true)
    expect(path.textContent).toContain(`${NB}›${NB}${subName}${NB}·${NB}`)
    expect(text(dlg).split(subName).length - 1).toBe(1) // the sub-category shows once
    expect(text(dlg)).not.toContain('Margin:')
    const ln = dlg.querySelector('#pcm-lines .pcm-drow')
    expect(text(ln)).toContain('3 Oct 26 · PV-101')
    expect(text(ln)).toContain('Acme Traders')
    expect(text(ln)).toContain('Tally line name')
    expect(text(ln)).toContain('336 × ₹270')
    expect(text(dlg.querySelectorAll('#pcm-lines .pcm-drow')[1])).toContain('10 × ₹269.50') // paise kept when the rate has them
    expect(dlg.querySelector('.pcm-tally')).toBeNull() // names differ: per row
    expect(dlg.querySelector('table')).toBeNull() // no laptop table above the trend
    await act(async () => { path.click() })
    expect(document.querySelector('[role=dialog]').getAttribute('aria-label')).toBe(subName)
    delete globalThis.__pcDetail
    act(() => root.unmount())
  })
  it('SKU sheet: one Tally name for all lines shown once under the heading; build-up in whole rupees; trend in the build-up greens, no axes', async () => {
    const line = { vendor: 'Acme Traders', name: 'Same Tally name', qty: 5, rate: 100, value: 500 }
    globalThis.__pcDetail = { bom: [], sourceLines: [], shipments: [], lines: [{ ...line, date: '2026-10-03', voucher: 'PV-1' }, { ...line, date: '2026-10-04', voucher: 'PV-2' }],
      trend: [{ m: '2026-05', product: null }, { m: '2026-06', product: 250.4, duty: 20, fc: 23.6, packaging: 4, dexp: 21.5, cogs: 319.5 }] }
    const { el, root } = await render('domestic')
    await act(async () => { el.querySelector('#pc-skus .pcm-row').click() })
    await settle()
    await act(async () => { document.querySelector('[role=dialog] .pcm-cost').click() })
    await settle(); await settle()
    const dlg = document.querySelector('[role=dialog]')
    expect(text(dlg.querySelector('.pcm-tally'))).toBe('Same Tally name')
    expect(text(dlg).split('Same Tally name').length - 1).toBe(1)
    const legend = [...dlg.querySelectorAll('[role=img]')][0].parentElement.textContent
    expect(legend).not.toMatch(/₹[\d,]+\.\d\d/) // build-up legend: whole rupees
    const tr = dlg.querySelector('.pcm-trend')
    expect(tr.querySelector('svg')).toBeNull() // no chart axes
    expect(text(tr)).toContain('₹320') // whole-rupee COGS above the column
    for (const l of ['Goods', 'Duty', 'Freight + CHA', 'Packaging', 'Direct exp']) expect(text(tr)).toContain(l)
    const colours = [...tr.querySelectorAll('div[style*="background"]')].map(d => d.style.background)
    expect(colours.length).toBe(5)
    const blueish = c => { const [r, g, b] = (c.match(/\d+/g) || []).map(Number); return b > r && b > g }
    expect(colours.filter(blueish)).toEqual([]) // no blue: greens + amber-gold only
    delete globalThis.__pcDetail
    act(() => root.unmount())
  })
  it('Import SKU sheet: shipment rows (invoice · date, vendor, status; landed / unit, goods); a tap shows the linked charge vouchers', async () => {
    globalThis.__pcDetail = { trend: [], bom: [], lines: [], sourceLines: [], shipments: [{ id: 'S1', date: '2026-10-05', voucher: 'INV-9', vendor: 'Shenzhen Co', qty: 100, usd: 1000, roe: 84, goods: 84000, duty: 8000, freight: 2000, cha: 1000, landed: 95000, status: 'complete',
      charges: [{ ledger: 'Customs duty', voucher: 'JV-7', date: '2026-10-06', rule: 'L1', days: 1, toSku: 8000, value: 8000 }] }] }
    const { el, root } = await render('import')
    await act(async () => { el.querySelector('#pc-skus .pcm-row').click() })
    await settle()
    await act(async () => { document.querySelector('[role=dialog] .pcm-cost').click() })
    await settle(); await settle()
    const ship = document.querySelector('[role=dialog] #pcm-ships .pcm-drow')
    expect(text(ship)).toContain('INV-9 · 5 Oct 26')
    expect(text(ship)).toContain('Shenzhen Co')
    expect(text(ship)).toContain('Complete')
    expect(text(ship)).toContain('₹950.00/unit')
    expect(text(ship)).toContain('goods ₹84,000')
    expect(text(document.querySelector('#pcm-ships'))).not.toContain('Customs duty')
    await act(async () => { ship.click() })
    const box = text(document.querySelector('#pcm-ships'))
    for (const x of ['Customs duty', 'JV-7', 'L1 same date', '1 day', '₹8,000']) expect(box).toContain(x)
    delete globalThis.__pcDetail
    act(() => root.unmount())
  })
  it('SKU codes never break inside: each code is kept on one line', async () => {
    const { Codes } = await import('./pcPhoneKit.jsx')
    const el = document.createElement('div'); document.body.appendChild(el)
    const root = createRoot(el)
    await act(async () => { root.render(createElement('span', null, createElement(Codes, null, 'Biggest cost increase: FR-ULMT75X60X2 and FR-CH1'))) })
    const spans = [...el.querySelectorAll('span span')]
    expect(spans.map(x => [x.textContent, x.style.whiteSpace])).toEqual([['FR-ULMT75X60X2', 'nowrap'], ['FR-CH1', 'nowrap']])
    expect(text(el)).toBe('Biggest cost increase: FR-ULMT75X60X2 and FR-CH1')
    act(() => root.unmount())
  })
})
