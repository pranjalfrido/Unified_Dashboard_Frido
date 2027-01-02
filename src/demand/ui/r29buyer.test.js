// @vitest-environment jsdom
// r29 buyer walk-through fixes (ui/buyer-pass).
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'fs'
import { parseQtyInput, countRateEdits } from './plannerModel.js'
import { fixText } from '../format.js'
import { poDraftRows, poAssumedRows } from '../exports.js'
import { KPI_INFO } from './infoText.js'
import { INFO2 } from './infoText2.js'
import { Sheet, cleanName } from './kit.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  return { div, root }
}

describe('order qty typed in the planner', () => {
  it('accepts thousands separators, clears on empty, rejects junk', () => {
    expect(parseQtyInput('1,200')).toBe(1200)
    expect(parseQtyInput(' 1 200 ')).toBe(1200)
    expect(parseQtyInput('12,34,567')).toBe(1234567)
    expect(parseQtyInput('17.6')).toBe(18)
    expect(parseQtyInput('0')).toBe(0)
    expect(parseQtyInput('')).toBe(null)
    expect(parseQtyInput('  ')).toBe(null)
    expect(parseQtyInput('abc')).toBe(undefined)
    expect(parseQtyInput('-5')).toBe(undefined)
  })
})

describe('planning chip edit count', () => {
  it('does not double-count custom rates and ignores cleared overrides', () => {
    expect(countRateEdits({ overrides: { A: { method: 'custom', customRate: 5 } }, productOverrides: {} })).toBe(0)
    expect(countRateEdits({ overrides: { A: {} }, productOverrides: { P: {} } })).toBe(0)
    expect(countRateEdits({ overrides: { A: { lt: 30 }, B: { method: 'normal' }, C: { targetDoi: null } }, productOverrides: { P: { method: 'custom', customTotal: 9, targetDoi: 60 } } })).toBe(3)
    expect(countRateEdits(null)).toBe(0)
  })
})

describe('double-encoded item-master names', () => {
  it('repairs the sequences seen in the payload', () => {
    expect(fixText('Frido ErgoLuxe Executive Chair \u00ef\u00bf\u00bd Black')).toBe('Frido ErgoLuxe Executive Chair \u2013 Black')
    expect(fixText('Frido Bear Grip Bath Mat \u00e2\u20ac\u201c 800\u00c3\u2014400 mm')).toBe('Frido Bear Grip Bath Mat \u2013 800\u00d7400 mm')
    expect(fixText('Cap\u00c2\u00a0Grey')).toBe('Cap Grey')
    expect(fixText('Frido Men\uFFFDs Formal')).toBe("Frido Men's Formal")
    expect(fixText('Protector Grey\uFFFD- 60')).toBe('Protector Grey- 60')
    expect(fixText('Plain name')).toBe('Plain name')
    expect(fixText(null)).toBe(null)
    expect(cleanName('Wide\u00ef\u00bf\u00bd- All Black')).toBe('Wide- All Black')
  })
  it('PO draft and PO lines check CSVs carry the repaired name', () => {
    const r = { sku: 'X1', name: 'Chair \u00ef\u00bf\u00bd Black', source: 'Import', vendor: 'V', status: 'Critical', lt: 60, carton: 1, orderQty: 5, rate: 1, method: 'forecast' }
    // r30: Product = the screen product name; the repaired item-master name moves to "SKU name"
    expect(poDraftRows([{ ...r, product: 'Cat::Office Chair' }])[0]).toMatchObject({ Product: 'Office Chair', 'SKU name': 'Chair \u2013 Black' })
    expect(poAssumedRows([{ sku: 'X1', name: 'Pillow \u00e2\u20ac\u201c Grey', product: 'Cat::Pillow', poAssumedLines: [{ po: 'P1', counted: false, rule: 'suspect' }] }])[0]).toMatchObject({ Product: 'Pillow', 'SKU name': 'Pillow \u2013 Grey' })
  })
})

describe('cost-free wording (nobody sees cost on this page)', () => {
  it('laptop KPI tooltips for To order now / Overstock / Stock in slow variants no longer talk about cost', () => {
    expect(KPI_INFO.toOrderNow).not.toMatch(/unit cost/i)
    expect(KPI_INFO.overstock).not.toMatch(/at cost/i)
    expect(INFO2.vbSlowCost).not.toMatch(/money|at cost/i)
  })
  it('Overstock sub-line names both cover limits, not only 180 days', () => {
    const src = readFileSync('src/demand/ui/SummaryTab.jsx', 'utf8')
    expect(src).not.toMatch(/SKUs over 180 days cover/)
    expect(src).toMatch(/180 d import, 120 d other/)
  })
})

describe('Sheet', () => {
  it('closes on Escape', async () => {
    let closed = 0
    function Probe() { const [open, setOpen] = useState(true); return h(Sheet, { open, onClose: () => { closed++; setOpen(false) }, title: 'T' }, 'body') }
    const a = await mount(h(Probe))
    expect(document.querySelector('.dp-sheet')).toBeTruthy()
    expect(document.querySelector('.dp-sheet').getAttribute('aria-modal')).toBe('true')
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(closed).toBe(1)
    expect(document.querySelector('.dp-sheet')).toBeNull()
    a.root.unmount()
  })
})

describe('Marketing phone product row', () => {
  it('is not a <button> (the ⓘ inside it is a button: no nested buttons)', () => {
    const src = readFileSync('src/demand/ui/MarketingPlanTab.jsx', 'utf8')
    expect(src).not.toMatch(/<button type="button" className="nm"/)
    expect(src).toMatch(/<div role="button" tabIndex=\{0\} className="nm"/)
  })
})

describe('product drawer keeps the variant it opened on', () => {
  it('typing a Custom rate does not jump to another variant (pinned selection)', async () => {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./useDemandPlan.js')
    const { default: ProductPanel } = await import('./ProductPanel.jsx')
    const { fixtureSummary } = await import('../fixtures.js')
    // a product with 2+ live variants
    const byProd = new Map(); for (const s of fixtureSummary.skus) if (!s.notForSale) byProd.set(s.product, [...(byProd.get(s.product) || []), s])
    const key = [...byProd].find(([, v]) => v.length >= 2)?.[0]
    expect(key).toBeTruthy()
    let api = null
    function Probe() {
      const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
      api = d
      if (!d.plan) return h('div', null, 'loading')
      return h(ProductPanel, { d: { ...d, openKey: key, loadHistory: () => Promise.resolve(null) }, phone: false })
    }
    const a = await mount(h(Probe))
    await act(async () => { await new Promise(r => setTimeout(r, 80)) })
    const sel = document.querySelector('select[aria-label="Variant"]')
    expect(sel).toBeTruthy()
    const first = sel.value
    // a big custom rate on the shown variant raises its order; a tiny one lowers it: either way the drawer stays on it
    for (const v of [0.01, 999]) {
      await act(async () => { api.setRateChoice(q => ({ ...q, custom: { product: { ...q.custom.product }, sku: { ...q.custom.sku, [first]: v } } })) })
      await act(async () => { await new Promise(r => setTimeout(r, 40)) })
      expect(document.querySelector('select[aria-label="Variant"]').value).toBe(first)
    }
    a.root.unmount()
  })
})

describe('variant price list for members', () => {
  it('has no CM1 % column without margin access (the product sheet passed no access flag)', async () => {
    const { priceListRows } = await import('../exports.js')
    const ev = { name: 'P', rows: [{ changed: true, sku: 'A', role: 'fast', priceNow: 100, newPrice: 110, changePct: 0.1, marginAfter: 'OK', cm1PctAfter: 0.3 }] }
    expect(Object.keys(priceListRows([ev], { withMargin: false })[0])).not.toContain('CM1 % after')
    const src = readFileSync('src/demand/ui/variantUi.jsx', 'utf8')
    expect(src).not.toMatch(/priceListRows\(\[ev\]\)/)
    expect((src.match(/priceListRows\(\[ev\], \{ withMargin: !!d\.access\?\.margin \}\)/g) || []).length).toBe(2)
  })
})

describe('product status line', () => {
  it('says "effectively out of stock" (not "out of stock now") when stock is left in slow variants', async () => {
    const { productStatusLine } = await import('../product.js')
    const base = { status: 'Critical', gapDays: 10, gapLoss: 1000, rows: [{ orderQty: 5, lt: 30, openPo: 0 }] }
    const s1 = productStatusLine({ ...base, stock: 2262, effectivelyOos: true, runsOutDate: '2027-01-28' }, '2027-01-02', x => x, x => x)
    expect(s1.parts.join(' ')).toContain('Effectively out of stock')
    expect(s1.parts.join(' ')).not.toContain('Out of stock now')
    const s2 = productStatusLine({ ...base, stock: 0, effectivelyOos: true, runsOutDate: '2027-01-02' }, '2027-01-02', x => x, x => x)
    expect(s2.parts.join(' ')).toContain('Out of stock now.')
  })
})

describe('drawer Variant balance = Variant balance tab', () => {
  it('evaluates on SKUs carrying the planning rate (planningSummary), like the tab', () => {
    const src = readFileSync('src/demand/ui/ProductPanel.jsx', 'utf8')
    expect(src).toMatch(/skusOf\(planningSummary\(summary, d\.plan\), key\)/)
    expect(src).toMatch(/evaluateProduct\(planSkus, vi\.get\(key\)\)/)
  })
})

describe('phone rate sheet', () => {
  it('stays open after picking Custom so the rate can be typed', async () => {
    const { OptionSheet } = await import('./phoneUi.jsx')
    let closed = 0, picked = null
    const a = await mount(h(OptionSheet, { open: true, onClose: () => { closed++ }, title: 'Planning rate', value: 'forecast', options: [['forecast', 'Forecast'], ['custom', 'Custom']], onPick: v => { picked = v }, stayOpen: v => v === 'custom' }))
    const btn = l => [...document.querySelectorAll('.dp-opt')].find(b => b.textContent === l)
    await act(async () => { btn('Custom').click() })
    expect(picked).toBe('custom'); expect(closed).toBe(0)
    await act(async () => { btn('Forecast').click() })
    expect(picked).toBe('forecast'); expect(closed).toBe(1)
    a.root.unmount()
  })
})
