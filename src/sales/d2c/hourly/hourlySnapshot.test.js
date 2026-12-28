import { describe, it, expect } from 'vitest'
import { rowsForSub, hourlySnapshotSQL, shapeHourly } from '../../../../api/_d2cHourly.js'

// Two stores, today + yesterday; one cancelled COD order; a SKU in two groups.
const line = (sku, units, value, orders, extra = {}) => ({ sku, title: `${sku} title`, family: `${sku} family`, variant: null, units, value, orders, ...extra })
const SNAP = {
  cutoff: { value: '2026-12-28T09:15:00Z' },
  grps: [
    { pfx: 'MyFrido', day: 'cur', w: 'cur', hr: 10, payment_type: 'Prepaid', source: 'facebook', cancelled: false, orders: 3, rev: 3000, units: 4, latest: { value: '2026-12-28T05:00:00Z' }, lines: [line('A', 3, 2400, 2), line('B', 1, 600, 1)] },
    { pfx: 'MyFrido', day: 'cur', w: 'cur', hr: 10, payment_type: 'COD', source: 'facebook', cancelled: true, orders: 1, rev: 500, units: 1, latest: { value: '2026-12-28T05:10:00Z' }, lines: [line('A', 1, 500, 1)] },
    { pfx: 'Mobility', day: 'cur', w: 'cur', hr: 14, payment_type: 'Prepaid', source: '~web', cancelled: false, orders: 1, rev: 40000, units: 1, latest: { value: '2026-12-28T09:15:00Z' }, lines: [line('W', 1, 40000, 1)] },
    { pfx: 'MyFrido', day: 'prev', w: 'cmp', hr: 10, payment_type: 'Prepaid', source: 'facebook', cancelled: false, orders: 2, rev: 1800, units: 2, latest: { value: '2026-12-27T05:00:00Z' }, lines: [line('A', 2, 1800, 2)] },
    { pfx: 'MyFrido', day: 'prev', w: 'rest', hr: 20, payment_type: 'Prepaid', source: 'google', cancelled: false, orders: 1, rev: 900, units: 1, latest: { value: '2026-12-27T15:00:00Z' }, lines: [line('A', 1, 900, 1, { family: 'A family (old name)' })] },
  ],
}

describe('rowsForSub (one snapshot → the six old query results)', () => {
  it('Overall adds both stores; hourly keeps day and hour', () => {
    const r = rowsForSub(SNAP, '')
    const h10 = r.hourly.find(x => x.day === 'cur' && x.hr === 10)
    expect(h10).toEqual({ day: 'cur', hr: 10, orders: 4, rev: 3500, c_orders: 1, c_rev: 500, units: 5 })
    expect(r.hourly.find(x => x.day === 'cur' && x.hr === 14).rev).toBe(40000)
    expect(r.meta[0]).toEqual({ cutoff: '2026-12-28T09:15:00Z', latest: '2026-12-28T09:15:00Z', cur_orders: 5 })
  })
  it('a store tab only sees its own orders', () => {
    const r = rowsForSub(SNAP, 'MyFrido')
    expect(r.hourly.some(x => x.hr === 14)).toBe(false)
    expect(r.meta[0].latest).toBe('2026-12-28T05:10:00Z')
    expect(r.meta[0].cutoff).toBe('2026-12-28T09:15:00Z') // the cutoff is the sync time, the same for every tab
  })
  it('payment, sources and products are split by window (cur / cmp / rest)', () => {
    const r = rowsForSub(SNAP, 'MyFrido')
    expect(r.payment.find(x => x.w === 'cur' && x.payment_type === 'COD')).toMatchObject({ orders: 1, c_orders: 1, c_rev: 500 })
    expect(r.sources.find(x => x.w === 'cmp' && x.source === 'facebook')).toEqual({ w: 'cmp', source: 'facebook', orders: 2, rev: 1800 })
    expect(r.products.find(x => x.w === 'cur' && x.sku === 'A')).toMatchObject({ units: 4, value: 2900, orders: 3 })
  })
  it('product hours cover today\'s top SKUs for both days', () => {
    const r = rowsForSub(SNAP, '')
    expect(r.product_hours.find(x => x.sku === 'A' && x.day === 'prev' && x.hr === 20)).toEqual({ day: 'prev', hr: 20, sku: 'A', units: 1, value: 900 })
  })
  it('a SKU sold under two names always takes the same one', () => {
    const a = rowsForSub(SNAP, 'MyFrido').products.filter(x => x.sku === 'A')
    const b = rowsForSub({ ...SNAP, grps: [...SNAP.grps].reverse() }, 'MyFrido').products.filter(x => x.sku === 'A')
    expect(a.map(x => x.family).sort()).toEqual(b.map(x => x.family).sort())
  })
  it('shapeHourly reads the rows as before', () => {
    const d = shapeHourly({ date: '2026-12-28', sub: '', isToday: true }, rowsForSub(SNAP, ''))
    expect(d.totals.cur).toMatchObject({ orders: 5, rev: 43500, cOrders: 1 })
    expect(d.totals.cmp).toMatchObject({ orders: 2, rev: 1800 })
    expect(d.totals.prevFull).toMatchObject({ orders: 3, rev: 2700 })
  })
  it('an empty day still gives a cutoff and no rows', () => {
    const r = rowsForSub({ cutoff: '2026-12-28T00:00:00Z', grps: [] }, 'Mobility')
    expect(r.hourly).toEqual([])
    expect(r.meta[0]).toEqual({ cutoff: '2026-12-28T00:00:00Z', latest: null, cur_orders: 0 })
  })
  it('one query reads the store tables for all tabs (no @sub parameter)', () => {
    const q = hourlySnapshotSQL()
    expect(q).not.toMatch(/@sub/)
    expect(q.match(/Frido_Dev_Shopify_orders_partitioned/g)).toHaveLength(2) // orders + the created_at-only cutoff read
  })
})
