// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  return { div, root }
}

describe('Order planner controls bar', () => {
  it('has no Source dropdown or cost column; Summary-click filter shows as a chip with Clear all; default has no chips', async () => {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./useDemandPlan.js')
    const { default: OrderPlannerTab } = await import('./OrderPlannerTab.jsx')
    let cleared = 0
    function Probe({ filter }) {
      const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
      if (!d.plan) return h('div', null, 'loading')
      return h(OrderPlannerTab, { d: { ...d, goTab: () => {}, plannerFilter: filter || {}, setPlannerFilter: () => { cleared++ } }, phone: false })
    }
    const a = await mount(h(Probe, {}))
    expect(a.div.querySelector('[data-testid="dp-active-filters"]')).toBeNull()
    expect(a.div.querySelector('select[aria-label="Source"]')).toBeNull()
    expect(a.div.textContent).not.toContain('at cost')
    for (const l of ['Rate method', 'Days of cover', 'Safety rule']) expect(a.div.querySelector(`[role=group][aria-label="${l}"]`), l).toBeTruthy()
    a.root.unmount()
    const b = await mount(h(Probe, { filter: { bucket: 'overstock' } }))
    const chips = b.div.querySelector('[data-testid="dp-active-filters"]')
    expect(chips.textContent).toContain('Health: Overstock / dormant'); expect(chips.textContent).toContain('Clear all')
    await act(async () => { [...chips.querySelectorAll('button')].find(x => x.textContent === 'Clear all').click() })
    expect(cleared).toBe(1)
    b.root.unmount()
  })
})
