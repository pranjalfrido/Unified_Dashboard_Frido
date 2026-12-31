// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { REQUIRED_INFO, infoFor, STATUS_INFO } from './infoText.js'
import { STATUS_ORDER } from '../rules.js'
import { windowRange } from './kit.jsx'
import { effQty, flatItems } from './plannerModel.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))

describe('info texts', () => {
  it('every KPI and every status has a plain-word text', () => {
    for (const [g, k] of REQUIRED_INFO) expect(infoFor(g, k).length, `${g}.${k}`).toBeGreaterThan(20)
    for (const s of STATUS_ORDER) expect(STATUS_INFO[s], s).toBeTruthy()
    expect(STATUS_INFO.Overdue).toMatch(/Overdue/)
  })
})

describe('windowRange', () => {
  it('renders only the visible rows plus overscan', () => {
    const r = windowRange({ scrollTop: 0, viewport: 400, rowH: 40, count: 5000, overscan: 5 })
    expect(r.first).toBe(0); expect(r.last).toBe(15); expect(r.total).toBe(200000)
    const m = windowRange({ scrollTop: 40000, viewport: 400, rowH: 40, count: 5000, overscan: 5 })
    expect(m.first).toBe(995); expect(m.last - m.first).toBeLessThan(30)
    expect(windowRange({ scrollTop: 1e9, viewport: 400, rowH: 40, count: 10 }).last).toBe(10)
    expect(windowRange({ count: 0 })).toMatchObject({ first: 0, last: 0, total: 0 })
  })
})

describe('planner helpers', () => {
  it('buyer qty edit wins; flat list expands product > variant > warehouse', () => {
    expect(effQty({ sku: 'A', orderQty: 10 }, { A: { qty: 25 } })).toBe(25)
    expect(effQty({ sku: 'A', orderQty: 10 }, {})).toBe(10)
    const p = { key: 'k', rows: [{ sku: 'A' }, { sku: 'B' }] }
    const idx = new Map([['A', { stockByWh: { PNQ: 3, GGN: 1 } }]])
    expect(flatItems([p], new Set(), idx).length).toBe(1)
    expect(flatItems([p], new Set(['k']), idx).length).toBe(3)
    expect(flatItems([p], new Set(['k', 'A']), idx).map(i => i.t)).toEqual(['p', 'v', 'w', 'w', 'v'])
  })
})

async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
  return { div, root }
}

describe('page with fixture data', () => {
  it('summary renders; planner edits recompute; no cost column for anyone', async () => {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./useDemandPlan.js')
    const { fixtureSummary } = await import('../fixtures.js')
    const { default: OrderPlannerTab } = await import('./OrderPlannerTab.jsx')
    const { default: SummaryTab } = await import('./SummaryTab.jsx')
    let dd
    function Probe({ cost, tab }) {
      const d = useDemandPlan({ isAdmin: cost, allowedTabs: cost ? null : ['inventory:demand'] })
      dd = d
      if (!d.plan) return h('div', null, 'loading')
      const Tab = tab === 'summary' ? SummaryTab : OrderPlannerTab
      return h(Tab, { d: { ...d, goTab: () => {} }, phone: false })
    }
    const a = await mount(h(Probe, { cost: true, tab: 'summary' }))
    expect(dd.plan).toBeTruthy()
    expect(a.div.textContent).toContain('Critical now')
    expect(a.div.textContent).toContain('Health matrix')
    expect(dd.summary.skus.length).toBe(fixtureSummary.skus.length)
    const sku = dd.plan.rows[0].sku
    const before = dd.plan.rows[0].targetDoi
    await act(async () => { dd.setSkuOverride(sku, { targetDoi: before + 30 }) })
    expect(dd.plan.rows[0].targetDoi).toBe(before + 30)
    expect(dd.plan.rows[1]).toBeDefined()
    expect(dd.editedCount).toBe(1)
    await act(async () => { dd.clearOverrides() })
    expect(dd.plan.rows[0].targetDoi).toBe(before)
    a.root.unmount()
    const b = await mount(h(Probe, { cost: true, tab: 'planner' }))
    expect(b.div.textContent).not.toContain('₹ at cost')
    b.root.unmount()
    const c = await mount(h(Probe, { cost: false, tab: 'planner' }))
    expect(c.div.textContent).not.toContain('₹ at cost')
    c.root.unmount()
  })
})
