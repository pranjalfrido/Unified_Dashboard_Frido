import { describe, it, expect } from 'vitest'
import { makeAction, makeCan } from './actionModel.js'
import { panelList, groupActions, impactParts, actionForAttention, isSerious } from './panelModel.js'

const ADMIN = makeCan({ isAdmin: true })
const NOW = new Date('2026-12-12T04:30:00Z')
const A = o => makeAction({ id: 'x', page: 'p', problem: 'P', action: 'Do it', owner: 'Supply', severity: 'warn', ...o })
const ids = l => l.map(a => a.id)
const sum = (actions, extra = {}) => ({ asOf: NOW.toISOString(), actions: actions.map(a => ({ ...a, _from: a._from || 'inventory-health' })), coverage: { included: [], missing: {} }, ...extra })

describe('panelList', () => {
  it('Overview: own live cards + the hourly cache, one card per id (live wins)', () => {
    const own = [A({ id: 'a', problem: 'live' })]
    const s = sum([A({ id: 'a', problem: 'cached' }), A({ id: 'b' })])
    const l = panelList({ page: 'overview', published: own, summary: s, can: ADMIN, refTime: NOW.getTime() })
    expect(ids(l)).toEqual(['a', 'b'])
    expect(l[0].problem).toBe('live')
  })
  it('Overview: live Sales cards (Supply / Category) and the cached cards are all listed, deduped by id', () => {
    const own = [A({ id: 'sales-shopify-drop', page: 'sales', owner: 'Supply', impactInr: 3.6e7, impactKind: 'loss', impactPer: 'month' }), A({ id: 'sales-all-sku-stock', page: 'sales', owner: 'Supply' })]
    const s = sum([{ ...A({ id: 'sales-shopify-drop', problem: 'cached copy' }), _from: 'sales' }, { ...A({ id: 'sales-offline-drop' }), _from: 'sales' }, A({ id: 'c', owner: 'Logistics' })])
    const l = panelList({ page: 'overview', published: own, summary: s, can: ADMIN, refTime: NOW.getTime() })
    expect(ids(l).sort()).toEqual(['c', 'sales-all-sku-stock', 'sales-offline-drop', 'sales-shopify-drop'])
    expect(l.find(a => a.id === 'sales-shopify-drop').problem).toBe('P') // live copy, not "cached copy"
    expect(groupActions(l).teams.map(t => t.owner)).toContain('Supply') // the Supply group exists
  })
  it('Overview: the live Sales list published by the Sales page (laptop or phone key) adds to the Overview list as well', () => {
    const l = panelList({ page: 'overview', published: [A({ id: 'ov-1' }), A({ id: 'sales-x-drop', page: 'sales', _from: 'sales' })], summary: null, can: ADMIN })
    expect(ids(l)).toEqual(['ov-1', 'sales-x-drop'])
  })
  it('another page: only what that page published, never the cache', () => {
    const l = panelList({ page: 'sales', published: [A({ id: 'a' })], summary: sum([A({ id: 'b' })]), can: ADMIN, refTime: NOW.getTime() })
    expect(ids(l)).toEqual(['a'])
  })
  it('no usable cache (missing / failed / too old): live cards stand alone', () => {
    const own = [A({ id: 'a' })]
    expect(ids(panelList({ page: 'overview', published: own, summary: null, can: ADMIN }))).toEqual(['a'])
    expect(ids(panelList({ page: 'overview', published: own, summary: sum([A({ id: 'b' })], { asOf: '2020-01-01T00:00:00Z' }), can: ADMIN, refTime: NOW.getTime() }))).toEqual(['a'])
  })
  it('access: a card whose key the person lacks never shows; no key = hidden (admins only); good cards never show', () => {
    const l = panelList({ page: 'sales', published: [A({ id: 'a', perm: 'sales' }), A({ id: 'b', perm: 'inventory' }), A({ id: 'c' }), A({ id: 'd', severity: 'good' })], can: makeCan({ tabs: ['sales'] }) })
    expect(ids(l)).toEqual(['a'])
  })
})

describe('groupActions / impactParts', () => {
  const L = [
    A({ id: 's1', owner: 'Supply', impactInr: 100, impactKind: 'loss', impactPer: 'month' }),
    A({ id: 'o1', owner: 'Ops', impactInr: 500, impactKind: 'loss', impactPer: 'month' }),
    A({ id: 'o2', owner: 'Ops', impactInr: 900, impactKind: 'loss', impactPer: 'month' }),
    A({ id: 'd1', severity: 'data', problem: 'check' }),
  ]
  it('teams by their ₹ a month total, rows by ₹ a month, data checks last and separate', () => {
    const g = groupActions(L)
    expect(g.teams.map(t => t.owner)).toEqual(['Ops', 'Supply'])
    expect(ids(g.teams[0].rows)).toEqual(['o2', 'o1'])
    expect(ids(g.checks)).toEqual(['d1'])
  })
  it('one ₹ per card, on the monthly basis, with its label (weekly x 30/7; discount is "given as discount")', () => {
    expect(impactParts(A({ impactInr: 700000, impactKind: 'loss', impactPer: 'week' }))).toMatchObject({ label: 'lost a month', amount: '₹30.0 L' })
    expect(impactParts(A({ impactInr: 7267457, impactKind: 'discount', impactPer: 'month' })).label).toBe('given as discount a month')
    expect(impactParts(A({ impactInr: 362605, impactKind: 'held', impactPer: 'once' })).label).toBe('likely returns')
    expect(impactParts(A({ impactInr: null }))).toBeNull()
  })
  it('red dot only for a serious (bad) business action', () => {
    expect(isSerious([A({ severity: 'warn' })])).toBe(false)
    expect(isSerious([A({ severity: 'bad' })])).toBe(true)
    expect(isSerious([A({ severity: 'data' })])).toBe(false)
  })
})

describe('actionForAttention (Needs attention card -> matching action)', () => {
  const L = [A({ id: 'sales-shopify-drop' }), A({ id: 'sales-amazon-return', impactInr: 5, impactKind: 'loss', impactPer: 'month' }), A({ id: 'sales-myntra-return', impactInr: 9, impactKind: 'loss', impactPer: 'month' }), A({ id: 'inv-reorder' }), A({ id: 'logi-stuck' })]
  it('matches by channel, kind and page; null when none exists', () => {
    expect(actionForAttention({ id: 'drop-D2C' }, L)).toBe('sales-shopify-drop')
    expect(actionForAttention({ id: 'drop-Amazon' }, L)).toBeNull()
    expect(actionForAttention({ id: 'returns' }, L)).toBe('sales-myntra-return')
    expect(actionForAttention({ id: 'stock' }, L)).toBe('inv-reorder')
    expect(actionForAttention({ id: 'sla' }, L)).toBe('logi-stuck')
    expect(actionForAttention({ id: 'grow-x' }, L)).toBeNull()
  })
})
