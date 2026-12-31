// @vitest-environment jsdom
// Phone shell of Demand planning: tab strip pills, source chip, header-menu data reported up, export registry.
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))
const stub = name => ({ default: () => h('div', { 'data-tab': name }, name) })
vi.mock('./SummaryTab.jsx', () => stub('summary'))
vi.mock('./OrderPlannerTab.jsx', () => stub('planner'))
vi.mock('./CriticalTab.jsx', () => stub('critical'))
vi.mock('./SupplyDemandTab.jsx', () => stub('supply'))
vi.mock('./TrendsTab.jsx', () => stub('trends'))
vi.mock('./VariantBalanceTab.jsx', () => stub('variants'))
vi.mock('./SlowDeadTab.jsx', () => stub('slowdead'))
vi.mock('./MarketingPlanTab.jsx', () => stub('marketing'))
vi.mock('./ProductPanel.jsx', () => stub('panel'))
vi.mock('../../inventory/desktop/frame/InventoryFrameV2.jsx', () => ({ TabControls: () => null }))
const state = { source: 'All', setSource: vi.fn(), runExport: vi.fn(() => false), hasExport: vi.fn(() => false), exportVer: 0 }
vi.mock('./useDemandPlan.js', () => ({
  useDemandPlan: () => ({
    summary: { asOf: '2026-12-30', generatedAt: new Date().toISOString() }, plan: { rows: [], bySku: {} }, products: [], loading: false, error: null,
    access: { cost: false, margin: false, marketingOnly: false, marketingView: true, marketingEdit: true }, today: '2026-12-31', qtyEdits: {},
    ...state,
  }),
}))
const { default: DemandPlanPage } = await import('./DemandPlanPage.jsx')

async function mount(props) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(h(DemandPlanPage, props)) })
  return { div, root }
}

describe('Demand planning phone shell', () => {
  it('strip has only the 8 tab pills when source is All, and reports menu data up', async () => {
    const ctrl = vi.fn()
    const t = await mount({ phone: true, onDemandCtrl: ctrl })
    expect(t.div.querySelectorAll('.dp-tabstrip .dp-tab').length).toBe(8)
    expect(t.div.querySelector('.dp-srcchip')).toBeNull()
    expect(t.div.querySelector('.dp-head')).toBeNull()
    const last = ctrl.mock.calls.filter(c => c[0]).pop()[0]
    expect(last.asOfText).toMatch(/^Data as of /); expect(last.sources).toEqual(['All', 'Import', 'Domestic', 'In-house'])
    expect(typeof last.onHowItWorks).toBe('function')
    t.root.unmount()
    expect(ctrl).toHaveBeenLastCalledWith(null)
  })
  it('active source shows an "Import ✕" chip that resets to All', async () => {
    state.source = 'Import'
    const t = await mount({ phone: true, onDemandCtrl: () => {} })
    const chip = t.div.querySelector('.dp-srcchip')
    expect(chip.textContent).toContain('Import')
    await act(async () => { chip.click() })
    expect(state.setSource).toHaveBeenCalledWith('All')
    t.root.unmount(); state.source = 'All'
  })
  it('laptop view is unchanged: no source chip, header row present', async () => {
    const t = await mount({ phone: false })
    expect(t.div.querySelector('.dp-srcchip')).toBeNull()
    expect(t.div.querySelector('.dp-srcseg')).not.toBeNull(); expect(t.div.querySelector('.dp-head')).not.toBeNull()
    t.root.unmount()
  })
})
