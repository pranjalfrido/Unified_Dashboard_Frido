import { describe, it, expect } from 'vitest'
import { applyMarketing, marketingTabs, defaultTab, marketingControls, marketingColumns, cleanEntry, nextMonthOf, normMonths, filterMk, inList, listCounts, kpisOf, supportText } from './marketingUi.jsx'
import { MK_INFO } from './marketingInfo.js'
import { monthOptions } from '../marketing.js'

const S0 = { month: '2027-01', entries: {} }
describe('marketing plan state', () => {
  it('setMany marks several SKUs and reports which changed', () => {
    const { state, changed } = applyMarketing(S0, { type: 'many', skus: ['A', 'B', 'C'], patch: { push: true } })
    expect(Object.keys(state.entries)).toEqual(['A', 'B', 'C'])
    expect(state.entries.B.push).toBe(true)
    expect([...changed].sort()).toEqual(['A', 'B', 'C'])
  })
  it('an entry that becomes empty is removed', () => {
    const a = applyMarketing(S0, { type: 'entry', sku: 'A', patch: { push: true } }).state
    const b = applyMarketing(a, { type: 'entry', sku: 'A', patch: { push: null } })
    expect(b.state.entries.A).toBeUndefined()
    expect(b.changed.has('A')).toBe(true)
  })
  it('clearing an untouched SKU changes nothing', () => {
    expect(applyMarketing(S0, { type: 'many', skus: ['Z'], patch: { push: null } }).changed.size).toBe(0)
  })
  it('csv entries are merged per SKU and keep the others', () => {
    const a = applyMarketing(S0, { type: 'entry', sku: 'A', patch: { push: false } }).state
    const { state, changed } = applyMarketing(a, { type: 'csv', entries: { B: { push: true, adSpend: 5000, uplift: 2, note: '' } } })
    expect(state.entries.A.push).toBe(false)
    expect(state.entries.B).toEqual({ push: true, adSpend: 5000, uplift: 2, note: '' })
    expect([...changed]).toEqual(['B'])
  })
  it('month change resets entries and asks for a full re-plan', () => {
    const a = applyMarketing(S0, { type: 'entry', sku: 'A', patch: { push: true } }).state
    const r = applyMarketing(a, { type: 'month', month: '2027-02' })
    expect(r.state).toEqual({ month: '2027-02', entries: {} })
    expect(r.changed).toBeNull()
    expect(applyMarketing(a, { type: 'month', month: '2027-01' }).state).toBe(a)
  })
  it('cleans bad numbers', () => {
    expect(cleanEntry({ push: true, adSpend: -5, uplift: 0.5 })).toMatchObject({ adSpend: null, uplift: null })
    expect(cleanEntry({ uplift: '2.5', adSpend: '1000' })).toMatchObject({ uplift: 2.5, adSpend: 1000 })
  })
})

describe('access model', () => {
  it('admin / default: all 8 tabs, summary first, edit allowed', () => {
    expect(marketingTabs({})).toHaveLength(8)
    expect(defaultTab({})).toBe('summary')
    expect(marketingControls({}).toggle).toBe(true)
  })
  it('demand-only: Marketing tab is read-only (no toggle, ad spend, uplift, select, upload, bulk) but can export', () => {
    const c = marketingControls({ marketingEdit: false, marketingView: true })
    expect(c).toMatchObject({ toggle: false, adSpend: false, uplift: false, select: false, upload: false, bulk: false, export: true, readOnlyNote: true })
    expect(marketingTabs({ marketingEdit: false, marketingView: true })).toContain('marketing')
  })
  it('marketing-key-only: only Summary + Marketing plan, lands on Marketing plan, can edit', () => {
    const a = { marketingOnly: true, marketingEdit: true, marketingView: true }
    expect(marketingTabs(a)).toEqual(['summary', 'marketing'])
    expect(defaultTab(a)).toBe('marketing')
    expect(marketingControls(a).upload).toBe(true)
  })
  it('no marketing view: tab is hidden', () => { expect(marketingTabs({ marketingView: false })).not.toContain('marketing') })
  it('no CM1 / cost column for anybody', () => {
    expect(marketingColumns({ margin: false })).not.toContain('cm1')
    expect(marketingColumns({ margin: true })).not.toContain('cm1')
  })
})

describe('helpers', () => {
  const rows = [
    { sku: 'A', productName: 'Alpha mat', subCategory: 'Mats', label: 'A · Mats', category: 'Home', source: 'Import', list: 'suggest', baseUnits: 100, pushUnits: 180, baseRev: 1000, pushRev: 1800, support: { status: 'yes' } },
    { sku: 'B', productName: 'Beta seat', subCategory: 'Seats', label: 'B · Seats', category: 'Car', source: 'Domestic', list: 'dont', baseUnits: 10, pushUnits: 15, baseRev: 100, pushRev: 150, support: { status: 'no' } },
    { sku: 'C', productName: 'Gamma', subCategory: 'Mats', label: 'C · Mats', category: 'Home', source: 'Domestic', list: 'other', baseUnits: 5, pushUnits: 7, baseRev: 50, pushRev: 70, support: { status: 'partly', runsOut: '2027-01-20' } },
  ]
  it('filters and counts', () => {
    expect(filterMk(rows, { category: 'Home' }).map(r => r.sku)).toEqual(['A', 'C'])
    expect(filterMk(rows, { search: 'beta' }).map(r => r.sku)).toEqual(['B'])
    expect(filterMk(rows, { subCategory: 'Mats' }).map(r => r.sku)).toEqual(['A', 'C'])
    expect(filterMk(rows, { source: 'Domestic' }).length).toBe(3)   // Source is a global filter now: ignored here
    expect(listCounts(rows)).toEqual({ suggest: 1, dont: 1, all: 3 })
    expect(inList(rows, 'dont').map(r => r.sku)).toEqual(['B'])
  })
  it('KPIs use pushed SKUs, else the suggested list', () => {
    expect(kpisOf(rows, {})).toMatchObject({ pushed: 0, scopeIsPushed: false, baseUnits: 100, pushUnits: 180 })
    const k = kpisOf(rows, { A: { push: true }, B: { push: true }, C: { push: false } })
    expect(k).toMatchObject({ pushed: 2, scopeIsPushed: true, baseUnits: 110, pushUnits: 195, supportYes: 1, needMore: 1 })
  })
  it('support text and months', () => {
    expect(supportText({ status: 'partly', runsOut: '2027-01-20' })).toBe('Partly (runs out ~20 Jan)')
    expect(nextMonthOf('2026-12-30')).toBe('2027-01')
    expect(normMonths(monthOptions('2026-12-30'), 'x')[0]).toEqual(['2027-01', 'Jan 2027'])
  })
  it('every column / filter / control has an info text of at most 400 characters', () => {
    for (const k of ['sku', 'base', 'push', 'revenue', 'stock', 'support', 'lastPush', 'uplift', 'pushToggle', 'adSpend', 'expUplift', 'category', 'subCategory', 'source', 'search', 'month', 'csvUpload', 'csvExport', 'listSuggested', 'listDont', 'listAll']) {
      expect(MK_INFO[k]?.length).toBeGreaterThan(5); expect(MK_INFO[k].length).toBeLessThanOrEqual(400)
    }
  })
})

import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { EstUpliftTag, UpliftCell } from './marketingUi.jsx'
describe('estimated uplift tag', () => {
  it('shows "estimated uplift" for sub-category / default rows, not for own or typed', () => {
    expect(renderToStaticMarkup(createElement(EstUpliftTag, { row: { estimatedUplift: true } }))).toContain('estimated uplift')
    expect(renderToStaticMarkup(createElement(EstUpliftTag, { row: { estimatedUplift: false } }))).toBe('')
    expect(renderToStaticMarkup(createElement(UpliftCell, { row: { x: 2.5, xFrom: 'subcategory' } }))).toContain('estimated uplift')
    expect(renderToStaticMarkup(createElement(UpliftCell, { row: { x: 1.8, xFrom: 'sku' } }))).not.toContain('estimated')
  })
})
