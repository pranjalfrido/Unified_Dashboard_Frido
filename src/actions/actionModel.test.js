import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { makeAction, makeCan, dataCheck, rankActions, visibleActions, topActions, inrShort, nameList, exportButton, linkButton } from './actionModel.js'
import ActionList, { ActionCard } from './ActionCard.jsx'
import { canRun } from './actionRun.js'

const ADMIN = makeCan({ isAdmin: true })
const A = (o = {}) => makeAction({ id: 'x', problem: 'P', action: 'Do it', owner: 'Supply', severity: 'warn', ...o })

describe('makeAction', () => {
  it('needs an id, a problem and (for business actions) an action sentence', () => {
    expect(makeAction({ id: 'a', problem: 'p' })).toBeNull()
    expect(makeAction({ id: 'a', action: 'x' })).toBeNull()
    expect(A()).toMatchObject({ id: 'x', severity: 'warn', owner: 'Supply', impactInr: null })
  })
  it('a data check is grey, owned by Data, has no ₹ and needs no action', () => {
    const d = dataCheck({ id: 'd', problem: 'COGS is 722% of revenue', impactInr: 5e6, owner: 'Finance' })
    expect(d).toMatchObject({ severity: 'data', owner: 'Data', impactInr: null })
  })
})

describe('ranking and access', () => {
  const list = [A({ id: 'w1', severity: 'warn', impactInr: 9e6 }), A({ id: 'b1', severity: 'bad', impactInr: 1e5 }), A({ id: 'b2', severity: 'bad', impactInr: 2e6 }),
    A({ id: 'g1', severity: 'good', impactInr: 5e7 }), dataCheck({ id: 'd1', problem: 'p' })]
  it('severity first, then ₹ impact; data checks last', () => {
    expect(rankActions(list).map(a => a.id)).toEqual(['b2', 'b1', 'w1', 'g1', 'd1'])
  })
  it('Top actions: top n, never a data check, only what the user may see', () => {
    const l = [A({ id: 'a', severity: 'bad', impactInr: 3, perm: 'sales:amazon' }), A({ id: 'b', severity: 'bad', impactInr: 2, perm: 'ads' }), dataCheck({ id: 'd', problem: 'p' }), A({ id: 'c', severity: 'warn' })]
    // 'c' and the data check carry no key: admins only
    expect(topActions(l, 5, makeCan({ tabs: ['ads'] })).map(a => a.id)).toEqual(['b'])
    expect(topActions(l, 1, makeCan({ isAdmin: true })).map(a => a.id)).toEqual(['a'])
    expect(visibleActions(l, makeCan({ tabs: ['sales:amazon'] })).map(a => a.id)).toEqual(['a'])
    expect(visibleActions(l, makeCan({ isAdmin: true })).map(a => a.id)).toEqual(['a', 'b', 'd', 'c'])
  })
})

describe('formatting', () => {
  it('₹ in Cr / L / K', () => {
    expect(inrShort(2.5e7)).toBe('₹2.50 Cr'); expect(inrShort(450000)).toBe('₹4.5 L'); expect(inrShort(12000)).toBe('₹12.0 K'); expect(inrShort(900)).toBe('₹900')
  })
  it('name lists', () => {
    expect(nameList(['A', 'B'])).toBe('A and B'); expect(nameList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more')
  })
})

describe('ActionCard', () => {
  const a = A({ id: 'r1', severity: 'bad', problem: '6 of your top 50 sellers are out of stock', why: 'Amazon is the biggest seller of them', action: 'Reorder 1,200 units of Wedge Cushion', impactInr: 4.5e5, button: exportButton('Export PO draft', [{ sku: 'a' }], 'po.csv') })
  it('desktop shows Problem, Why, Action, Owner, ₹ and the button', () => {
    const html = renderToStaticMarkup(h(ActionCard, { action: a, phone: false }))
    for (const t of ['6 of your top 50', 'Amazon is the biggest', 'Reorder 1,200 units', 'Supply', '₹4.5 L', 'Export PO draft']) expect(html).toContain(t)
  })
  it('phone shows Problem + Do line + owner chip + ₹ + button; only Why waits behind a tap', () => {
    const html = renderToStaticMarkup(h(ActionCard, { action: a, phone: true }))
    expect(html).toContain('6 of your top 50'); expect(html).toContain('Reorder 1,200 units'); expect(html).toContain('Export PO draft')
    expect(html).toContain('Do: '); expect(html).toContain('₹4.5 L'); expect(html).not.toContain('Amazon is the biggest')
  })
  it('data check: grey, labelled, no business button without a target', () => {
    const d = dataCheck({ id: 'd', problem: 'Myntra has zero orders yesterday', why: 'Looks like a sync gap', action: 'Check the integration sync for Myntra' })
    const html = renderToStaticMarkup(h(ActionCard, { action: d, phone: false }))
    expect(html).toContain('ac data'); expect(html).toContain('Data check'); expect(html).not.toContain('at stake')
  })
  it('buttons: a link needs a target, an export needs rows, simulate needs a handler', () => {
    expect(canRun(exportButton('x', [], 'f'))).toBe(false)
    expect(canRun(exportButton('x', [{ a: 1 }], 'f'))).toBe(true)
    expect(canRun(linkButton('Open', { page: 'sales' }))).toBe(true)
    expect(canRun({ kind: 'simulate', label: 's' }, {})).toBe(false)
    expect(canRun({ kind: 'simulate', label: 's' }, { onSimulate: () => {} })).toBe(true)
  })
  it('list: top n, then "Show all", data checks after the business actions', () => {
    const l = [1, 2, 3, 4, 5, 6, 7].map(i => A({ id: `a${i}`, problem: `Problem ${i}`, severity: 'warn', impactInr: i * 1e5 })).concat(dataCheck({ id: 'dd', problem: 'Cost missing' }))
    const html = renderToStaticMarkup(h(ActionList, { actions: l, phone: false, max: 5 }))
    expect((html.match(/data-testid="action-card"/g) || []).length).toBe(5)
    expect(html).toContain('Show all 8'); expect(html).toContain('1 data check')
  })
})

import { skuLabel } from './actionModel.js'
describe('Top actions cap per owner + sku label', () => {
  const mk = (id, owner, impactInr, severity = 'bad') => makeAction({ id, owner, impactInr, severity, problem: id, action: 'x' })
  it('at most 2 per owner, next best from another team takes the slot', () => {
    const l = [mk('a', 'Supply', 9e6), mk('b', 'Supply', 8e6), mk('c', 'Supply', 7e6), mk('d', 'Sales', 1e6, 'warn'), mk('e', 'Logistics', 5e5, 'warn')]
    expect(topActions(l, 4, ADMIN, 2).map(a => a.id)).toEqual(['a', 'b', 'd', 'e'])
    expect(topActions(l, 3, ADMIN).map(a => a.id)).toEqual(['a', 'b', 'c'])
  })
  it('skuLabel: product name + code, shortened, code only when no name', () => {
    expect(skuLabel('FR-TNP-SB1', 'Heel Protector')).toBe('Heel Protector · FR-TNP-SB1')
    expect(skuLabel('FR-X', 'A very long sub-category name for a product')).toMatch(/^A very long.*… · FR-X$/)
    expect(skuLabel('FR-X', null)).toBe('FR-X'); expect(skuLabel('FR-X', 'Uncategorized')).toBe('FR-X')
  })
})

import { monthlyImpact, impactText, segmentAtRiskMonthly } from './actionModel.js'
describe('₹ basis: kind, period, monthly ranking', () => {
  const mk = (id, o) => makeAction({ id, severity: 'bad', owner: 'Supply', problem: id, action: 'x', ...o })
  it('converts to a month: week x 30/7, day x 30, month/once/held as they are', () => {
    expect(monthlyImpact(mk('a', { impactInr: 700000, impactKind: 'atRisk', impactPer: 'week' }))).toBeCloseTo(3000000)
    expect(monthlyImpact(mk('b', { impactInr: 1000, impactKind: 'loss', impactPer: 'day' }))).toBe(30000)
    expect(monthlyImpact(mk('c', { impactInr: 5e5, impactKind: 'loss', impactPer: 'month' }))).toBe(5e5)
    expect(monthlyImpact(mk('d', { impactInr: 2e5, impactKind: 'held' }))).toBe(2e5)
  })
  it('held is always a snapshot, value is always a month; no basis = atRisk per month (no conversion)', () => {
    expect(mk('h', { impactInr: 1, impactKind: 'held', impactPer: 'week' }).impactPer).toBe('once')
    expect(mk('v', { impactInr: 1, impactKind: 'value', impactPer: 'week' }).impactPer).toBe('month')
    const d = mk('n', { impactInr: 1 }); expect([d.impactKind, d.impactPer]).toEqual(['atRisk', 'month'])
  })
  it('ranks inside a severity by ₹ a month, so a weekly and a monthly figure compare fairly', () => {
    const wk = mk('week', { impactInr: 500000, impactKind: 'atRisk', impactPer: 'week' })   // 21.4 L a month
    const mo = mk('month', { impactInr: 1500000, impactKind: 'loss', impactPer: 'month' })  // 15 L a month
    const big = mk('seg', { impactInr: segmentAtRiskMonthly(31.07e7), impactKind: 'value' }) // 31.07 Cr / 12 x 20% = 51.8 L
    expect(rankActions([mo, wk, big]).map(a => a.id)).toEqual(['seg', 'week', 'month'])
  })
  it('label next to the ₹: lost / at risk / likely returns / at risk a month', () => {
    expect(impactText(mk('a', { impactInr: 22e5, impactKind: 'atRisk', impactPer: 'week' }))).toBe('₹22.0 L at risk a week')
    expect(impactText(mk('b', { impactInr: 22e5, impactKind: 'loss', impactPer: 'month' }))).toBe('₹22.0 L lost a month')
    expect(impactText(mk('c', { impactInr: 5e5, impactKind: 'held' }))).toBe('₹5.0 L likely returns')
    expect(impactText(mk('d', { impactInr: 5e6, impactKind: 'value' }))).toBe('₹50.0 L at risk a month')
    expect(impactText(mk('e', { impactInr: 1e5, impactKind: 'atRisk', impactPer: 'week' }), true)).toBe('₹4.3 L at risk a month')
  })
})
