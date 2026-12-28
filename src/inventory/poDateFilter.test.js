// Inventory → POs: PO date filter. Presets resolve to the right ranges (FY = Apr → Mar) and the shared hook
// filters open lines by raised date and booking history by booking date, while "booked this month" stays unfiltered.
import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { poDateRange, inPoRange } from './incomingModel.js'
import { useIncomingView } from './useIncomingView.js'

describe('poDateRange', () => {
  const t = '2026-12-28'
  it('resolves presets', () => {
    expect(poDateRange('all', t)).toBe(null)
    expect(poDateRange('mtd', t)).toEqual({ from: '2026-12-01', to: t })
    expect(poDateRange('30', t)).toEqual({ from: '2026-11-29', to: t })
    expect(poDateRange('fy', t)).toEqual({ from: '2026-04-01', to: t })
    expect(poDateRange('lastfy', t)).toEqual({ from: '2025-04-01', to: '2026-03-31' })
    expect(poDateRange('fy', '2027-02-10')).toEqual({ from: '2026-04-01', to: '2027-02-10' })
  })
  it('custom: open ends allowed, reversed dates swapped, empty = no filter', () => {
    expect(poDateRange('custom', t, { from: '', to: '' })).toBe(null)
    expect(poDateRange('custom', t, { from: '2026-11-01', to: '' })).toEqual({ from: '2026-11-01', to: null })
    expect(poDateRange('custom', t, { from: '2026-11-30', to: '2026-10-01' })).toEqual({ from: '2026-10-01', to: '2026-11-30' })
  })
  it('inPoRange: inclusive, undated rows drop out only when a range is set', () => {
    expect(inPoRange('2026-12-01', { from: '2026-12-01', to: '2026-12-01' })).toBe(true)
    expect(inPoRange(null, { from: '2026-12-01' })).toBe(false)
    expect(inPoRange(null, null)).toBe(true)
  })
})

describe('useIncomingView with a PO date range', () => {
  const lineCols = ['po', 'sku', 'vendor', 'sourceType', 'facility', 'unit', 'ordered', 'received', 'pending', 'grns', 'raised', 'eta', 'lastGrn', 'copies', 'openCopies', 'overdueDays', 'status']
  const data = {
    today: '2026-12-24', statuses: [], skus: {}, lineCols,
    lines: [
      ['PO-1', 'A', 'V1', 'Domestic', 'F1', 'pieces', 500, 0, 500, 0, '2026-12-01', '2026-12-30', null, 1, 1, 0, 'due30'],
      ['PO-2', 'B', 'V2', 'Import', 'F2', 'pieces', 300, 100, 200, 1, '2026-10-01', '2026-11-01', '2026-12-20', 1, 1, 53, 'arriving'],
      ['PO-3', 'A', 'V2', 'Import', 'F2', 'pieces', 80, 0, 80, 0, '2026-09-01', '2026-10-01', null, 1, 1, 84, 'stale'],
    ],
    bookedCols: ['d', 'facility', 'sourceType', 'pos', 'lines', 'pcs', 'unclear'],
    booked: [['2026-09-01', 'F2', 'Import', 1, 1, 80, 0], ['2026-10-01', 'F2', 'Import', 1, 1, 300, 0], ['2026-12-01', 'F1', 'Domestic', 1, 1, 500, 0]],
  }
  const run = range => {
    let out
    const Probe = () => { out = useIncomingView({ data, invData: null, source: 'all', q: '', vendor: null, range }); return null }
    renderToString(h(Probe))
    return out
  }
  it('no range = everything', () => {
    const v = run(null)
    expect(v.lines.length).toBe(3); expect(v.booked.length).toBe(3); expect(v.kpi.pending).toBe(780)
  })
  it('Oct–Nov range keeps only PO-2 and its booking; vendor pendency follows; MTD booked unchanged', () => {
    const v = run({ from: '2026-10-01', to: '2026-11-30' })
    expect(v.lines.map(l => l.po)).toEqual(['PO-2'])
    expect(v.booked.map(r => r.d)).toEqual(['2026-10-01'])
    expect(v.kpi.pending).toBe(200)
    expect(v.vendorRows.map(r => r.vendor)).toEqual(['V2'])
    expect(v.kpi.mtd.pos).toBe(1) // December booking still counted in "this month"
  })
})
