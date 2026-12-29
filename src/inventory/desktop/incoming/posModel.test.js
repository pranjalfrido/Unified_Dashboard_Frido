import { describe, it, expect } from 'vitest'
import { warehouseName, filterLines, statusTotals, closeOut, vendorTable, arrivingGroups, sourceShift, posInsights, warehouseRows, warehouseTakeaway, fillTone } from './posModel.js'

const L = (po, sku, status, pending, extra = {}) => ({ po, sku, status, pending, ordered: pending + (extra.received || 0), received: 0, vendor: 'V1', sourceType: 'Domestic', facility: 'W1', raised: '2026-12-01', unit: 'confirmed', ...extra })
const fmt = { n: String, pct: f => `${Math.round(f * 100)}%`, short: String, day: d => d }

describe('warehouseName', () => {
  it('maps known names and tidies the rest without touching the source', () => {
    expect(warehouseName('Frido_Manufaturing')).toBe('Frido Manufacturing')
    expect(warehouseName('myfrido-Talawade')).toBe('Talawade')
    expect(warehouseName('Bangalore-Hulimavu-DS')).toBe('Bangalore Hulimavu DS')
    expect(warehouseName(null)).toBe('Unknown')
  })
})

describe('filters and totals', () => {
  const lines = [L('A', 's1', 'due30', 100), L('A', 's2', 'stale', 50), L('B', 's1', 'later', 30, { sourceType: 'Import', facility: 'W2' }),
    L('C', 's3', 'noeta', 0, { unit: 'unclear', pending: null }), L('D', 's1', 'full', 0, { received: 10 })]
  it('filters by source, warehouse, status and PO date', () => {
    expect(filterLines(lines, { sources: ['Import'] }).map(l => l.po)).toEqual(['B'])
    expect(filterLines(lines, { warehouses: ['W2'] }).map(l => l.po)).toEqual(['B'])
    expect(filterLines(lines, { status: 'stale' }).map(l => l.sku)).toEqual(['s2'])
    expect(filterLines(lines, { range: { from: '2026-12-02', to: null } })).toEqual([])
  })
  it('status pieces add up to pending; unit-unclear lines carry no pieces', () => {
    const t = statusTotals(lines)
    expect(t.pending).toBe(180)
    expect(t.due30 + t.later + t.arriving + t.stale + t.noeta).toBe(t.pending)
    expect(t.openLines).toBe(4)
    expect(t.openPos).toBe(3)
    expect(t.unclear).toBe(1)
    expect(t.overdue).toBe(50)
  })
})

describe('closeOut (all lines received in full)', () => {
  it('counts a PO only when every line is full', () => {
    const c = closeOut([L('A', 's1', 'full', 0), L('A', 's2', 'due30', 5), L('B', 's1', 'full', 0), L('B', 's2', 'full', 0, { vendor: 'V1' })])
    expect(c.pos).toBe(1)
    expect(c.lines).toBe(2)
    expect(c.byVendor.get('V1')).toBe(1)
  })
})

describe('vendorTable tags', () => {
  it('tags the big stale vendor and the likely-just-open one', () => {
    const lines = [L('A', 's1', 'stale', 900, { vendor: 'Big' }), L('B', 's1', 'stale', 100, { vendor: 'Small' }), L('B', 's2', 'due30', 400, { vendor: 'Small' })]
    const rows = vendorTable(lines, { Big: { fill: 0.99 }, Small: { fill: 0.5 } }, closeOut(lines))
    const big = rows.find(r => r.vendor === 'Big'), small = rows.find(r => r.vendor === 'Small')
    expect(big.staleTag).toBe(true)
    expect(big.likelyOpen).toBe(true)
    expect(small.staleTag).toBe(false)
    expect(small.likelyOpen).toBe(false)
    expect(fillTone(0.99)).toBe('good'); expect(fillTone(0.5)).toBe('watch'); expect(fillTone(0.1)).toBe('bad'); expect(fillTone(null)).toBe('')
  })
})

describe('arrivingGroups', () => {
  it('groups by PO, soonest first, flags out-of-stock SKUs and near-complete POs', () => {
    const g = arrivingGroups([
      { ...L('P2', 'a', 'later', 10), eta: '2027-02-01', stock: 5 },
      { ...L('P1', 'a', 'due30', 5, { received: 95 }), eta: '2027-01-05', stock: 0 },
      { ...L('P1', 'b', 'due30', 0, { unit: 'unclear', pending: null, ordered: null }), eta: '2027-01-03', stock: 3 },
    ], '2026-12-28')
    expect(g.map(x => x.po)).toEqual(['P1', 'P2'])
    expect(g[0].eta).toBe('2027-01-03')
    expect(g[0].oos).toBe(1)
    expect(g[0].ordered).toBe(100)
    expect(g[0].canClose).toBe(true)
    expect(g[1].canClose).toBe(false)
  })
})

describe('sourceShift', () => {
  const b = (d, sourceType, pos) => ({ d, sourceType, pos })
  it('reports the source whose share moved most, last FY vs this FY', () => {
    const s = sourceShift([b('2025-06-01', 'Domestic', 80), b('2025-06-01', 'Inhouse', 20), b('2026-06-01', 'Domestic', 50), b('2026-06-01', 'Inhouse', 50)], '2026-12-28')
    expect(Math.abs(s.moves[0].pts)).toBeCloseTo(30)
    expect(s.moves.length).toBe(2)
  })
  it('stays hidden with one source or no last-year data', () => {
    expect(sourceShift([b('2025-06-01', 'Domestic', 8), b('2026-06-01', 'Domestic', 5)], '2026-12-28')).toBeNull()
    expect(sourceShift([b('2026-06-01', 'Domestic', 5), b('2026-06-01', 'Inhouse', 5)], '2026-12-28')).toBeNull()
  })
})

describe('posInsights', () => {
  const vendors = [{ vendor: 'Big', pending: 600, stale: 400, due30: 50, fill: 1, likelyOpen: true }, { vendor: 'B', pending: 400, stale: 0, due30: 150, fill: null }]
  const arrivals = [{ key: 'overdue', overdue: true, pcs: 400, lines: 3 }, { key: '2026-12-28', pcs: 50, lines: 2 }, { key: '2027-01-04', pcs: 150, lines: 4 }, { key: 'later', pcs: 9, lines: 1 }]
  it('fires every rule on matching data', () => {
    const ids = posInsights({ totals: { pending: 1000, overdue: 400, stale: 400 }, vendors, arrivals, pace: { mtd: { pos: 5 }, prev: { pos: 4 }, pct: 25 }, close: { pos: 2, lines: 3 }, shift: { moves: [{ source: 'Inhouse', from: 0.1, to: 0.4 }] }, fmt }).map(x => x.id)
    expect(ids).toEqual(['overdue', 'vendor', 'week', 'pace', 'close', 'shift'])
  })
  it('hides boxes whose rule does not fire (a source with nothing overdue)', () => {
    const out = posInsights({ totals: { pending: 1000, overdue: 0, stale: 0 }, vendors: [{ vendor: 'A', pending: 300, stale: 0, due30: 0, fill: 0.5 }, { vendor: 'B', pending: 700 * 0.5, stale: 0, due30: 0, fill: 0.5 }], arrivals: [{ key: 'overdue', overdue: true, pcs: 0, lines: 0 }], pace: { mtd: { pos: 0 }, prev: { pos: 0 } }, close: { pos: 0, lines: 0 }, shift: null, fmt })
    expect(out).toEqual([])
  })
  it('booking pace turns amber when bookings are down', () => {
    const out = posInsights({ totals: { pending: 0, overdue: 0, stale: 0 }, vendors: [], arrivals: [], pace: { mtd: { pos: 3 }, prev: { pos: 6 }, pct: -50 }, close: { pos: 0 }, shift: null, fmt })
    expect(out[0]).toMatchObject({ id: 'pace', tone: 'watch' })
  })
})

describe('warehouse rows', () => {
  it('adds display names, shares and the top / top-3 takeaway', () => {
    const w = warehouseRows([{ facility: 'Frido_Manufaturing', value: 50 }, { facility: 'W2', value: 30 }, { facility: 'W3', value: 10 }, { facility: 'Other (2)', value: 10, other: true }])
    expect(w.rows[0].name).toBe('Frido Manufacturing')
    expect(w.rows[0].share).toBeCloseTo(0.5)
    expect(warehouseTakeaway(w.rows)).toMatchObject({ top: 'Frido Manufacturing', n: 3 })
    expect(warehouseTakeaway(w.rows).top3Share).toBeCloseTo(0.9)
  })
})
