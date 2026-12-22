import { describe, it, expect } from 'vitest'
import { accountRows, brandGroups } from '../courierGroup.js'
import { enrichRow, groupTable } from './brandTable.js'
import { scoreRows } from '../mobile/perfMobileData.js'
import { readFileSync } from 'node:fs'

const r = (account, courier_group, o) => ({ account, courier_group, total: 0, delivered: 0, rto: 0, d1: 0, ofd_total: 0, cancelled: 0, ...o })
const src = { byAccount: [
  r('Bluedart_b2c', 'Bluedart', { total: 800, delivered: 640, rto: 80, d1: 500, ofd_total: 700 }),
  r('Bludart_Air', 'Bluedart', { total: 200, delivered: 190, rto: 5, d1: 150, ofd_total: 190 }),
  r('Delhivery NDD', 'Delhivery NDD', { total: 300, delivered: 250, rto: 20, d1: 200, ofd_total: 280 }),
] }

describe('export / View all table', () => {
  const g = brandGroups(accountRows(src), 'all'), row = x => enrichRow(x, g.total.total)
  it('has both levels, a Level column and a Total row', () => {
    const t = groupTable(g, row, x => x, 'export')
    expect(t.headers.slice(0, 3)).toEqual(['Level', 'Courier', 'Service type'])
    expect(t.rows.map(x => x[0])).toEqual(['Brand', 'Account', 'Account', 'Brand', 'Account', 'Total'])
    expect(t.rows.at(-1)[t.headers.indexOf('Total')]).toBe(1300)
  })
  it('brand rate is the pooled rate', () => {
    const t = groupTable(g, row, x => x, 'export'), i = t.headers.indexOf('RTO %')
    expect(t.rows[0][i]).toBeCloseTo(8.5, 5)   // (80 + 5) / 1000, not the mean of 10% and 2.5%
  })
  it('with a View-by drill the export lists the drill rows (zone) under each brand instead of the accounts', () => {
    const drill = { level: 'Zone', rowsOf: b => [{ _label: 'Zone A', total: b.row.total / 2 }, { _label: 'Zone B', total: b.row.total / 2 }] }
    const t = groupTable(g, row, x => x, 'export', false, drill)
    expect(t.rows.map(x => x[0])).toEqual(['Brand', 'Zone', 'Zone', 'Brand', 'Zone', 'Zone', 'Total'])
    expect(t.rows[1][1]).toBe('Bluedart \u203a Zone A')
  })
  it('modal order keeps the name first and formats like the table', () => {
    const t = groupTable(g, row, x => x, 'modal')
    expect(t.headers.slice(0, 3)).toEqual(['Courier', 'Service type', 'Level'])
    expect(t.rows[0][t.headers.indexOf('Total')]).toBe('1,000')
  })
})

describe('phone scorecard rows', () => {
  it('brand rows hold their accounts and add up', () => {
    const { rows, total } = scoreRows('courier', null, src, { svc: 'all' })
    expect(rows.map(x => x._name)).toEqual(['Bluedart', 'Delhivery'])
    expect(rows[0]._accounts).toHaveLength(2)
    expect(rows[0].total).toBe(rows[0]._accounts.reduce((s, a) => s + a.total, 0))
    expect(total.total).toBe(1300)
    expect(scoreRows('courier', null, src, { svc: 'SDD/NDD' }).rows.map(x => [x._name, x.total])).toEqual([['Delhivery', 300], ['Bluedart', 200]])
  })
})

// Cross-check on the cached payload (courier-group level; the cached file has no account level): All = Standard + SDD/NDD, brand total = sum of its groups
describe('cached payload cross-check', () => {
  const j = JSON.parse(readFileSync('public/logistics-data-forward.json', 'utf8')).current
  const all = brandGroups(accountRows(j), 'all'), s = brandGroups(accountRows(j), 'Standard'), d = brandGroups(accountRows(j), 'SDD/NDD')
  it.each(['total', 'delivered', 'rto', 'd1', 'ofd_total', 'cancelled', 'rasr_num'])('All = Standard + SDD/NDD for %s', k => expect(all.total[k]).toBe(s.total[k] + d.total[k]))
  it('All equals the plain sum of byCourier', () => expect(all.total.total).toBe(j.byCourier.reduce((x, c) => x + c.total, 0)))
})

import { sumRows as _sumRows } from '../courierGroup.js'
import { enrichRow as _enrich, groupTable as _gt } from './brandTable.js'
describe('SDD/NDD delivered same day / next day', () => {
  const a = { total: 100, delivered: 80, delivered_same_day: 40, delivered_next_day: 24 }
  const b = { total: 50, delivered: 20, delivered_same_day: 2, delivered_next_day: 10 }
  it('brand = summed counts, rate over delivered (not the mean of the two rates)', () => {
    const s = _sumRows([a, b]); expect(s.delivered_same_day).toBe(42); expect(s.delivered_next_day).toBe(34)
    const e = _enrich(s, 150); expect(e._sameDayPct).toBe(42); expect(e._nextDayPct).toBe(34)
    expect(_enrich(a, 150)._sameDayPct).toBe(50)
  })
  it('no delivered -> null; export gains two columns only with sdd', () => {
    expect(_enrich({ total: 5, delivered: 0 }, 5)._sameDayPct).toBe(null)
    const g = { brands: [{ brand: 'X', row: a, accounts: [{ ...a, _label: 'x1', _service: 'sdd_ndd' }] }], total: a }
    const base = _gt(g, r => _enrich(r, 100), t => t).headers.length
    expect(_gt(g, r => _enrich(r, 100), t => t, 'export', true).headers.length).toBe(base + 2)
  })
})
