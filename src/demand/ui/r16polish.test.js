// r16 UI polish: shared table pieces (paging footer, variable row heights) and the 'Overdue since' text.
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'
import { Table, TableFoot, orderByPlain, isPast, offsetsOf, windowRangeVar, SourceChip, Kpi, PAGE, ROW_H, HEAD_H } from './kit.jsx'

describe('r16 order-by text', () => {
  it('a past date reads "Overdue since <date>", never a bare past date', () => {
    expect(isPast('2026-10-12', '2026-12-31')).toBe(true)
    expect(orderByPlain('2026-10-12', '2026-12-31')).toBe('Overdue since 12 Oct')
    expect(orderByPlain('2027-01-05', '2026-12-31')).toBe('5 Jan')
    expect(orderByPlain('2027-01-05', '2026-12-31', true)).toBe('Overdue since 5 Jan')
    expect(orderByPlain(null, '2026-12-31')).toBe('–')
  })
})

describe('r16 tables', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ k: i }))
  const cols = [{ h: 'A', render: r => r.k }, { h: 'B', align: 'r', render: r => r.k * 2 }]
  it('compact constants: 48 px rows, 36 px header', () => { expect(ROW_H).toBe(48); expect(HEAD_H).toBe(36) })
  it('Table shows the first 25 with "Showing 25 of 60" and "Show 25 more"', () => {
    const html = renderToStaticMarkup(h(Table, { rows, cols, rowKey: r => r.k }))
    expect(html).toContain('Showing 25 of 60')
    expect(html).toContain('Show 25 more')
  })
  it('a short list has no footer', () => { expect(renderToStaticMarkup(h(TableFoot, { shown: 10, total: 10, onMore() {} }))).toBe('') })
  it('variable row heights: offsets and window', () => {
    const o = offsetsOf([40, 56, 40, 40])
    expect(o).toEqual([0, 40, 96, 136, 176])
    const w = windowRangeVar({ scrollTop: 100, viewport: 40, offsets: o, overscan: 0 })
    expect(w.first).toBe(2); expect(w.last).toBe(4); expect(w.total).toBe(176)
    expect(PAGE).toBe(25)
  })
})

describe('r16 tiles and tags', () => {
  it('Kpi label and hint carry a hover title so truncation never hides text', () => {
    const html = renderToStaticMarkup(h(Kpi, { label: 'Lost to stock-outs (90 d)', value: '₹18.6 L', sub: 'supply-limited sales' }))
    expect(html).toContain('title="Lost to stock-outs (90 d)"')
    expect(html).toContain('title="supply-limited sales"')
  })
  it('Source is a small text tag, not the outlined chip', () => {
    const html = renderToStaticMarkup(h(SourceChip, { source: 'Import' }))
    expect(html).toContain('dp-src'); expect(html).not.toContain('dp-chip')
  })
})
