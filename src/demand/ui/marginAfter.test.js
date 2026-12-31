import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MarginAfter, marginBadgeText } from './variantUi.jsx'
import { variantProductList } from '../variantProducts.js'
import { fixtureSummary as S } from '../fixtures.js'

const html = (r, withPct) => renderToStaticMarkup(createElement(MarginAfter, { r, withPct }))
describe('Margin after: P&L vs non-P&L rendering', () => {
  const r = { cm1PctAfter: 0.31, belowFloor: false, marginAfter: 'OK', cm2After: 123 }
  it('P&L users see the badge and the CM1 %', () => {
    const h = html(r, true)
    expect(h).toContain('OK'); expect(h).toContain('CM1 31%')
  })
  it('everyone else sees only the badge: no CM1 %, no CM2, no rupee figure', () => {
    const h = html(r, false)
    expect(h).toContain('OK'); expect(h).not.toMatch(/CM1|CM2|31|123|₹/)
    expect(marginBadgeText(r, false).pct).toBeNull()
  })
  it('low and below-floor badges; unknown shows a dash', () => {
    expect(html({ marginAfter: 'Low', cm1PctAfter: 0.27 }, false)).toContain('Low')
    expect(html({ cm1PctAfter: 0.1 }, false)).toContain('Below floor')
    expect(html({ cm1PctAfter: null }, false)).toContain('–')
  })
})
describe('Variant balance product list has no cost', () => {
  it('slow-variant cost fields are always empty, for P&L users too', () => {
    for (const x of variantProductList(S, {}, { margin: true, cost: true })) { expect(x.slowCost).toBeNull(); expect(x.slowCostMissing).toBe(0) }
  })
})
