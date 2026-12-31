// @vitest-environment jsdom
// r11: admin-only Check chips, draft PO note, "Not in stock table" tag, Open POs wording.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { checkChip, flagReason, draftOf } from './checkFlags.js'
import { INFO2 } from './infoText2.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 60)) })
let cur
afterEach(() => { if (cur) act(() => cur.unmount()); cur = null; document.body.innerHTML = '' })

const rule = { qtyMult: 5, rateMult: 3, minQty: 20 }
describe('r11 helpers', () => {
  it('reason text for quantity and rate flags', () => {
    const s = { flags: { rule } }
    expect(flagReason({ sku: 'A', f: ['qty'], q: 1568, q7: 20 }, s)).toBe('Order qty 1,568 is more than 5× the r7 value (20)')
    expect(flagReason({ sku: 'A', f: ['quantity'], q: 100, q7: 10 }, s)).toContain('more than 5× the r7 value (10)')
    expect(flagReason({ sku: 'B', f: ['rate'], now: 0.7, normal: 0.2 }, s)).toBe('Forecast/now rate 0.7 is more than 3× Normal (0.2)')
    expect(flagReason({ sku: 'C', f: ['qty', 'rate'], q: 50, q7: 5, now: 3, normal: 1 }, s)).toContain('. Forecast/now rate')
  })
  it('chip only for admins; counts SKUs on a product', () => {
    const s = { flags: { rule, list: [{ sku: 'A', f: ['qty'], q: 100, q7: 10 }, { sku: 'B', f: ['rate'], now: 3, normal: 1 }] } }
    expect(checkChip(s, [{ sku: 'A' }], false)).toBeNull()
    expect(checkChip(s, [{ sku: 'X' }], true)).toBeNull()
    expect(checkChip(s, [{ sku: 'A' }], true).text).toBe('Check')
    const c = checkChip(s, [{ sku: 'A' }, { sku: 'B' }, { sku: 'X' }], true)
    expect(c.text).toBe('Check · 2'); expect(c.title).toContain('A: Order qty'); expect(c.title).toContain('B: Forecast')
  })
  it('draft PO sum and info text', () => {
    expect(draftOf(new Map([['A', { draftPo: 5 }], ['B', { draftPo: 7 }]]), [{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }])).toBe(12)
    expect(INFO2.openPos).toMatch(/approved or amended/i)
  })
})

async function mountPlanner(isAdmin, phone) {
  vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
  const { useDemandPlan } = await import('./useDemandPlan.js')
  const Tab = (await import('./OrderPlannerTab.jsx')).default
  function Probe() {
    const d = useDemandPlan({ isAdmin, allowedTabs: null })
    if (!d.plan) return h('div', null, 'loading')
    const first = d.products[0].rows[0].sku, second = d.products[0].rows[1]?.sku
    const skus = d.summary.skus.map(s => (s.sku === first ? { ...s, draftPo: 40, notInStockTable: true } : s))
    const summary = { ...d.summary, skus, flags: { rule, ref: 'r7', n: 1, list: [{ sku: second || first, f: ['qty'], q: 900, q7: 30, now: 1, normal: 1, fc: 1, mode: 'known' }] } }
    return h('div', { className: `dp${phone ? ' phone' : ''}` }, h(Tab, { d: { ...d, summary, openProduct: () => {}, goTab: () => {} }, phone }))
  }
  const div = document.createElement('div'); document.body.appendChild(div)
  cur = createRoot(div)
  await act(async () => { cur.render(h(Probe)) }); await wait()
  return div
}

describe('r11 planner', () => {
  it('phone card: admin sees Check chip with reason, draft note for all', async () => {
    const div = await mountPlanner(true, true)
    expect(div.querySelector('[data-testid="check-chip"]')).toBeTruthy()
    expect(div.querySelector('[data-testid="check-chip"]').title).toContain('Order qty 900 is more than 5× the r7 value (30)')
    expect(div.querySelector('[data-testid="draft-po-note"]').textContent).toBe('Draft PO 40 units (not counted)')
  })
  it('phone card: member sees no Check chip but still sees the draft note', async () => {
    const div = await mountPlanner(false, true)
    expect(div.querySelector('[data-testid="check-chip"]')).toBeNull()
    expect(div.querySelector('[data-testid="draft-po-note"]')).toBeTruthy()
    expect(div.textContent).not.toMatch(/\b(COGS|CM1|CM2|S&D|unit cost|at cost)\b/i)
  })
  it('laptop: admin chip on product row; member none', async () => {
    let div = await mountPlanner(true, false)
    expect(div.querySelector('[data-testid="check-chip"]')).toBeTruthy()
    act(() => cur.unmount()); cur = null; document.body.innerHTML = ''
    div = await mountPlanner(false, false)
    expect(div.querySelector('[data-testid="check-chip"]')).toBeNull()
  })
})

describe('r11 product page', () => {
  it('shows Draft PO line, Open POs info, per-SKU chip (admin) and Not in stock table tag', async () => {
    const { fixtureSummary: S, fixtureToday: TODAY } = await import('../fixtures.js')
    const { defaultControls, planAll } = await import('../plan.js')
    const { rollupProducts } = await import('../product.js')
    const ProductPanel = (await import('./ProductPanel.jsx')).default
    const controls = defaultControls(), plan0 = planAll(S, controls, TODAY), products = rollupProducts(plan0, S)
    const pick = [...products].sort((a, b) => b.rows.length - a.rows.length)[0]
    const lv = pick.rows.filter(r => !r.notForSale), a = lv[0].sku, b = lv[1].sku
    const summary = { ...S, skus: S.skus.map(s => (s.sku === a ? { ...s, draftPo: 25, notInStockTable: true } : s)), flags: { rule, list: [{ sku: b, f: ['rate'], now: 3, normal: 1 }] } }
    for (const admin of [true, false]) {
      const d = { summary, plan: plan0, products, controls, today: TODAY, tab: 'planner', openKey: pick.key, closeProduct: vi.fn(), loadHistory: () => Promise.resolve({ weeks: [] }), setProductOverride: vi.fn(), setQtyEdit: vi.fn(), access: { admin } }
      const host = document.createElement('div'); document.body.appendChild(host); cur = createRoot(host)
      act(() => cur.render(h(ProductPanel, { d, phone: true }))); await wait()
      expect(document.body.querySelector('[data-testid="draft-po-line"]').textContent).toBe('Draft PO: 25 units (not counted)')
      expect(document.body.textContent).toContain('Open POs')
      expect(document.body.querySelector('[data-testid="not-in-stock-tag"]')).toBeTruthy()
      expect(!!document.body.querySelector('[data-testid="check-chip"]')).toBe(admin)
      act(() => cur.unmount()); cur = null; document.body.innerHTML = ''
    }
  })
})
