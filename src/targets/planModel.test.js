import { describe, it, expect } from 'vitest'
import { buildPlan, statusOf } from './planModel.js'
import { targetAccess } from './targetAccess.js'

const T = { months: { '2027-01': 3.1e8, '2027-02': 2.8e8 } }
const dayStr = i => `2027-01-${String(i).padStart(2, '0')}`
const mkMonth = n => ({
  dailyArr: Array.from({ length: n }, (_, i) => ({ date: dayStr(i + 1), Amazon: 4e6, Shopify: 3e6, Blinkit: 1e6 })),
  chMap: { Amazon: { rev: 4e6 * n, netRev: 3e6 * n }, Shopify: { rev: 3e6 * n, netRev: 2.4e6 * n }, Blinkit: { rev: 1e6 * n, netRev: 8e5 * n } },
  netRevenueCalc: 6.2e6 * n, totalRev: 8e6 * n,
  skuRows: [
    { sku: 'A', channel: 'Amazon', category: 'Orthotics', subCategory: 'Heel', units: 100 * n, exc_rev: 4e6 * n },
    { sku: 'B', channel: 'Shopify', category: 'Mobility', subCategory: 'Cap', units: 80 * n, exc_rev: 3e6 * n },
    { sku: 'S', channel: 'Amazon', category: 'Spare covers', subCategory: 'Spare covers', units: 50, exc_rev: 5e4 },
  ],
})
const last = mkMonth(31)
const d90 = { chMap: { Amazon: { netRev: 5e8 }, Shopify: { netRev: 3e8 }, Blinkit: { netRev: 2e8 } } }
const inv = [
  { sku: 'A', category: 'Orthotics', subCategory: 'Heel', rtdInvt: 20000, avgSale: 100, doi: 200, totalInvt: 20000 },
  { sku: 'B', category: 'Mobility', subCategory: 'Cap', rtdInvt: 40, avgSale: 80, doi: 0.5, totalInvt: 40, rawInvt: 2000, rawBlockedInvt: 0 },
  { sku: 'S', category: 'Spare covers', subCategory: 'Spare covers', rtdInvt: 900, avgSale: 5, doi: 180, totalInvt: 900 },
]
const admin = targetAccess({ isAdmin: true })
const run = (o = {}) => buildPlan({ ym: '2027-01', today: '2027-01-14', targets: T, access: admin, month: { ...mkMonth(13), mtdEnd: '2027-01-13' }, last, d90, invSkus: inv, ...o })

describe('buildPlan', () => {
  it('running month: projection, status, daily rows, bridge adds up', () => {
    const p = run()
    expect(p.closed).toBe(false); expect(p.daily).toHaveLength(13); expect(p.proj.k).toBe(13)
    expect(p.status).toBe(statusOf(p.proj.pct)); expect(p.levers.length).toBeGreaterThan(0)
    const b = p.bridge, sum = b.steps.filter(s => s.kind === 'lever' || s.kind === 'other').reduce((a, s) => a + s.value, 0)
    expect(p.proj.projected + sum + b.open).toBeCloseTo(3.1e8, -2)
    expect(p.stock).not.toBeNull(); expect(p.stock.notForSaleUnits).toBe(900)
    expect(JSON.stringify(p.levers)).not.toContain('"S"')
  })
  it('closed month: actual, no levers/bridge, held-back and next target', () => {
    const p = run({ today: '2027-02-10', month: mkMonth(31) })
    expect(p.closed).toBe(true); expect(p.levers).toEqual([]); expect(p.bridge).toBeNull()
    expect(p.daily).toHaveLength(31); expect(p.heldBack.channels.length).toBeGreaterThan(0); expect(p.nextTarget).toBe(2.8e8)
  })
  it('Amazon-only user: only Amazon rows and products, hidden lever value merges into the grey bar', () => {
    const a = targetAccess({ isAdmin: false, tabs: ['overview', 'overview:sales', 'overview:targets', 'sales:amazon'] })
    const p = run({ access: a }), full = run()
    expect(p.channels.map(c => c.id)).toEqual(['amazon'])
    expect(p.products.every(x => x.sku === 'A')).toBe(true)
    expect(p.levers.every(l => !l.needs || a[l.needs])).toBe(true)
    expect(p.proj.projected).toBeCloseTo(full.proj.projected, 0)
    const b = p.bridge; expect(p.proj.projected + b.steps.filter(s => s.kind === 'lever' || s.kind === 'other').reduce((x, s) => x + s.value, 0) + b.open).toBeCloseTo(3.1e8, -2)
  })
  it('no inventory access: stock hidden and stock levers merge into the grey bar', () => {
    const a = { ...admin, inventory: false }
    const p = run({ access: a })
    expect(p.stock).toBeNull(); expect(p.levers.find(l => l.id === 'unblock')).toBeUndefined(); expect(p.otherValue).toBeGreaterThanOrEqual(0)
    expect(p.hiddenCount).toBeGreaterThan(0)
  })
  it('no target for the month: no plan', () => expect(run({ ym: '2027-05' })).toBeNull())
})
describe('statusOf', () => it('thresholds', () => { expect(statusOf(100)).toBe('ahead'); expect(statusOf(98)).toBe('ontrack'); expect(statusOf(90)).toBe('behind'); expect(statusOf(null)).toBeNull() }))
