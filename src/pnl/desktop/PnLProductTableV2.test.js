import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import ProductTableV2 from './PnLProductTableV2.jsx'
import { buildFinancialRows } from '../financialRows.js'
import { computeMarginRules } from '../../responsive/useMarginRules.js'

const d = (rev, excRev, units, ret = 0) => ({ rev, excRev, units, cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: ret })
const subCatData = { Foot: { 'Heel Pad': d(100000, 90000, 200, 5000), Insole: d(50000, 45000, 100) }, Ortho: { Belt: d(80000, 72000, 100, 30000) } }
const skuData = { Foot: { 'Heel Pad': { 'FR-HP1': d(100000, 90000, 200, 5000) }, Insole: { 'FR-IN1': d(50000, 45000, 100) } }, Ortho: { Belt: { 'FR-BT1': d(80000, 72000, 100, 30000) } } }
const adSpendMap = { 'Heel Pad': 20000, Insole: 3000, Belt: 15000 }
const sndBySku = { 'FR-HP1': 9000, 'FR-IN1': 5000, 'FR-BT1': 8000 }
const base = { subCatData, skuData, adSpendMap, sndBySku, mobilityNetBySubCat: {}, netScale: 1, cogsMonthlyMap: {}, startDate: '2026-12-01', endDate: '2026-12-11' }

function model(over = {}) {
  const { allRows } = buildFinancialRows(base)
  const margin = computeMarginRules({ rows: allRows, tab: 'shopify', avail: { cm1: true, cogs: true, ret: true, spend: true }, prevRows: null })
  return { title: 'D2C', fvRows: allRows, margin, activeRule: null, setActiveRule() {}, flags: { showMarketing: true, spendAllocated: false, returnsNotCaptured: false, creditNotes: false, hasReturnBreakdown: true },
    cogs: { loading: false, failed: false }, tab: 'shopify', src: { ...base, includeUnmatched: false }, prevReady: false, ...over }
}
const html = m => renderToString(createElement(ProductTableV2, { m }))

describe('ProductTableV2', () => {
  it('shows Flags and BE ROAS on the first render', () => {
    const out = html(model())
    expect(out).toContain('>Flags<')
    expect(out).toContain('BE ')
    expect(out).toContain('Heel Pad')
    expect(out).toContain('Total')
  })
  it('dims margin cells while the cost sheet loads', () => {
    const out = html(model({ cogs: { loading: true, failed: false } }))
    expect(out).toContain('class="dim"')
    expect(out).not.toContain('BE ')
  })
  it('marks estimated COGS with ~', () => {
    const m = model()
    expect(m.fvRows.some(r => r.cogsEstimated)).toBe(true)
    const out = html(m)
    expect(out).toContain('COGS estimated from ASP')
    expect(out).toContain('~')
  })
  it('keeps the vs-last-period pill disabled until the previous period is ready', () => {
    expect(html(model())).toContain('waiting for the previous period')
  })
})
