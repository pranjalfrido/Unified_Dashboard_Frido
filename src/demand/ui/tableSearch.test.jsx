// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { VariantBody, useVariantInputs, skusOf, evaluateProduct } from './variantUi.jsx'
import TrendsTab from './TrendsTab.jsx'
import SlowDeadTab from './SlowDeadTab.jsx'
import { fixtureSummary as S } from '../fixtures.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null })
const mount = el => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); act(() => root.render(el)) }
const type = (input, v) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) })
const wait = () => act(async () => { await new Promise(r => setTimeout(r, 60)) })
const count = () => host.querySelector('.dp-tcount')?.textContent

function Harness({ prodKey }) {
  const vi = useVariantInputs()
  const skus = skusOf(S, prodKey)
  const ev = evaluateProduct(skus, vi.get(prodKey))
  return createElement(VariantBody, { d: { access: { margin: false }, plan: {} }, ev, skus, inp: vi.get(prodKey), vi, compact: false })
}
const multi = () => { const by = {}; for (const s of S.skus) (by[s.product] ||= []).push(s); return Object.entries(by).sort((a, b) => b[1].length - a[1].length)[0] }

describe('variant table search (side panel / deep-dive price table)', () => {
  it('narrows rows, shows N of M, matches SKU, and restores when cleared', () => {
    const [key, skus] = multi()
    mount(createElement(Harness, { prodKey: key }))
    const rows = () => host.querySelectorAll('.dp-vt tbody tr').length
    const all = rows()
    expect(all).toBeGreaterThan(1); expect(count()).toBeUndefined()
    const input = host.querySelector('.dp-tsearch input')
    type(input, skus[0].sku)
    expect(rows()).toBeGreaterThanOrEqual(1); expect(rows()).toBeLessThan(all)
    expect(count()).toBe(`${rows()} of ${all}`)
    type(input, 'zzzz-no-such'); expect(rows()).toBe(0); expect(count()).toBe(`0 of ${all}`)
    type(input, ''); expect(rows()).toBe(all); expect(count()).toBeUndefined()
  })
})

describe('Trends table search', () => {
  it('filters at the level shown, counts N of M, matches category, empty restores', async () => {
    mount(createElement(TrendsTab, { d: { summary: S, access: {} }, phone: false })); await wait()
    const rows = () => host.querySelectorAll('.dp-tt tbody tr').length
    const all = rows(); expect(all).toBeGreaterThan(1)
    const input = host.querySelector('.dp-tsearch input')
    const first = host.querySelector('.dp-tt tbody tr td b')?.textContent
    type(input, first); expect(rows()).toBeGreaterThanOrEqual(1); expect(rows()).toBeLessThanOrEqual(all)
    expect(count()).toBe(`${rows()} of ${all}`)
    type(input, 'zzzz-no-such'); expect(host.querySelector('.dp-tt')).toBeNull()
    type(input, ''); expect(rows()).toBe(all)
  })
})

describe('Slow & dead product rows and variants have independent searches', () => {
  it('product search narrows products; variant search narrows only the expanded area', async () => {
    mount(createElement(SlowDeadTab, { d: { summary: S, access: {} }, phone: false })); await wait()
    const prods = () => host.querySelectorAll('.dp-sd > div').length
    const all = prods()
    if (all === 0) return
    const pin = host.querySelector('.dp-card .dp-tsearch input')
    type(pin, 'zzzz-no-such'); expect(prods()).toBe(0); type(pin, ''); expect(prods()).toBe(all)
    act(() => host.querySelector('.dp-sd .p').click())
    const vin = host.querySelector('.dp-sdx .dp-tsearch input'); expect(vin).toBeTruthy()
    type(vin, 'zzzz-no-such'); expect(host.querySelectorAll('.dp-sdv .r:not(.h)').length).toBe(0)
    expect(host.querySelector('.dp-card .dp-tsearch input').value).toBe('')
  })
})
