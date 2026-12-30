// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { variantLabel, groupVariantRows, medianDaysToClear, daysText, coverText, backlogText, costLabel, growthBoth } from '../index.js'
import { fixtureSummary } from '../fixtures.js'
import { variantLabel as variantText, GrowthPair, CostTag } from './variantUi.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../authFetch.js', () => ({ authFetch: vi.fn() }))

async function mount(el) {
  const div = document.createElement('div'); document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => { root.render(el) })
  await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  return { div, root }
}

describe('variant label and grouping', () => {
  it('shows colour · size · code, with ? when unknown', () => {
    expect(variantText({ colour: 'Black', size: 'M', sku: 'KNEE-BLK-M' })).toBe('Black · M · KNEE-BLK-M')
    expect(variantText({ colour: 'Black', size: null, sku: 'X-1' })).toBe('Black · size ? · X-1')
    expect(variantText({ colour: 'Black', size: 'M', sizeKnown: false, sku: 'X-2' })).toContain('size ?')
    expect(variantText({ size: 'L', sku: 'X-3' })).toContain('colour ?')
    expect(variantLabel({ colour: 'Red', size: 'S', sku: 'A' }).text).toBe('Red · S · A')
  })
  it('groups by colour, then size S < M < L < XL', () => {
    const rows = [
      { sku: '1', colour: 'Beige', size: 'L' }, { sku: '2', colour: 'Black', size: 'XL' }, { sku: '3', colour: 'Black', size: 'S' },
      { sku: '4', colour: 'Beige', size: 'S' }, { sku: '5', colour: 'Black', size: 'M' },
    ]
    const g = groupVariantRows(rows)
    expect(g.map(x => x.colour)).toEqual(['Beige', 'Black'])
    expect(g[0].rows.map(r => r.sku)).toEqual(['4', '1'])
    expect(g[1].rows.map(r => r.sku)).toEqual(['3', '5', '2'])
  })
})

describe('days to clear', () => {
  it('is a median (not a sum), weighted by revenue kept, and capped at 365+ days', () => {
    const evals = [{ daysToClear: 10, revenueKept: 100 }, { daysToClear: 400, revenueKept: 100 }, { daysToClear: 30, revenueKept: 100 }]
    expect(medianDaysToClear(evals)).toBe(30)
    expect(medianDaysToClear([{ daysToClear: 100, revenueKept: 1 }, { daysToClear: 900, revenueKept: 1000 }])).toBe(900)
    expect(medianDaysToClear([{ daysToClear: null }])).toBeNull()
    expect(daysText(900)).toBe('365+ days')
    expect(daysText(30)).toBe('30 days')
  })
})

describe('cover, cost labels', () => {
  it('cover is never negative, backlog shown separately', () => {
    expect(coverText({ coverDays: -5, stock: 3 })).toBe('0 d')
    expect(backlogText({ backlogDays: 9.6 })).toBe('backlog 10 d')
  })
  it('no cost and estimate labels, never a made-up zero', () => {
    expect(costLabel({ unitCost: null })).toBe('no cost')
    expect(costLabel({ unitCost: 50, costEstimate: true })).toBe('estimate')
    expect(costLabel({ unitCost: 50, costEstimate: false })).toBe('')
  })
})

describe('rendered', () => {
  it('growth pair shows both labelled values; old payload shows a dash for the missing one', async () => {
    const gb = growthBoth(fixtureSummary)
    const a = await mount(h(GrowthPair, { gb, field: 'last30' }))
    expect(a.div.textContent).toContain('Like-for-like')
    expect(a.div.textContent).toContain('Total')
    expect(a.div.querySelector('button[aria-label*="Like-for-like"]')).toBeTruthy()
    a.root.unmount()
    const b = await mount(h(GrowthPair, { gb: { likeForLike: { last30: 0.1 }, total: { last30: null } } }))
    expect(b.div.textContent).toContain('+10%'); expect(b.div.textContent).toContain('–')
    b.root.unmount()
  })
  it('cost tag renders est. / no cost', async () => {
    const a = await mount(h('div', null, h(CostTag, { row: { unitCost: 5, costEstimate: true } }), h(CostTag, { row: { unitCost: null } })))
    expect(a.div.textContent).toContain('est.'); expect(a.div.textContent).toContain('no cost')
    a.root.unmount()
  })

  it('Trends, Variant balance and Slow & dead tabs render the new labels on fixture data', async () => {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./useDemandPlan.js')
    const { default: TrendsTab } = await import('./TrendsTab.jsx')
    const { default: VariantBalanceTab } = await import('./VariantBalanceTab.jsx')
    const { default: SlowDeadTab } = await import('./SlowDeadTab.jsx')
    function Probe({ tab }) {
      const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
      if (!d.plan) return h('div', null, 'loading')
      const Tab = { trends: TrendsTab, vb: VariantBalanceTab, sd: SlowDeadTab }[tab]
      return h(Tab, { d: { ...d, goTab: () => {} }, phone: false })
    }
    const t = await mount(h(Probe, { tab: 'trends' }))
    expect(t.div.textContent).toContain('like-for-like')
    expect(t.div.textContent).toContain('Total')
    t.root.unmount()
    const v = await mount(h(Probe, { tab: 'vb' }))
    expect(v.div.textContent).toContain('(median)')
    expect(v.div.textContent).toMatch(/KNEE-BLK-M|\w+ · .+ · [A-Z0-9-]+/)
    expect(v.div.textContent).not.toMatch(/-\d+d\b/)
    v.root.unmount()
    const s = await mount(h(Probe, { tab: 'sd' }))
    expect(s.div.textContent).toContain('est.')
    s.root.unmount()
  })
})
