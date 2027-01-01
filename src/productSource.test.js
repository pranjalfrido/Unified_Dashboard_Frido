// @vitest-environment jsdom
// Product source filter (Inventory tabs + Demand planning): one mapping, partition totals, URL, filter objects, phone strip, desktop UI.
import { describe, it, expect, afterEach } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import fs from 'node:fs'
import { SOURCES, SOURCE_VALUES, NOT_MAPPED, normalizeSource, sourceLabelOf, matchesSource, parseSource, countBySource, sourceOfFilters, withSource, readSourceFromUrl, writeSourceToUrl } from './productSource.js'
import * as demandSource from './demand/source.js'
import { invStripItems, invRemoveFilter, invClearFilters, invFilterCount, HEALTH_KEYS, SALES_KEYS } from './inventory/mobile/invFilterState.js'
import { ProductSourceSection, ProductSourceChip } from './inventory/ProductSourceFilter.jsx'
import { InvFilterButton } from './inventory/mobile/InvFilters.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null; document.body.innerHTML = '' })

describe('one mapping', () => {
  it('canonical values, case / hyphen tolerant, everything else is Not mapped', () => {
    expect(SOURCES).toEqual(['All', 'Import', 'Domestic', 'In-house']); expect(SOURCE_VALUES).toEqual(['Import', 'Domestic', 'In-house'])
    for (const [raw, want] of [['Import', 'Import'], ['import', 'Import'], [' Domestic ', 'Domestic'], ['In-house', 'In-house'], ['Inhouse', 'In-house'], ['in-house', 'In-house']]) expect(normalizeSource(raw)).toBe(want)
    for (const raw of [null, undefined, '', '  ', '0', 'Outsourced', 'Imported', 'Inhouse/Outsource', 'All']) { expect(normalizeSource(raw)).toBeNull(); expect(sourceLabelOf(raw)).toBe(NOT_MAPPED) }
  })
  it('Not mapped matches only All', () => {
    expect(matchesSource(null, 'All')).toBe(true); expect(matchesSource('', undefined)).toBe(true)
    for (const sel of SOURCE_VALUES) expect(matchesSource(null, sel)).toBe(false)
    expect(matchesSource('Import', 'Import')).toBe(true); expect(matchesSource('Import', 'Domestic')).toBe(false)
  })
  it('Demand planning re-exports the same mapping', () => {
    expect(demandSource.SOURCES).toBe(SOURCES); expect(demandSource.parseSource).toBe(parseSource)
    expect(demandSource.readSourceFromUrl).toBe(readSourceFromUrl); expect(demandSource.writeSourceToUrl).toBe(writeSourceToUrl)
    expect(parseSource('In-House')).toBe('In-house'); expect(parseSource('junk')).toBe('All')
  })
})

describe('totals: All = Import + Domestic + In-house + Not mapped', () => {
  const sample = ['Import', 'Domestic', 'In-house', null, '', 'Domestic', 'Outsourced', 'Import', undefined, 'Inhouse'].map((productSource, i) => ({ sku: `S${i}`, productSource }))
  it('countBySource partitions the rows', () => {
    const c = countBySource(sample)
    expect(c).toEqual({ All: 10, Import: 2, Domestic: 2, 'In-house': 2, [NOT_MAPPED]: 4 })
    expect(c.Import + c.Domestic + c['In-house'] + c[NOT_MAPPED]).toBe(c.All)
  })
  it('filtering by each source gives disjoint sets that add up to All minus Not mapped', () => {
    const by = Object.fromEntries(SOURCE_VALUES.map(s => [s, sample.filter(r => matchesSource(r.productSource, s))]))
    const ids = Object.values(by).flat().map(r => r.sku)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length + sample.filter(r => matchesSource(r.productSource, 'All') && !normalizeSource(r.productSource)).length).toBe(sample.filter(r => matchesSource(r.productSource, 'All')).length)
  })
  it('the real inventory cache file partitions too (any source values)', () => {
    const j = JSON.parse(fs.readFileSync('public/inv-data.json', 'utf8'))
    const c = countBySource(j.skus)
    expect(c.All).toBe(j.skus.length); expect(c.Import + c.Domestic + c['In-house'] + c[NOT_MAPPED]).toBe(c.All)
    for (const s of SOURCE_VALUES) expect(j.skus.filter(r => matchesSource(r.productSource, s)).length).toBe(c[s])
  })
  it('sales cache rows: the same partition on rows that carry productSource', () => {
    const rows = [{ qty: 5, productSource: 'Import' }, { qty: 7, productSource: 'Domestic' }, { qty: 2, productSource: NOT_MAPPED }, { qty: 3, productSource: 'In-house' }, { qty: 1, productSource: NOT_MAPPED }]
    const q = sel => rows.filter(r => matchesSource(r.productSource, sel)).reduce((a, r) => a + r.qty, 0)
    expect(q('All')).toBe(18); expect(q('Import') + q('Domestic') + q('In-house') + 3).toBe(q('All'))
  })
})

describe('filter object + URL', () => {
  it('withSource / sourceOfFilters', () => {
    expect(withSource({ category: ['A'] }, 'Import')).toEqual({ category: ['A'], productSource: ['Import'] })
    expect(withSource({ productSource: ['Import'], x: 1 }, 'All')).toEqual({ x: 1 })
    expect(sourceOfFilters({ productSource: ['Domestic'] })).toBe('Domestic'); expect(sourceOfFilters({})).toBe('All'); expect(sourceOfFilters(null)).toBe('All')
  })
  it('?src= round trip', () => {
    window.history.replaceState({}, '', '/inventory?x=1')
    writeSourceToUrl('In-house'); expect(window.location.search).toContain('src=in-house'); expect(readSourceFromUrl()).toBe('In-house')
    writeSourceToUrl('All'); expect(window.location.search).not.toContain('src='); expect(window.location.search).toContain('x=1'); expect(readSourceFromUrl()).toBe('All')
  })
})

describe('phone strip + count', () => {
  it('productSource is a filter key on both tabs: counted, shown as a chip, removable, cleared by Reset', () => {
    expect(HEALTH_KEYS).toContain('productSource'); expect(SALES_KEYS).toContain('productSource')
    for (const tab of ['health', 'sales']) {
      const key = tab === 'sales' ? 'invSalesFilters' : 'invHealthFilters', setKey = tab === 'sales' ? 'setInvSalesFilters' : 'setInvHealthFilters'
      let f = { productSource: ['Import'], category: ['Cushions'] }
      const ctrl = { [key]: f, [setKey]: fn => { f = fn(f); ctrl[key] = f } }
      expect(invFilterCount(tab, ctrl)).toBe(2)
      expect(invStripItems(tab, ctrl).find(i => i.key === 'productSource')).toMatchObject({ label: 'Product source', text: 'Import' })
      invRemoveFilter(tab, ctrl, 'productSource'); expect(f.productSource).toBeUndefined(); expect(f.category).toEqual(['Cushions'])
      f = { productSource: ['Domestic'] }; ctrl[key] = f; invClearFilters(tab, ctrl); expect(sourceOfFilters(f)).toBe('All')
    }
  })
})

describe('desktop UI', () => {
  it('section: 4 tiles, pressed state, click sets the choice; Not mapped hint only under All', () => {
    let filters = {}
    const setFilters = fn => { filters = fn(filters); render() }
    function render() { act(() => root.render(h(ProductSourceSection, { filters, setFilters, notMapped: 589 }))) }
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); render()
    const btns = () => [...host.querySelectorAll('button')]
    expect(btns().map(b => b.textContent)).toEqual(['All', 'Import', 'Domestic', 'In-house'])
    expect(btns()[0].getAttribute('aria-pressed')).toBe('true'); expect(host.textContent).toContain('589 SKUs have no source (Not mapped): shown only under All')
    act(() => btns()[1].click())
    expect(filters.productSource).toEqual(['Import']); expect(btns()[1].getAttribute('aria-pressed')).toBe('true'); expect(host.textContent).not.toContain('Not mapped')
    act(() => btns()[0].click()); expect(filters.productSource).toBeUndefined()
  })
  it('chip: hidden for All, "Import ✕" clears', () => {
    let filters = { productSource: ['Import'] }
    const setFilters = fn => { filters = fn(filters); render() }
    function render() { act(() => root.render(h(ProductSourceChip, { filters, setFilters }))) }
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); render()
    expect(host.textContent).toContain('Import'); expect(host.textContent).toContain('✕')
    act(() => host.querySelector('button').click()); expect(host.querySelector('button')).toBeNull(); expect(sourceOfFilters(filters)).toBe('All')
  })
})

describe('phone filter button (both tabs build their rows with the Product source toggle)', () => {
  for (const tab of ['sales', 'health']) {
    it(`${tab}: renders without crashing and counts the choice`, () => {
      const el = document.createElement('div'); document.body.appendChild(el); const root = createRoot(el)
      const set = () => {}
      const ctrl = tab === 'sales'
        ? { invSalesFilters: withSource({}, 'Import'), setInvSalesFilters: set, invSalesOpts: { categories: ['A'] } }
        : { invHealthFilters: withSource({}, 'Import'), setInvHealthFilters: set, invHealthOpts: { productIds: [] } }
      act(() => root.render(h(InvFilterButton, { tab, ctrl })))
      expect(el.querySelector('button')).toBeTruthy()
      expect(el.textContent).toMatch(/1/)
      act(() => root.unmount()); el.remove()
    })
  }
})
