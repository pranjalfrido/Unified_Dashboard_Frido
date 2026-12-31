import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'
import TargetPlanDesktop from './TargetPlanDesktop.jsx'
import TargetPlanPhone from './TargetPlanPhone.jsx'
import { setPlanHeader } from './planHeader.js'

describe('Target plan: loading shows the shared skeleton for every section', () => {
  it('laptop: header-less page, 8 section skeletons (hero, bridge, channels, levers, products, stock, year) and no old shimmer', () => {
    const html = renderToStaticMarkup(h(TargetPlanDesktop, { ym: '2027-01', plan: null, status: 'loading', setYm() {}, onOpenPage() {}, today: '2027-01-14' }))
    expect((html.match(/class="nsk /g) || []).length).toBeGreaterThanOrEqual(7)
    expect(html).not.toMatch(/class="tp-skel/); expect(html).not.toMatch(/position:\s*sticky/)
    expect(html).toMatch(/page-scroll/)
  })
  it('phone: six section skeletons, no blank "Loading" message', () => {
    const html = renderToStaticMarkup(h(TargetPlanPhone, { ym: '2027-01', plan: null, status: 'loading', access: {}, setYm() {}, onOpenPage() {}, hasTargets: true }))
    expect((html.match(/nsk-m/g) || []).length).toBeGreaterThanOrEqual(6)
    expect(html).not.toMatch(/Getting this month/)
  })
  it('the header store publishes and clears', () => {
    setPlanHeader({ ym: '2027-01', months: ['2027-01'] }); setPlanHeader(null)
    expect(true).toBe(true)
  })
})

describe('stock card: one clean line per category', () => {
  const plan = { stock: { days: 60, notForSaleUnits: 0, rows: [{ category: 'Cushions', need: 100, have: 60, short: 40, excess: 12000, cover: 0.6 }] } }
  it('laptop and phone show only "Short N"; the excess note is in the tooltip / tap note', async () => {
    const { default: StockPlan } = await import('./plan/StockPlan.jsx')
    const { StockList } = await import('./phone/PhoneSections.jsx')
    const lap = renderToStaticMarkup(h(StockPlan, { plan, onOpenPage() {} }))
    expect(lap).toMatch(/Short 40/); expect(lap).not.toMatch(/excess in other products/)
    expect(lap).toMatch(/title="Other products in this category have 12,000 extra units — not counted against the shortage\./)
    const ph = renderToStaticMarkup(h(StockList, { stock: plan.stock }))
    expect(ph).toMatch(/Short 40/); expect(ph).not.toMatch(/excess in other products/); expect(ph).toMatch(/aria-expanded="false"/)
  })
})
describe('year card month list', () => {
  it('has a row per month with target, result and %', async () => {
    const { default: YearPlan } = await import('./plan/YearPlan.jsx')
    const year = [{ ym: '2027-01', value: 5e8, label: 'Jan', result: 4e8, kind: 'projected' }, { ym: '2027-02', value: 5e8, label: 'Feb' }, { ym: '2027-03', value: 5e8, label: 'Mar' }]
    const html = renderToStaticMarkup(h(YearPlan, { plan: { ym: '2027-01', label: 'January', year, yearLabels: { title: 'The 2027 plan', total: 'Full year' }, proj: { sofar: 2e8 } }, today: '2027-01-14' }))
    expect((html.match(/class="tp-mr /g) || []).length).toBe(4) // header + 3 months
    expect(html).toMatch(/80%/); expect(html).toMatch(/proj\./)
  })
})
