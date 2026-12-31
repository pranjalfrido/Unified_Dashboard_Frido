// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { fixtureSummary as FS } from '../fixtures.js'
import { trimSummary } from '../access.js'
import TrendsTab from './TrendsTab.jsx'
import VariantBalanceTab from './VariantBalanceTab.jsx'
import SlowDeadTab from './SlowDeadTab.jsx'
import { VariantBody, useVariantInputs, skusOf, evaluateProduct } from './variantUi.jsx'
import { variantProductList } from '../variantProducts.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const S0 = typeof FS === 'function' ? FS() : FS

async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
  return { div, root, text: () => { const c = div.cloneNode(true); c.querySelectorAll('style').forEach(x => x.remove()); return c.textContent } }
}
const dFor = (summary, access) => ({ summary, access, products: [], plan: { bySku: {}, rows: [] }, openProduct() {}, goTab() {}, setPlannerFilter() {}, today: '2026-12-29' })

describe('Trends tab: one view with a level toggle', () => {
  it('shows the toggle, both growth kinds, J-D months and the months-used line', async () => {
    const t = await mount(h(TrendsTab, { d: dFor(S0, { cost: true, margin: true }), phone: false }))
    const txt = t.div.textContent
    for (const w of ['Category', 'Product', 'SKU', 'like-for-like', 'Units sold', 'Revenue', 'Demand YoY', 'total', 'Months used', 'Seasonality']) expect(txt).toContain(w)
    t.root.unmount()
  })
})

describe('no cost / margin access: nothing about CM or cost is rendered', () => {
  const acc = { cost: false, margin: false }
  const S = trimSummary(S0, acc)
  it('variant products list', async () => {
    const t = await mount(h(VariantBalanceTab, { d: dFor(S, acc), phone: false }))
    expect(t.text().match(/CM1|CM2|at cost|Revenue kept|Suggested price/i)?.[0] ?? null).toBeNull()
    t.root.unmount()
  })
  it('variant body without margin hides price, CM columns and sliders', async () => {
    const key = variantProductList(S, {}, { margin: false, cost: false })[0]?.key
    const skus = skusOf(S, key)
    function Probe() { const vi = useVariantInputs(); return h(VariantBody, { d: dFor(S, acc), ev: evaluateProduct(skus, vi.get(key)), skus, inp: vi.get(key), vi }) }
    const t = await mount(h(Probe))
    expect(t.text().match(/CM1|CM2|Switch share|Export price list|Suggested/i)?.[0] ?? null).toBeNull()
    expect(t.div.querySelectorAll('input[type=range]').length).toBe(0)
    t.root.unmount()
  })
  it('slow & dead and summary hide cost and margin', async () => {
    const t = await mount(h(SlowDeadTab, { d: dFor(S, acc), phone: false }))
    expect(t.text().match(/CM1|CM2|at cost|Clearance/)?.[0] ?? null).toBeNull()
    t.root.unmount()
  })
})

describe('variant panel for a user with access', () => {
  it('variant rows show SKU code only and the columns asked for', async () => {
    const acc = { cost: true, margin: true }
    const key = variantProductList(S0, {})[0].key
    const skus = skusOf(S0, key)
    function Probe() { const vi = useVariantInputs(); return h(VariantBody, { d: dFor(S0, acc), ev: evaluateProduct(skus, vi.get(key)), skus, inp: vi.get(key), vi }) }
    const t = await mount(h(Probe))
    for (const w of ['Share of demand', 'Stock', 'Cover', 'Backlog', 'Price now', 'Suggested', 'Change', 'Margin after', 'Effect']) expect(t.div.textContent).toContain(w)
    expect(t.div.textContent).not.toMatch(/CM2|at cost/)
    expect(t.div.querySelectorAll('input[type=range]').length).toBeGreaterThan(0)
    const first = t.div.querySelector('tbody tr td b').textContent
    expect(skus.map(s => s.sku)).toContain(first)
    t.root.unmount()
  })
})
