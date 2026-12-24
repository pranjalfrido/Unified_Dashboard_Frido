import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildProductCostActions } from './pcActionRules.js'
import PcActions from './pcActions.jsx'

const facts = (o = {}) => ({ source: 'overall', endM: 'Nov 2026', rangeL: 'Jun – Nov 2026', endPartial: false, weak: [], up: null, vend: { saving: 0, list: [] }, noBom: null, gap: null, cards: [], ...o })
const weakRows = [{ k: 'FR-A', pct: 62, rev60: 4000000 }, { k: 'FR-B', pct: 55, rev60: 2000000 }, { k: 'FR-C', pct: 51, rev60: 900000 }]

describe('product cost actions', () => {
  it('over 50%: names SKUs, owner Category, monthly impact, export', () => {
    const [a] = buildProductCostActions(facts({ weak: weakRows }))
    expect(a.id).toBe('pc-overall-over50'); expect(a.severity).toBe('bad'); expect(a.owner).toBe('Category')
    expect(a.action).toMatch(/FR-A, FR-B and FR-C/); expect(a.impactInr).toBeCloseTo((4000000 * 0.12 + 2000000 * 0.05 + 900000 * 0.01) / 2, 0)
    expect(a.button.kind).toBe('export'); expect(a.perm).toBe('pnl:product-cost:overall')
  })
  it('names show product (sub-category) + code, bare code when no name', () => {
    const [a] = buildProductCostActions(facts({ weak: [{ k: 'FR-A', name: 'Heel Protector', pct: 62, rev60: 4000000 }, { k: 'FR-B', pct: 55, rev60: 2000000 }] }))
    expect(a.why).toMatch(/Heel Protector · FR-A at 62%/); expect(a.action).toMatch(/Heel Protector · FR-A and FR-B/)
    const f = buildProductCostActions(facts({ up: { k: 'FR-U', name: 'Insoles', dPct: 12, cause: 'Rate', d: 30, qty60: 4000 } }))
    expect(f[0].problem).toMatch(/Insoles · FR-U/)
  })
  it('every ₹ card is loss per month', () => {
    const l = buildProductCostActions(facts({ weak: weakRows, up: { k: 'U', dPct: 12, cause: 'Rate', d: 30, qty60: 4000 }, vend: { saving: 250000, list: [{ k: 'S1', vendors: 3, saving: 250000 }] }, fx: { roe: 85.2, prevRoe: 84.1, usd: 200000, impact: 220000 } }))
    expect(l.filter(a => a.impactInr != null).length).toBe(4)
    for (const a of l.filter(a => a.impactInr != null)) { expect(a.impactKind).toBe('loss'); expect(a.impactPer).toBe('month') }
  })
  it('does not fire when nothing is over, and drops a tiny impact', () => {
    expect(buildProductCostActions(facts())).toEqual([])
    expect(buildProductCostActions(facts({ weak: [{ k: 'X', pct: 51, rev60: 5000 }] }))).toEqual([])
  })
  it('cost up fires above the threshold only', () => {
    const up = { k: 'FR-U', dPct: 12, cause: 'Rate', d: 30, qty60: 4000 }
    const a = buildProductCostActions(facts({ up }))
    expect(a[0].owner).toBe('Supply'); expect(a[0].impactInr).toBe(60000); expect(a[0].button.kind).toBe('link')
    expect(buildProductCostActions(facts({ up: { ...up, dPct: 2 } }))).toEqual([])
  })
  it('vendor savings is a good card', () => {
    const a = buildProductCostActions(facts({ vend: { saving: 250000, list: [{ k: 'S1', vendors: 3, saving: 150000 }, { k: 'S2', vendors: 2, saving: 100000 }] } }))
    expect(a[0].severity).toBe('good'); expect(a[0].action).toMatch(/S1 and S2/)
  })
  it('FX below materiality is ignored, above it fires for Finance', () => {
    expect(buildProductCostActions(facts({ source: 'import', fx: { roe: 85, prevRoe: 84, usd: 1000, impact: 5000 } }))).toEqual([])
    const a = buildProductCostActions(facts({ source: 'import', fx: { roe: 85.2, prevRoe: 84.1, usd: 200000, impact: 220000 } }))
    expect(a[0].owner).toBe('Finance')
  })
  it('data problems are ONE grey Data check, never a business action', () => {
    const a = buildProductCostActions(facts({ source: 'import', pend: { count: 5, goods: 2500000 }, flag: { count: 2, pct: 20 }, cards: [{ key: 'unallocated', count: 4, value: 300000 }, { key: 'zeroDuty', count: 3, value: 1 }], noBom: { sub: 'Mat', revenue60: 900000 }, gap: { k: 'GP1', varPct: -18 } }))
    expect(a).toHaveLength(1); expect(a[0].severity).toBe('data'); expect(a[0].owner).toBe('Data'); expect(a[0].impactInr).toBe(null)
    expect(a[0].why).toMatch(/5 import shipments/); expect(a[0].why).toMatch(/GP1/)
  })
  it('renders on desktop and phone, falls back when nothing fires', () => {
    const f = facts({ weak: weakRows })
    expect(renderToStaticMarkup(createElement(PcActions, { facts: f }))).toContain('data-testid="action-card"')
    expect(renderToStaticMarkup(createElement(PcActions, { facts: f, phone: true }))).toContain('ac ph')
    expect(renderToStaticMarkup(createElement(PcActions, { facts: facts(), fallback: () => createElement('i', null, 'old card') }))).toContain('old card')
  })
})
