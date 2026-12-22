import { describe, it, expect } from 'vitest'
import { accountRows, brandGroups, sumRows, flattenForExport, ADDITIVE } from './courierGroup.js'

const row = (account, group, o) => ({ account, courier_group: group, total: 0, delivered: 0, rto: 0, d1: 0, ofd_total: 0, cancelled: 0, avg_pickup_days: null, ...o })
const payload = {
  byAccount: [
    row('Bluedart_b2c', 'Bluedart', { total: 600, delivered: 480, rto: 60, d1: 400, ofd_total: 500, avg_pickup_days: 1 }),
    row('Bludart_Air', 'Bluedart', { total: 100, delivered: 90, rto: 5, d1: 80, ofd_total: 95, avg_pickup_days: 0.5 }),
    row('Bludart__Air_Etail_COD', 'Bluedart', { total: 50, delivered: 40, rto: 8, d1: 30, ofd_total: 45, avg_pickup_days: 2 }),
    row('Delhivery NDD', 'Delhivery NDD', { total: 200, delivered: 150, rto: 30, d1: 100, ofd_total: 180 }),
    row('Delhivery_heavy', 'Delhivery', { total: 40, delivered: 30, rto: 4, d1: 20, ofd_total: 35 }),
    row('Elasticrun_sdd&ndd', 'ElasticRun', { total: 300, delivered: 250, rto: 20, d1: 200, ofd_total: 280 }),
    row('Safeexpress_heavy', 'Safexpress', { total: 10, delivered: 9, rto: 0, d1: 9, ofd_total: 10 }),
  ],
}
const tot = (g, k) => g.brands.reduce((s, b) => s + b.row[k], 0)

describe('brand grouping', () => {
  const rows = accountRows(payload)
  const all = brandGroups(rows, 'all')
  it('Delhivery and Delhivery NDD merge under one brand; brands sort by volume', () => {
    expect(all.brands.map(b => b.brand)).toEqual(['Bluedart', 'ElasticRun', 'Delhivery', 'Safexpress'])
    expect(all.brands.find(b => b.brand === 'Delhivery').accounts).toHaveLength(2)
  })
  it('brand total equals the sum of its accounts', () => {
    for (const b of all.brands) for (const k of ADDITIVE) expect(b.row[k]).toBe(b.accounts.reduce((s, a) => s + (a[k] || 0), 0))
  })
  it('All = Standard + SDD/NDD for every additive metric', () => {
    const s = brandGroups(rows, 'Standard'), d = brandGroups(rows, 'SDD/NDD')
    for (const k of ADDITIVE) expect(all.total[k]).toBe(s.total[k] + d.total[k])
  })
  it('toggle keeps only matching accounts, Bluedart Air under SDD/NDD', () => {
    const d = brandGroups(rows, 'SDD/NDD')
    expect(d.brands.find(b => b.brand === 'Bluedart').accounts.map(a => a.account).sort()).toEqual(['Bludart_Air', 'Bludart__Air_Etail_COD'])
    expect(d.brands.map(b => b.brand)).not.toContain('Safexpress')
    expect(brandGroups(rows, 'Standard').brands.find(b => b.brand === 'Bluedart').accounts.map(a => a.account)).toEqual(['Bluedart_b2c'])
  })
  it('day averages are weighted by shipments, never a mean of means', () => {
    const b = all.brands[0].row
    expect(b.avg_pickup_days).toBeCloseTo((600 * 1 + 100 * 0.5 + 50 * 2) / 750, 10)
  })
  it('rates on a brand come from summed counts', () => {
    const b = all.brands[0].row
    expect(b.rto / b.total).toBeCloseTo(73 / 750, 10)
    expect(b.d1 / b.ofd_total).toBeCloseTo(510 / 640, 10)
  })
  it('falls back to courier groups when the payload has no account level', () => {
    const g = brandGroups(accountRows({ byCourier: [row('x', 'Delhivery', { total: 5 }), row('x', 'Delhivery NDD', { total: 3 }), row('x', 'Bluedart', { total: 9 })] }), 'all')
    expect(g.brands.map(b => [b.brand, b.row.total])).toEqual([['Bluedart', 9], ['Delhivery', 8]])
    expect(brandGroups(accountRows({ byCourier: [row('x', 'Delhivery NDD', { total: 3 }), row('x', 'Bluedart', { total: 9 })] }), 'SDD/NDD').brands.map(b => b.brand)).toEqual(['Delhivery'])
  })
  it('export has both levels and a Level column', () => {
    const f = flattenForExport(all)
    expect(f.filter(r => r.Level === 'Brand')).toHaveLength(4)
    expect(f.filter(r => r.Level === 'Account')).toHaveLength(7)
    expect(f.at(-1).Level).toBe('Total')
    expect(f.at(-1).total).toBe(tot(all, 'total'))
  })
  it('sumRows of nothing is zeros and null averages', () => { const s = sumRows([]); expect(s.total).toBe(0); expect(s.avg_pickup_days).toBeNull() })
})
