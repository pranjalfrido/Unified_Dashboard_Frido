// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import ProductPanel from './ProductPanel.jsx'
import { defaultControls, planAll } from '../plan.js'
import { rollupProducts, productStatusLine, productOrderLines } from '../product.js'
import { fixtureSummary as S, fixtureToday as TODAY } from '../fixtures.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null; document.body.innerHTML = '' })
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 60)) })
const type = (input, v) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) })

const controls = defaultControls()
const plan = planAll(S, controls, TODAY)
const products = rollupProducts(plan, S)
const pick = [...products].sort((a, b) => b.rows.length - a.rows.length)[0]

function mount(p = pick, over = {}) {
  const d = { summary: S, plan, products, controls, today: TODAY, tab: 'planner', openKey: p.key, closeProduct: vi.fn(), loadHistory: () => Promise.resolve({ weeks: [] }), setProductOverride: vi.fn(), setQtyEdit: vi.fn(), access: {}, ...over }
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => root.render(createElement(ProductPanel, { d, phone: true })))
  return d
}

describe('phone product page', () => {
  it('renders header, status sentence, 4 tiles, rate cards and Why-order lines', async () => {
    mount(); await wait()
    const page = document.querySelector('.dp-pp')
    expect(page).toBeTruthy()
    expect(page.querySelector('.dp-pp-back').textContent).toContain('Order planner')
    expect(page.querySelector('h2').textContent).toBe(pick.name)
    expect(page.querySelector('[data-testid="pp-status"]').textContent.length).toBeGreaterThan(20)
    expect([...page.querySelectorAll('.dp-pp-t .k')].map(x => x.textContent)).toEqual(['Stock', 'Inbound', 'Cover', 'Order'])
    expect(page.querySelectorAll('.dp-pp-r').length).toBe(5)   // Now, Normal, Best, Forecast, Custom
    expect(page.querySelector('[data-testid="pp-best-line"]').textContent).toMatch(/^Best 30-day: /)
    expect(page.querySelector('[data-testid="pp-best-all"]').textContent).toMatch(/7d .* · 15d .* · 30d/)
    expect(page.textContent).not.toMatch(/Peak/)
    const why = page.textContent
    expect(why).toContain('Why order')
    // r28: calm per-SKU card: one row per SKU, orders add up to the headline, working opens on tap
    const headline = Number(page.querySelector('.dp-pp-t:last-child .v').textContent.replace(/,/g, ''))
    const orders = [...page.querySelectorAll('[data-testid="sn-order"]')].map(b => Number(b.textContent.replace(/,/g, '')))
    expect(orders.length).toBeGreaterThan(0)
    expect(orders.reduce((a, b) => a + b, 0)).toBe(headline)
    expect(orders).toEqual([...orders].sort((a, b) => b - a))
    expect(page.querySelector('[data-testid="sn-sum"]')).toBeTruthy(); expect(page.querySelector('[data-testid="sn-note"]').textContent.length).toBeGreaterThan(5)
    expect(page.querySelectorAll('[data-testid="sn-work"]').length).toBe(0)
    act(() => page.querySelector('[data-testid="sn-row"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(page.querySelectorAll('[data-testid="sn-work"]').length).toBe(1)
    expect(page.querySelector('[data-testid="sn-seg"]').textContent).toMatch(/Forecast · .*Normal · .*Best/)
    expect(page.querySelector('[data-testid="sn-work"]').textContent).toContain('Order now')
    expect(page.querySelector('.dp-pp-foot').textContent).toContain('Add to PO draft')
    expect(page.textContent).not.toMatch(/COGS|CM1|CM2|unit cost/i)
  })
  it('tapping a rate card sets the product override', async () => {
    const d = mount(); await wait()
    act(() => { document.querySelectorAll('.dp-pp-r')[2].click() })
    expect(d.setProductOverride).toHaveBeenCalledWith(pick.key, { method: 'best' })
  })
  it('Best window switch, Exclude sale days and product custom rate call the shared choice', async () => {
    const setRateChoice = vi.fn()
    mount(pick, { rateChoice: { method: 'forecast', window: 30, excludeSale: false, custom: { product: {}, sku: {} } }, setRateChoice, resetRateChoice: vi.fn() }); await wait()
    const sw = document.querySelector('[data-testid="best-window-switch"]')
    const b7 = [...sw.querySelectorAll('button')].find(b => b.textContent === '7d')
    act(() => b7.click())
    expect(setRateChoice).toHaveBeenCalledTimes(1)
    expect(setRateChoice.mock.calls[0][0]({ method: 'forecast', window: 30, excludeSale: false, custom: {} })).toMatchObject({ window: 7 })
    act(() => sw.querySelector('input[type="checkbox"]').click())
    expect(setRateChoice.mock.calls[1][0]({ window: 30, excludeSale: false })).toMatchObject({ excludeSale: true })
    type(document.querySelector('[data-testid="custom-rate"] input'), '12.5')
    const upd = setRateChoice.mock.calls[2][0]({ custom: { product: {}, sku: {} } })
    expect(upd.custom.product[pick.key]).toBe(12.5)
  })
  it('shows Planning-at line with a reset link when the choice is not the default', async () => {
    const reset = vi.fn()
    mount(pick, { rateChoice: { method: 'best', window: 30, excludeSale: false, custom: { product: {}, sku: {} } }, setRateChoice: vi.fn(), resetRateChoice: reset }); await wait()
    expect(document.querySelector('[data-testid="planning-line"]').textContent).toBe('Planning at: Best 30-day (your choice)Reset to Forecast')
    act(() => document.querySelector('[data-testid="planning-line"] button').click())
    expect(reset).toHaveBeenCalled()
  })
  it('SKU list shows first 3, Show more reveals all, search narrows', async () => {
    const big = products.find(p => p.rows.length > 3)
    if (!big) return
    mount(big); await wait()
    const n = () => document.querySelectorAll('[data-testid="pp-sku"]').length
    expect(n()).toBe(3)
    const more = [...document.querySelectorAll('.dp-pp-more')][0]
    expect(more.textContent).toBe(`Show ${big.rows.length - 3} more SKUs`)
    act(() => more.click()); expect(n()).toBe(big.rows.length)
    type(document.querySelector('.dp-tsearch input'), big.rows[0].sku)
    expect(n()).toBeGreaterThanOrEqual(1); expect(n()).toBeLessThan(big.rows.length)
  })
  it('export tabs show Export instead of PO draft', async () => {
    mount(pick, { tab: 'slowdead' }); await wait()
    const foot = document.querySelector('.dp-pp-foot').textContent
    expect(foot).toContain('Export'); expect(foot).not.toContain('Add to PO draft')
  })
})

describe('productStatusLine / productOrderLines', () => {
  it('builds a plain sentence with run-out and arrival', () => {
    const p = products.find(x => x.status === 'Critical') || pick
    const s = productStatusLine(p, TODAY)
    expect(['bad', 'warn', 'ok']).toContain(s.tone)
    expect(s.parts.join(' ')).toMatch(/Out of stock|Runs out|on the way/)
  })
  it('order lines add up to the order qty', () => {
    for (const p of products) {
      const l = productOrderLines(p.rows)
      expect(l.need + l.safety + l.backlog - l.avail + l.round).toBeCloseTo(l.qty, 6)
    }
  })
})
