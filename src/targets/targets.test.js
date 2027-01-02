import { describe, it, expect } from 'vitest'
import { targetAccess, TARGET_GROUPS, groupOfChannel } from './targetAccess.js'
import { cardState, cardModel, groupDaily, groupShares, channelTargets, channelPlan, biggestGap, bridge, splitLevers, monthBounds } from './targetModel.js'
import { skuNet, pushLever, unblockLever, returnsLever, recoveryLever, buildLevers } from './leverModel.js'
import { isNonPushable, NON_PUSHABLE_CATEGORIES } from '../config/metricTargets.js'
import { PERMISSION_TREE, getAllLeafKeys, BULK_EXCLUDED_KEYS, RETIRED_KEYS } from '../permissionTree.js'

const T = { months: { '2027-01': 513052490.8, '2027-02': 518336931.5 } }
const days = (from, n, net = 1.5e7, gross = 2e7) => Array.from({ length: n }, (_, i) => ({ date: `${from.slice(0, 8)}${String(Number(from.slice(8)) + i).padStart(2, '0')}`, revenue: gross, netRevenue: net }))

describe('card states A–D', () => {
  it('A: month to date, month has a target', () => expect(cardState({ start: '2027-01-01', end: '2027-01-14', today: '2027-01-15', targets: T }).state).toBe('A'))
  it('B: a whole past month with a target', () => expect(cardState({ start: '2027-01-01', end: '2027-01-31', today: '2027-02-10', targets: T }).state).toBe('B'))
  it('C: part of a month', () => expect(cardState({ start: '2027-01-05', end: '2027-01-20', today: '2027-02-10', targets: T }).state).toBe('C'))
  it('D: no target for the month, several months, future, or nothing complete', () => {
    expect(cardState({ start: '2026-11-01', end: '2026-11-25', today: '2026-11-26', targets: T }).state).toBe('D')
    expect(cardState({ start: '2027-01-01', end: '2027-02-10', today: '2027-02-11', targets: T }).state).toBe('D')
    expect(cardState({ start: '2027-03-01', end: '2027-03-31', today: '2027-02-11', targets: T }).state).toBe('D')
    expect(cardState({ start: '2027-01-01', end: '2027-01-01', today: '2027-01-01', targets: T }).state).toBe('D')
    expect(cardState({ start: '2027-01-01', end: '2027-01-14', today: '2027-01-15', targets: null }).state).toBe('D')
  })
})
describe('proration and projection', () => {
  it('A projects the complete days at their run-rate and leaves today out', () => {
    const rows = [...days('2027-01-01', 13), { date: '2027-01-14', revenue: 5e6, netRevenue: 3e6 }] // 14 Jan is today: partial
    const m = cardModel({ start: '2027-01-01', end: '2027-01-14', today: '2027-01-14', targets: T, rows, netTotal: 13 * 1.5e7 + 3e6, grossTotal: 0 })
    expect(m.state).toBe('A'); expect(m.k).toBe(13); expect(m.sofar).toBeCloseTo(13 * 1.5e7, 0); expect(m.projected).toBeCloseTo(1.5e7 * 31, 0)
    expect(m.gap).toBeCloseTo(513052490.8 - 1.5e7 * 31, 0); expect(m.needPerDay).toBeCloseTo((513052490.8 - 13 * 1.5e7) / 18, 0)
  })
  it('B uses the actual month total, no projection', () => {
    const m = cardModel({ start: '2027-01-01', end: '2027-01-31', today: '2027-02-10', targets: T, rows: days('2027-01-01', 31, 1.7e7), netTotal: 31 * 1.7e7, grossTotal: 31 * 2e7 })
    expect(m.state).toBe('B'); expect(m.projected).toBeCloseTo(31 * 1.7e7, 0); expect(m.missedBy).toBeCloseTo(513052490.8 - 31 * 1.7e7, 0)
  })
  it('C spreads the target evenly over the selected complete days', () => {
    const m = cardModel({ start: '2027-01-05', end: '2027-01-20', today: '2027-02-10', targets: T, rows: days('2027-01-01', 31), netTotal: 16 * 1.5e7, grossTotal: 0 })
    expect(m.periodTarget).toBeCloseTo(513052490.8 * 16 / 31, 0); expect(m.days).toBe(16); expect(m.short).toBeCloseTo(m.periodTarget - 16 * 1.5e7, 0)
  })
  it('monthBounds', () => expect(monthBounds('2027-02').dim).toBe(28))
})
describe('channel split', () => {
  const chMap90 = { Amazon: { rev: 100, netRev: 40 }, Shopify: { rev: 100, netRev: 30 }, Blinkit: { rev: 40, netRev: 20 }, Zepto: { rev: 20, netRev: 10 }, EBO: { rev: 10, netRev: 0 } }
  it('shares add to 1 and quick commerce merges its members', () => {
    const s = groupShares(chMap90); expect(Object.values(s).reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(s.amazon).toBeCloseTo(0.4); expect(s.quick).toBeCloseTo(0.3); expect(s.ebo).toBe(0)
  })
  it('channel targets add up to the month target; real targets replace the split', () => {
    const s = groupShares(chMap90), t = channelTargets({ targets: T, ym: '2027-01', shares: s })
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeCloseTo(513052490.8, 0)
    expect(channelTargets({ targets: { ...T, channelTargets: { '2027-01': { amazon: 1 } } }, ym: '2027-01', shares: s }).amazon).toBe(1)
  })
  it('groupDaily applies each channel net ratio; plan is worst first and respects visibility', () => {
    const chMap = { Amazon: { rev: 100, netRev: 50 }, Shopify: { rev: 100, netRev: 80 } }
    const gd = groupDaily([{ date: '2027-01-01', Amazon: 100, Shopify: 100 }, { date: '2027-01-02', Amazon: 100, Shopify: 100 }], chMap)
    expect(gd.amazon[0].netRevenue).toBe(50); expect(gd.d2c[1].netRevenue).toBe(80)
    const shares = { amazon: 0.5, d2c: 0.5, offline: 0, marketplace: 0, quick: 0, ebo: 0 }
    const plan = channelPlan({ ym: '2027-01', today: '2027-01-03', groupRows: gd, targets: { months: { '2027-01': 100000 } }, shares, visible: null })
    expect(plan[0].id).toBe('amazon'); expect(biggestGap(plan).id).toBe('amazon')
    const only = channelPlan({ ym: '2027-01', today: '2027-01-03', groupRows: gd, targets: { months: { '2027-01': 100000 } }, shares, visible: new Set(['d2c']) })
    expect(only.map(r => r.id)).toEqual(['d2c']); expect(biggestGap(only)?.id).toBe('d2c')
  })
})
describe('bridge and lever visibility', () => {
  const levers = [{ id: 'push', value: 10, needs: 'ads', groups: [] }, { id: 'unblock', value: 7, needs: 'inventory', groups: [] }, { id: 'returns', value: 5, needs: null, groups: ['amazon'] }, { id: 'recovery', value: 3, needs: null, groups: ['amazon'] }]
  it('pace + levers + open = target', () => {
    const b = bridge({ projected: 100, target: 140, levers }); expect(b.steps.at(-2).value).toBe(15)
    const sum = b.steps.filter(s => ['start', 'lever', 'other', 'open'].includes(s.kind)).reduce((a, s) => a + s.value, 0); expect(sum).toBe(140)
  })
  it('levers the person cannot see merge into ONE grey bar and the bridge still adds up', () => {
    const acc = targetAccess({ isAdmin: false, tabs: ['pnl:amazon', 'overview', 'sales:amazon'] }) // no inventory, ads
    const { visible, otherValue } = splitLevers(levers, acc)
    expect(visible.map(l => l.id)).toEqual(['returns', 'recovery']); expect(otherValue).toBe(17)
    const b = bridge({ projected: 100, target: 140, levers: visible, otherValue })
    expect(b.steps.filter(s => s.kind === 'other')).toHaveLength(1)
    expect(b.steps.filter(s => ['start', 'lever', 'other', 'open'].includes(s.kind)).reduce((a, s) => a + s.value, 0)).toBe(140)
    expect(splitLevers(levers, targetAccess({ isAdmin: true })).otherValue).toBe(0)
    expect(splitLevers(levers, targetAccess({ isAdmin: false, tabs: ['overview', 'pnl:amazon', 'sales:d2c', 'inventory', 'ads:all'] })).visible.map(l => l.id)).toEqual(['push', 'unblock']) // returns/recovery act on Amazon: not visible
  })
})
describe('lever maths', () => {
  const skuRows = [
    { sku: 'A', channel: 'Amazon', category: 'Orthotics', subCategory: 'Heel', units: 100, exc_rev: 100000, cancel_rev: 0, rto_rev: 0, cir_rev: 0, return_rev: 10000 },
    { sku: 'COV', channel: 'Amazon', category: 'Covers', subCategory: 'Wedge Cover', units: 100, exc_rev: 90000 },
    { sku: 'B', channel: 'Amazon', category: 'Orthotics', subCategory: 'Knee', units: 50, exc_rev: 80000 },
  ]
  it('net per unit = (ex-GST − deductions) ÷ units', () => expect(skuNet(skuRows).A.netPerUnit).toBe(900))
  const inv = [
    { sku: 'A', category: 'Orthotics', subCategory: 'Heel', avgSale: 10, doi: 200, rtdInvt: 2000 },
    { sku: 'COV', category: 'Covers', subCategory: 'Wedge Cover', avgSale: 10, doi: 300, rtdInvt: 5000 },
  ]
  it('push: uplift × days left, limited to extra stock, never a non-pushable product', () => {
    const l = pushLever({ invSkus: inv, skuRows, daysLeft: 18 })
    expect(l.items.map(i => i.sku)).toEqual(['A']); expect(l.items[0].units).toBe(Math.round(10 * 0.15 * 18)); expect(l.value).toBeCloseTo(10 * 0.15 * 18 * 900, 0)
    expect(pushLever({ invSkus: [{ ...inv[0], rtdInvt: 300 }], skuRows, daysLeft: 18 }).value).toBe(0) // no stock above the 30-day cover
    expect(pushLever({ invSkus: inv, skuRows, daysLeft: 18, roasBySku: { A: 0.5 } }).value).toBe(0) // ROAS below break-even
  })
  it('unblock: short units that exist elsewhere / as raw stock × net per unit × 80%', () => {
    const s = [{ sku: 'B', avgSale: 10, rtdInvt: 20, rawInvt: 100, rawBlockedInvt: 40, locations: [{ doi: 120, rtdInvt: 600, avgSale: 5 }] }]
    const l = unblockLever({ invSkus: s, skuRows, daysLeft: 10 })
    expect(l.items[0].units).toBe(80) // short = 10*10 − 20 = 80; transfer 375 ≥ 80
    expect(l.value).toBeCloseTo(80 * 1600 * 0.8, 0)
  })
  it('returns: only channels above amber; net only', () => {
    const l = returnsLever({ chMap: { Amazon: { rev: 3100 }, Shopify: { rev: 3100 } }, retPct: { Amazon: 20, Shopify: 5 }, limits: { Amazon: { amber: 10 }, Shopify: { amber: 10 } }, daysLeft: 10, dim: 31 })
    expect(l.items.map(i => i.channel)).toEqual(['Amazon']); expect(l.groups).toEqual(['amazon']); expect(l.value).toBeCloseTo(0.10 * 0.25 * (3100 / 21) * 10, 4)
  })
  it('recovery: 30% of the weakest channel gap', () => {
    const l = recoveryLever({ plan: [{ id: 'd2c', pct: 98, gap: 5 }, { id: 'amazon', pct: 85, gap: 100, label: 'Amazon' }] })
    expect(l.groups).toEqual(['amazon']); expect(l.value).toBe(30)
  })
  it('buildLevers never returns a negative or failing lever', () => {
    const l = buildLevers({ invSkus: null, skuRows: null, daysLeft: 5, chMap: null, plan: [] }); expect(l.every(x => x.value >= 0)).toBe(true)
  })
})
describe('non-pushable stock', () => {
  it('spare covers, spare parts and raw materials are matched; sold products are not', () => {
    for (const r of [{ category: 'Sparepart (Chair & Mobility)' }, { category: 'Covers', subCategory: 'Wedge Cover' }, { category: 'Covers', subCategory: 'Deep Sleep Pillow Cover' }, { category: 'Raw Materials' }, { subCategory: 'Foam raw material' }]) expect(isNonPushable(r)).toBe(true)
    for (const r of [{ category: 'Covers', subCategory: 'Mattress Protector' }, { category: 'Orthotics', subCategory: 'Cast Covers' }, { category: 'Cushions' }]) expect(isNonPushable(r)).toBe(false)
    expect(NON_PUSHABLE_CATEGORIES).toContain('Spare covers')
  })
})

describe('access (every case in the brief)', () => {
  const U = {
    admin: { isAdmin: true, tabs: [] },
    mgr: { tabs: ['overview', 'overview:sales', 'pnl:amazon', 'sales:all', 'inventory', 'ads:all', 'pnl:all'] },
    targetsNoSales: { tabs: ['pnl:amazon'] },
    salesNoTargets: { tabs: ['overview', 'overview:sales', 'sales:all'] },
    amazonOnly: { tabs: ['overview', 'overview:sales', 'pnl:amazon', 'sales:amazon'] },
    noInv: { tabs: ['overview', 'pnl:amazon', 'sales:all', 'ads:all', 'pnl:all'] },
    noAds: { tabs: ['overview', 'pnl:amazon', 'sales:all', 'inventory', 'pnl:all'] },
    noPnl: { tabs: ['overview', 'sales:all', 'inventory', 'ads:all'] },
  }
  const A = Object.fromEntries(Object.entries(U).map(([k, v]) => [k, targetAccess(v)]))
  it('admin sees everything', () => { expect(A.admin.card && A.admin.page && A.admin.inventory && A.admin.ads && A.admin.pnl).toBe(true); expect(A.admin.groups).toHaveLength(TARGET_GROUPS.length) })
  it('targets + overview:sales: card and page', () => { expect(A.mgr.card).toBe(true); expect(A.mgr.page).toBe(true) })
  it('targets WITHOUT the Overview page / Sales section: no card, no page', () => { expect(A.targetsNoSales.card).toBe(false); expect(A.targetsNoSales.page).toBe(false) })
  it('overview:sales WITHOUT targets: no card, no page (today\'s gross pace card)', () => { expect(A.salesNoTargets.card).toBe(false); expect(A.salesNoTargets.page).toBe(false); expect(A.salesNoTargets.targets).toBe(false) })
  it('targets + sales:amazon only: Amazon rows only', () => { expect(A.amazonOnly.card).toBe(true); expect(A.amazonOnly.groups).toEqual(['amazon']) })
  it('a merged group needs EVERY member channel', () => {
    expect(targetAccess({ tabs: ['overview', 'pnl:amazon', 'sales:blinkit'] }).groups).toEqual([])
    expect(targetAccess({ tabs: ['overview', 'pnl:amazon', 'sales:blinkit', 'sales:zepto', 'sales:instamart'] }).groups).toEqual(['quick'])
  })
  it('lever areas: inventory / ads / P&L', () => {
    expect([A.noInv.inventory, A.noInv.ads, A.noInv.pnl]).toEqual([false, true, true])
    expect([A.noAds.inventory, A.noAds.ads]).toEqual([true, false]); expect(A.noPnl.pnl).toBe(false)
  })
  it('unknown / null permissions grant nothing', () => { expect(targetAccess({ tabs: null }).targets).toBe(false); expect(targetAccess({}).card).toBe(false) })
  it('group names resolve', () => { expect(groupOfChannel('Blinkit')).toBe('quick'); expect(groupOfChannel('Nykaa')).toBe('marketplace') })
})
describe('permission key', () => {
  // Targets come with any P&L channel tab (or admin); overview:targets is retired (not shown) and grants nothing since 2 Jan 2027
  it('overview:targets is retired: not in the tree, grants nothing; any P&L tab opens Targets', () => {
    const ov = PERMISSION_TREE.find(n => n.key === 'overview')
    expect(getAllLeafKeys(ov)).not.toContain('overview:targets'); expect(BULK_EXCLUDED_KEYS).toEqual([]); expect(RETIRED_KEYS).toContain('overview:targets')
    expect(targetAccess({ tabs: ['overview', 'overview:targets'] }).targets).toBe(false)
    expect(targetAccess({ tabs: ['overview', 'overview:sales', 'overview:targets'] }).card).toBe(false)
    expect(targetAccess({ tabs: ['pnl:amazon'] }).targets).toBe(true)
    expect(targetAccess({ tabs: ['overview', 'overview:sales', 'pnl:amazon'] }).card).toBe(true)
    expect(targetAccess({ tabs: ['pnl:product-cost:domestic', 'overview', 'overview:sales'] }).targets).toBe(false)
    expect(targetAccess({ tabs: ['overview', 'overview:sales', 'sales:all'] }).targets).toBe(false)
  })
})

describe('push lever wording', () => {
  it('is called "Push products with extra stock" and never says spare', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync(new URL('./leverModel.js', import.meta.url), 'utf8')
    expect(src).toContain("'Push products with extra stock'")
    expect(src).not.toMatch(/spare-stock|spare stock|spare units/i)
  })
})
