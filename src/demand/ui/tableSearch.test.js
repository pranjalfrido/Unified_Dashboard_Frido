// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { searchFilter, productFields, skuFields } from './plannerModel.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 60)) })
  return { div, root }
}
async function type(input, v) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const boxes = div => [...div.querySelectorAll('.dp-tsearch input')]
const countOf = div => [...div.querySelectorAll('.dp-tcount')].map(x => x.textContent)

describe('table search helpers', () => {
  const plan = { bySku: { 'A-1': { subCategory: 'Floor Chair', category: 'Ergo' } } }
  const prods = [{ name: 'Floor Chair', category: 'Ergo', rows: [{ sku: 'A-1', subCategory: 'Floor Chair', category: 'Ergo' }, { sku: 'A-2', subCategory: 'Floor Chair', category: 'Ergo' }] }, { name: 'Pillow', category: 'Sleep', rows: [{ sku: 'P-9', subCategory: 'Pillow', category: 'Sleep' }] }]
  it('matches SKU (also a variant SKU on a product row), product and category; empty restores', () => {
    expect(searchFilter(prods, 'a-2', productFields).map(p => p.name)).toEqual(['Floor Chair'])
    expect(searchFilter(prods, 'pillow', productFields)).toHaveLength(1)
    expect(searchFilter(prods, 'sleep', productFields)).toHaveLength(1)
    expect(searchFilter(prods, 'ergo chair', productFields)).toHaveLength(1)
    expect(searchFilter(prods, 'nothing', productFields)).toHaveLength(0)
    expect(searchFilter(prods, '  ', productFields)).toHaveLength(2)
    expect(searchFilter([{ sku: 'A-1' }, { sku: 'Z-1' }], 'ergo', r => skuFields(r, plan)).map(r => r.sku)).toEqual(['A-1'])
  })
})

describe('tab tables each have their own search', () => {
  async function run(tabFile, phone) {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./useDemandPlan.js')
    const Tab = (await ({ OrderPlannerTab: () => import('./OrderPlannerTab.jsx'), SummaryTab: () => import('./SummaryTab.jsx'), CriticalTab: () => import('./CriticalTab.jsx'), SupplyDemandTab: () => import('./SupplyDemandTab.jsx') }[tabFile])()).default
    function Probe() {
      const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
      if (!d.plan) return h('div', null, 'loading')
      return h(Tab, { d: { ...d, goTab: () => {}, plannerFilter: {}, setPlannerFilter: () => {} }, phone })
    }
    return mount(h(Probe))
  }
  it('Order planner: search is in the table header (not the filter bar), narrows rows, shows N of M, is not a chip, empty restores', async () => {
    const m = await run('OrderPlannerTab', false)
    expect(m.div.querySelector('.dp-cbar .dp-tsearch, .dp-cbar input[type=search]')).toBeNull()
    const [box] = boxes(m.div); expect(box).toBeTruthy()
    const rowsBefore = m.div.textContent
    await type(box, 'zzzz-no-such')
    expect(countOf(m.div)[0]).toMatch(/^0 of \d+$/)
    expect(m.div.querySelector('[data-testid="dp-active-filters"]')).toBeNull()
    await type(box, '')
    expect(countOf(m.div)).toEqual([])
    expect(m.div.textContent).toBe(rowsBefore)
    m.root.unmount()
  })
  it.each([['SummaryTab', 1], ['CriticalTab', 4], ['SupplyDemandTab', 2]])('%s has %i independent search boxes', async (tab, n) => {
    const m = await run(tab, false)
    expect(boxes(m.div).length).toBe(n)
    await type(boxes(m.div)[0], 'zzzz-no-such')
    expect(countOf(m.div)).toHaveLength(1)   // others untouched
    expect(countOf(m.div)[0]).toMatch(/^0 of \d+$/)
    await type(boxes(m.div)[0], '')
    expect(countOf(m.div)).toEqual([])
    m.root.unmount()
  })
  it('phone: search field at the top of each list', async () => {
    const m = await run('SupplyDemandTab', true)
    expect(m.div.querySelectorAll('.dp-tsearch-row .dp-tsearch').length).toBe(2)
    m.root.unmount()
  })
})
