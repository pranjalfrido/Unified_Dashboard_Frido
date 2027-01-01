// @vitest-environment jsdom
// Laptop product drawer (mockup v3): Best 7/15/30 inside its card, one planning line with a This variant / Whole product switch and one Custom input,
// Why order + What if side by side, Variants table with Action column, Channels + Warehouses.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import ProductPanel from './ProductPanel.jsx'
import { variantTag } from './diveHelpers.js'
import { defaultControls, planAll } from '../plan.js'
import { rollupProducts } from '../product.js'
import { defaultChoice } from '../rateChoice.js'
import { fixtureSummary as S, fixtureToday as TODAY } from '../fixtures.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null; document.body.innerHTML = '' })
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 60)) })
const type = (input, v) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) })
const controls = defaultControls(), plan = planAll(S, controls, TODAY), products = rollupProducts(plan, S)
const pick = [...products].sort((a, b) => b.rows.length - a.rows.length)[0]

function mount(over = {}) {
  const setRateChoice = vi.fn()
  const d = { summary: S, plan, products, controls, today: TODAY, tab: 'planner', openKey: pick.key, closeProduct: vi.fn(), loadHistory: () => Promise.resolve({ weeks: [] }), setProductOverride: vi.fn(), setSkuOverride: vi.fn(), setQtyEdit: vi.fn(), access: {}, rateChoice: defaultChoice(), setRateChoice, ...over }
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(createElement(ProductPanel, { d, phone: false })))
  return d
}

describe('laptop product drawer v3', () => {
  it('has the mockup sections in order', async () => {
    mount(); await wait()
    const panel = document.querySelector('.dp-pnl')
    const labels = [...panel.querySelectorAll('section[aria-label]')].map(s => s.getAttribute('aria-label'))
    const at = n => labels.indexOf(n)
    expect(at('Weekly history')).toBeLessThan(at('Sale rate and planning rate'))
    expect(at('Sale rate and planning rate')).toBeLessThan(at('Why order'))
    expect(at('Why order')).toBe(at('What if') - 1)
    expect(at('What if')).toBeLessThan(at('Variants'))
    expect(at('Variants')).toBeLessThan(at('Channels'))
    expect(at('Channels')).toBe(at('Warehouses') - 1)
    expect(labels).not.toContain('Growth')
    expect(panel.querySelector('[data-testid="pp-strip"]').children.length).toBe(6)
    expect([...panel.querySelectorAll('.dp-vt3 th')].map(t => t.textContent)).toEqual(['SKU', 'Stock', 'Inbound', 'Cover', 'Plan rate', 'Order qty', 'Gap', 'Status', 'Action'])
    expect(panel.textContent).not.toMatch(/COGS|CM1|CM2|S&D|unit cost|cost price|at cost|per-unit margin/i)
  })
  it('Best card carries the 7d / 15d / 30d switch', async () => {
    const d = mount(); await wait()
    const best = [...document.querySelectorAll('.dp-rcard')].find(c => /^Best/.test(c.querySelector('.t').textContent))
    const b7 = [...best.querySelectorAll('.dp-seg button')].find(b => b.textContent === '7d')
    expect(best.querySelectorAll('.dp-seg button').length).toBe(3)
    act(() => b7.click())
    expect(d.setRateChoice.mock.calls[0][0]({ window: 30 })).toMatchObject({ window: 7 })
  })
  it('one planning line: exclude sale days + apply-to switch drive ONE custom input', async () => {
    const d = mount(); await wait()
    const line = document.querySelector('[data-testid="pp-planning"]')
    expect(line.textContent).toMatch(/Planning at .* exclude sale days .* apply to This variantWhole product/)
    expect(document.querySelectorAll('.dp-rcard input[type="number"]').length).toBe(1)
    const input = document.querySelector('[data-testid="custom-rate-input"]')
    type(input, '12.5')
    const sku = d.plan.bySku && Object.keys(d.plan.bySku)[0]
    const first = d.setRateChoice.mock.calls[0][0]({ custom: { product: {}, sku: {} } })
    expect(Object.keys(first.custom.sku).length).toBe(1); expect(Object.keys(first.custom.product).length).toBe(0); expect(sku).toBeTruthy()
    const whole = [...line.querySelectorAll('.dp-seg button')].find(b => b.textContent === 'Whole product')
    act(() => whole.click())
    type(document.querySelector('[data-testid="custom-rate-input"]'), '30')
    const second = d.setRateChoice.mock.calls[1][0]({ custom: { product: {}, sku: {} } })
    expect(second.custom.product[pick.key]).toBe(30); expect(Object.keys(second.custom.sku).length).toBe(0)
    act(() => line.querySelector('input[type="checkbox"]').click())
    expect(d.setRateChoice.mock.calls[2][0]({ excludeSale: false })).toMatchObject({ excludeSale: true })
  })
  it('Why order ends at the whole-product order qty', async () => {
    mount(); await wait()
    const why = document.querySelector('[aria-label="Why order"]')
    const total = pick.rows.reduce((a, r) => a + (r.orderQty || 0), 0)
    expect(why.querySelector('.dp-ml.tot b').textContent.replace(/,/g, '')).toBe(String(Math.round(total)))
  })
})

describe('variantTag', () => {
  it('drops the part every variant shares', () => {
    const rows = ['FR-3DEM-B1', 'FR-3DEM-G1', 'FR-3DEM-P1'].map(sku => ({ sku }))
    expect(variantTag(rows, 'FR-3DEM-B1')).toBe('B1')
    expect(variantTag([{ sku: 'FR-X-1' }], 'FR-X-1')).toBe('FR-X-1')
    expect(variantTag([{ sku: 'FR-A-B1-XL1' }, { sku: 'FR-A-B1-M1' }], 'FR-A-B1-XL1')).toBe('XL1')
  })
})
