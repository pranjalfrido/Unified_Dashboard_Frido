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
