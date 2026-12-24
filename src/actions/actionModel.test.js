import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { makeAction, dataCheck, rankActions, visibleActions, topActions, inrShort, nameList, exportButton, linkButton } from './actionModel.js'
import ActionList, { ActionCard } from './ActionCard.jsx'
import { canRun } from './actionRun.js'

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
    expect(topActions(l, 5, k => k === 'ads').map(a => a.id)).toEqual(['b', 'c'])
    expect(topActions(l, 1, () => true).map(a => a.id)).toEqual(['a'])
    expect(visibleActions(l, k => k === 'sales:amazon').map(a => a.id)).toEqual(['a', 'd', 'c'])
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
  it('phone shows Problem + Action + button; Why / Owner / ₹ wait behind a tap', () => {
    const html = renderToStaticMarkup(h(ActionCard, { action: a, phone: true }))
    expect(html).toContain('6 of your top 50'); expect(html).toContain('Reorder 1,200 units'); expect(html).toContain('Export PO draft')
    expect(html).not.toContain('Amazon is the biggest'); expect(html).not.toContain('₹4.5 L')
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
