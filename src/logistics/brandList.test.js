import { describe, it, expect } from 'vitest'
import { mergeRows, groupByBrand, periodBrands, periodTable, ndrMerge, TAT_KEYS, openAll, allOpen } from './brandList.js'
import fs from 'fs'

const rows = [
  { courier_group: 'Delhivery', total: 800, delivered: 700, rto: 60, avg_x: 2 },
  { courier_group: 'Delhivery NDD', total: 200, delivered: 150, rto: 40, avg_x: 4 },
  { courier_group: 'Bluedart', total: 500, delivered: 450, rto: 25, avg_x: 3 },
]
describe('brand grouping of the other courier lists', () => {
  it('sums counts, weights averages', () => {
    const m = mergeRows(rows.slice(0, 2), { avg: { avg_x: 'total' } })
    expect(m.total).toBe(1000); expect(m.rto).toBe(100); expect(m.avg_x).toBeCloseTo((2 * 800 + 4 * 200) / 1000)
  })
  it('Delhivery + Delhivery NDD group under Delhivery; one-account brands are not expandable; brand total = sum of accounts', () => {
    const g = groupByBrand(rows)
    expect(g.map(b => b.brand)).toEqual(['Delhivery', 'Bluedart'])
    const d = g[0]; expect(d.many).toBe(true); expect(d.accounts.map(a => a._label)).toEqual(['Delhivery', 'Delhivery NDD'])
    expect(d.row.total).toBe(d.accounts.reduce((s, a) => s + a.total, 0))
    expect(g[1].many).toBe(false)
    const grand = g.reduce((s, b) => s + b.row.total, 0); expect(grand).toBe(rows.reduce((s, r) => s + r.total, 0))
    // rate from summed counts (not the mean of 7.5% and 20%)
    expect(+((d.row.rto / d.row.total) * 100).toFixed(1)).toBe(10)
  })
  it('open / close all', () => {
    const g = groupByBrand(rows); const o = openAll(g)
    expect(o).toEqual({ Delhivery: true }); expect(allOpen(g, o)).toBe(true); expect(allOpen(g, {})).toBe(false)
  })
  it('NDR merge is weighted by NDR counts', () => {
    const m = ndrMerge([{ ndr_count: 10, ndr_del: 5, avg_att: 2, avg_intransit_days: 4, avg_o2d: 6 }, { ndr_count: 30, ndr_del: 15, avg_att: 3, avg_intransit_days: 8, avg_o2d: 10 }])
    expect(m.ndr_count).toBe(40); expect(m.avg_att).toBe(2.75); expect(m.avg_intransit_days).toBe(7); expect(m.avg_o2d).toBe(9)
  })
  it('period tables: brand cell = sum of its accounts for the period; grand = all', () => {
    const pr = [
      { courier_group: 'Delhivery', period_label: '01 Dec', total: 10, delivered: 8, rto: 1 },
      { courier_group: 'Delhivery NDD', period_label: '01 Dec', total: 5, delivered: 4, rto: 1 },
      { courier_group: 'Bluedart', period_label: '01 Dec', total: 20, delivered: 18, rto: 2 },
      { courier_group: 'Bluedart', period_label: '02 Dec', total: 7, delivered: 7, rto: 0 },
    ]
    const pb = periodBrands(pr, 'period_label')
    expect(pb.periods).toEqual(['01 Dec', '02 Dec'])
    const d = pb.brands.find(b => b.brand === 'Delhivery'); expect(d.cells['01 Dec'].total).toBe(15); expect(d.cells['02 Dec']).toBe(null)
    expect(pb.grand['01 Dec'].total).toBe(35)
    const t = periodTable(pb); expect(t.headers.slice(0, 2)).toEqual(['Level', 'Courier']); expect(t.rows.at(-1)[0]).toBe('Total')
    expect(t.rows.filter(r => r[0] === 'Brand').length).toBe(2); expect(t.rows.filter(r => r[0] === 'Account').length).toBe(3)
  })
  it('cached payload: every list brand total equals its courier-group total (All view)', () => {
    const p = JSON.parse(fs.readFileSync('public/logistics-data-forward.json', 'utf8'))
    for (const [key, name, weight] of [['tatByCourier', 'courier_group', 'total'], ['rtoAgeing', 'courier_group', 'total_rto'], ['byCourierMonth', 'courier_group', 'total']]) {
      const src = p[key] || []; if (!src.length) continue
      const g = groupByBrand(src.filter(r => key !== 'byCourierMonth' || r.month_label === src[0].month_label), { nameOf: r => r[name], weight: r => r[weight] })
      const sum = k => g.reduce((s, b) => s + (b.row[k] || 0), 0)
      const flat = src.filter(r => key !== 'byCourierMonth' || r.month_label === src[0].month_label).reduce((s, r) => s + (r[weight] || 0), 0)
      expect(sum(weight)).toBe(flat)
      g.forEach(b => expect(b.row[weight]).toBe(b.accounts.reduce((s, a) => s + (a[weight] || 0), 0)))
    }
    expect(TAT_KEYS.length).toBe(18)
  })
})

describe('account-level rows (API twins)', () => {
  const rows = [
    { courier_group: 'Bluedart', account: 'Bluedart_b2c', total: 100, delivered: 90, period_label: 'W1' },
    { courier_group: 'Bluedart', account: 'Bludart_Air', total: 40, delivered: 38, period_label: 'W1' },
    { courier_group: 'Delhivery', account: 'Delhivery_heavy', total: 10, delivered: 9, period_label: 'W1' },
  ]
  it('groupByBrand splits Bluedart Air from Bluedart B2C and adds them up in the brand row', () => {
    const g = groupByBrand(rows)
    const b = g.find(x => x.brand === 'Bluedart')
    expect(b.row.total).toBe(140)
    expect(b.accounts.map(a => a._label).sort()).toEqual(['Bluedart Air', 'Bluedart B2C'])
    expect(b.many).toBe(true)
  })
  it('periodBrands does the same for the period tables', () => {
    const pb = periodBrands(rows, 'period_label')
    const b = pb.brands.find(x => x.brand === 'Bluedart')
    expect(b.accounts.map(a => a.name).sort()).toEqual(['Bluedart Air', 'Bluedart B2C'])
    expect(b.cells.W1.total).toBe(140)
  })
  it('rows without account keep the courier-group behaviour', () => {
    const g = groupByBrand([{ courier_group: 'Delhivery NDD', total: 5 }, { courier_group: 'Delhivery', total: 7 }])
    expect(g).toHaveLength(1); expect(g[0].row.total).toBe(12)
  })
})
