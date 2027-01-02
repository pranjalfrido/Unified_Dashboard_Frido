// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { sortByGapLoss, coverText, backlogText, costLabel } from '../index.js'
import { sortProducts, groupCover } from './plannerModel.js'
import { STATUS_COL, PoBadge, EstTag, StatusPill } from './kit.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))

async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  return { div, root }
}

describe('pure helpers', () => {
  it('default sort is by gap loss desc', () => {
    const rows = [{ sku: 'a', gapLoss: 10, status: 'Overdue' }, { sku: 'b', gapLoss: 500, status: 'OK' }, { sku: 'c', gapLoss: 10, status: 'Critical' }]
    expect(sortByGapLoss(rows).map(r => r.sku)).toEqual(['b', 'c', 'a'])
    const prods = [{ key: 'x', name: 'X', gapLoss: 5, rows: [], status: 'OK' }, { key: 'y', name: 'Y', gapLoss: 90, rows: [], status: 'OK' }]
    expect(sortProducts(prods).map(p => p.key)).toEqual(['y', 'x'])
    expect(sortProducts(prods, 'name', 1).map(p => p.key)).toEqual(['x', 'y'])
  })
  it('cover never negative, backlog shown separately', () => {
    expect(coverText({ coverDays: -4, stock: 10 })).toBe('0 d')
    expect(backlogText({ backlogDays: 12.2 })).toBe('backlog 12 d')
    expect(backlogText({ backlogDays: 0 })).toBe('')
    const g = groupCover([{ available: -50, rate: 5, backlogDays: 10 }, { available: 20, rate: 2, backlogDays: 0 }])
    expect(g.cover).toBe(0); expect(g.backlog).toBe(10)
  })
  it('no cost / estimate labels', () => {
    expect(costLabel({ unitCost: null })).toBe('no cost')
    expect(costLabel({ unitCost: 10, costEstimate: true })).toBe('estimate')
    expect(costLabel({ unitCost: 10, costEstimate: false })).toBe('')
  })
  it('Overdue has its own chip colour', () => { expect(STATUS_COL.Overdue).toBeTruthy(); expect(STATUS_COL.Overdue).not.toEqual(STATUS_COL.Critical) })
})

describe('rendered', () => {
  it('badges and chips render', async () => {
    const a = await mount(h('div', null, h(PoBadge, { qty: 99990 }), h(EstTag), h(StatusPill, { status: 'Overdue' })))
    expect(a.div.textContent).toContain('PO quantity looks wrong')
    expect(a.div.textContent).toContain('99,990')
    expect(a.div.textContent).toContain('est.')
    expect(a.div.textContent).toContain('Overdue')
    a.root.unmount()
  })

  it('planner and summary show suspect PO, estimate, no cost, gap columns, sorted by gap loss', async () => {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./useDemandPlan.js')
    const { default: OrderPlannerTab } = await import('./OrderPlannerTab.jsx')
    const { default: SummaryTab } = await import('./SummaryTab.jsx')
    const { default: CriticalTab } = await import('./CriticalTab.jsx')
    let dd
    function Probe({ tab, filter }) {
      const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
      dd = d
      if (!d.plan) return h('div', null, 'loading')
      const Tab = { summary: SummaryTab, planner: OrderPlannerTab, critical: CriticalTab }[tab]
      return h(Tab, { d: { ...d, goTab: () => {}, plannerFilter: filter || {} }, phone: false })
    }
    const s = await mount(h(Probe, { tab: 'summary' }))
    expect(s.div.textContent).toContain('lost in stock-out gap')
    expect(s.div.textContent).not.toContain('Forecast · next 90 days')   // r16: tile removed
    expect(s.div.textContent).toContain('Lost to stock-outs 90 d')
    expect(s.div.textContent).toMatch(/Overdue since \d+ \w{3}/)
    expect(s.div.textContent).not.toMatch(/order by \d/i)
    expect(s.div.textContent).toMatch(/suspect PO quantity/)
    s.root.unmount()

    const p = await mount(h(Probe, { tab: 'planner', filter: { search: 'RF-PO-SUSPECT' } }))
    // r28: the suspect PO is a "PO check" note in the Notes column (full text on hover), not a chip in the product cell
    const poNote = p.div.querySelector('[data-note=po]')
    expect(poNote).toBeTruthy(); expect(poNote.textContent).toBe('PO check'); expect(poNote.title).toContain('PO quantity looks wrong')
    expect(p.div.textContent).toContain('Gap (d)')
    expect(p.div.textContent).toContain('₹ lost in gap')
    expect(p.div.querySelector('.dp-noclip')).toBeTruthy()
    p.root.unmount()


    const rows = dd.plan.rows
    expect(rows.some(r => r.poSuspect)).toBe(true)
    // default planner order: first product has the largest gap loss
    const q = await mount(h(Probe, { tab: 'planner' }))
    const names = [...q.div.querySelectorAll('.dp-vr .dp-link')].map(n => n.textContent).filter(t => t.length > 1)
    const maxP = [...dd.products].sort((x, y) => (y.gapLoss || 0) - (x.gapLoss || 0))[0]
    if (maxP.gapLoss > 0) expect(names[0]).toBe(maxP.name)
    q.root.unmount()
  })
})
