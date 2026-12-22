import { describe, it, expect, vi } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { computeMarginRules } from '../../responsive/useMarginRules.js'
import { WatchlistV2, MatrixFixesV2 } from './PnLWatchV2.jsx'

const rows = Array.from({ length: 12 }, (_, i) => {
  const gross = 1e6 * (12 - i)
  const net = gross * 0.8
  const cm1Pct = 10 + i * 3
  return {
    cat: 'Cat', sc: `Product ${i + 1}`, gross, excRev: net, net, units: 500 + i * 10, totalReturnRev: gross * (i % 2 ? 0.3 : 0.05),
    returnPct: i % 2 ? 30 : 5, cogsPct: 30 + i * 2, gmPct: 60 - i, sndPct: 5 + i, cm1: net * cm1Pct / 100, cm1Pct,
    cm2: i === 0 ? -50000 : net * 0.1, cm2Pct: i === 0 ? -2 : 10,
  }
})
const margin = computeMarginRules({ rows, tab: 'shopify', avail: { cm1: true, cogs: true, ret: true, spend: true }, prevRows: null })
const m = { title: 'D2C', margin, fvRows: rows, activeRule: 'cm1', onPickRule: vi.fn(), pendingPrev: ['ASP down'], simulateLabel: 'Price simulator', onSimulate: vi.fn(), selectProduct: vi.fn(), flags: {} }

describe('PnLWatchV2', () => {
  it('renders the watchlist table', () => {
    const html = renderToString(h(WatchlistV2, { m })).replace(/<!-- -->/g, '')
    expect(html).toContain('Margin watchlist')
    expect(html).toContain('Show in table')
    expect(html).toContain('Rules for D2C')
    expect(html).toContain('waiting for the previous period')
  })
  it('renders matrix and every fix', () => {
    const html = renderToString(h(MatrixFixesV2, { m })).replace(/<!-- -->/g, '')
    const n = margin.rules.find(r => r.id === 'cm1').count
    expect(n).toBeGreaterThan(0)
    expect(html).toContain('Margin matrix')
    expect(html).toContain(`all ${n} below the 30% CM1 bar`)
    expect(html).toContain('Price simulator')
  })
  it('renders nothing without margin', () => {
    expect(renderToString(h(WatchlistV2, { m: {} }))).toBe('')
    expect(renderToString(h(MatrixFixesV2, { m: { margin: null } }))).toBe('')
  })
})
