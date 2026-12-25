import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ActionList from '../../actions/ActionCard.jsx'
import { sameLaneAction, overWeightAction, costPerKgAction, laneAboveCardAction, vendorConcentrationAction, tplPartnerAction, costDataChecks, buildCostActions } from './costActionRules.js'

const lfl = (courier, n, avg, o = {}) => ({ zone: 'A', band: '1 – 2 kg', slab: 1.5, leg: 'Forward', courier_name: courier, n, avg_cost: avg, cpk: avg / 1.5, ...o })
const K = (courier, n, cost, wt, overN, overKg, declWt = wt) => ({ courier, n, cost, wt, declWt, overN, overKg })

describe('same lane, cheaper courier', () => {
  it('fires with ₹ per month = (dear - cheap) x dear parcels / months', () => {
    const a = sameLaneAction([lfl('Bluedart', 38646, 64.9), lfl('Urbanbolt', 900, 38.8)], 2)
    expect(a.problem).toContain('Bluedart'); expect(a.problem).toContain('Urbanbolt'); expect(a.button.kind).toBe('alloc')
    expect(Math.round(a.impactInr)).toBe(Math.round((64.9 - 38.8) * 38646 / 2))
  })
  it('does not fire within 10%, on thin cells (under 50 parcels), or a single courier', () => {
    expect(sameLaneAction([lfl('A', 9000, 100), lfl('B', 9000, 105)], 1)).toBeNull()
    expect(sameLaneAction([lfl('A', 9000, 100), lfl('B', 49, 50)], 1)).toBeNull()
    expect(sameLaneAction([lfl('A', 9000, 100)], 1)).toBeNull()
  })
  it('is below materiality when the saving is tiny', () => {
    expect(sameLaneAction([lfl('A', 60, 100), lfl('B', 60, 70)], 1)).toBeNull()
  })
})

describe('billed weight above declared', () => {
  const rows = [K('Shadowfax', 120000, 9e6, 300000, 41000, 57864), K('Delhivery', 140000, 1.2e7, 400000, 36000, 73591), K('Okay', 100000, 5e6, 150000, 5000, 1000)]
  it('fires for couriers above 30% or 5 pts over blended, with export and ₹', () => {
    const a = overWeightAction(rows, 1)
    expect(a.problem).toContain('Shadowfax'); expect(a.problem).not.toContain('Okay'); expect(a.impactInr).toBeGreaterThan(100000); expect(a.button.kind).toBe('export')
    expect(a.action).toContain('Check')
  })
  it('does not fire when every courier is near blended, or the ₹ is under the floor', () => {
    expect(overWeightAction([K('A', 1000, 1e5, 2000, 100, 50), K('B', 1000, 1e5, 2000, 110, 50)], 1)).toBeNull()
    expect(overWeightAction([K('A', 1000, 1e5, 2000, 400, 50), K('B', 1000, 1e5, 2000, 100, 50)], 1)).toBeNull()
  })
})

describe('cost per kg drift', () => {
  const t = (courier, m, n, cost, wt) => ({ courier_name: courier, month_year: m, n, cost, wt })
  const rows = [t('Bluedart', '2026-01', 130000, 4.2e6, 130000), t('Bluedart', '2026-05', 120000, 5.2e6, 120000), t('Bluedart', '2026-09', 125000, 5.9e6, 125000), t('Flat', '2026-01', 5000, 1e5, 5000), t('Flat', '2026-09', 5000, 1.02e5, 5000)]
  it('fires on a 15%+ rise and says whether it is mix or rate', () => {
    const [a] = costPerKgAction(rows, '2026-09', new Date('2026-12-20'))
    expect(a.problem).toContain('Bluedart'); expect(a.problem).not.toContain('Flat'); expect(a.impactInr).toBeGreaterThan(0)
  })
  it('leaves out the part-invoiced month (21 Dec: Dec only; 10 Dec: Nov is partial)', () => {
    const withNov = [...rows, t('Bluedart', '2026-11', 90000, 6.5e6, 90000)]
    const late = costPerKgAction(withNov, null, new Date('2026-12-20'))[0], early = costPerKgAction(withNov, null, new Date('2026-12-10'))[0]
    expect(late.problem).toContain('2026-01'); expect(late.impactInr).not.toBe(early.impactInr)
  })
  it('a move above 300% is a data check, not an action', () => {
    const l = costPerKgAction([t('X', '2026-01', 500, 1e4, 1e4), t('X', '2026-03', 500, 1e6, 1e4)], '2026-03', new Date('2026-12-20'))
    expect(l).toHaveLength(1); expect(l[0].severity).toBe('data')
  })
})

describe('FTL/PTL lanes and vendor', () => {
  const lv = (lane, trips, cost, card, variance, vehicle = '14FT') => ({ lane, vehicle, trips, cost, card, variance })
  it('lane above rate card names the lane and carries the lane table', () => {
    const a = laneAboveCardAction([lv('Pune → Pune', 593, 4.5e6, 3.3e6, 1.23e6), lv('Pune → Pune', 10, 1e5, 9e4, 1e4, '10FT'), lv('Delhi → Jaipur', 4, 1e5, 5e4, 5e4), lv('A → B', 50, 1e5, 1e5, null)], 2)
    expect(a.problem).toContain('Pune → Pune'); expect(a.problem).not.toContain('Delhi'); expect(a.owner).toBe('Finance'); expect(a.impactInr).toBeGreaterThan(0)
  })
  it('does not fire under 8 trips or 1 L', () => {
    expect(laneAboveCardAction([lv('X → Y', 7, 1e6, 5e5, 5e5)], 1)).toBeNull()
    expect(laneAboveCardAction([lv('X → Y', 20, 1e6, 9.5e5, 5e4)], 1)).toBeNull()
  })
  const trans = [{ key: 'Jopadevi', trips: 2000, cost: 4e7 }, { key: 'VS', trips: 100, cost: 1e6 }, { key: 'KM', trips: 260, cost: 1.5e6 }]
  const veh = [{ vehicle: '14FT', transporter: 'Jopadevi', trips: 400, cost: 5.4e6 }, { vehicle: '14FT', transporter: 'VS', trips: 96, cost: 9.1e5 }]
  it('vendor above 60% names the benchmark and says benchmark, not switch', () => {
    const a = vendorConcentrationAction(trans, veh, 4)
    expect(a.problem).toContain('Jopadevi'); expect(a.why).toContain('benchmark'); expect(a.impactInr).toBeGreaterThan(0)
  })
  it('no benchmark pair: still fires, no ₹; under 60% does not fire', () => {
    expect(vendorConcentrationAction(trans, [], 4).impactInr).toBeNull()
    expect(vendorConcentrationAction([{ key: 'A', trips: 10, cost: 5e6 }, { key: 'B', trips: 10, cost: 5e6 }], veh, 4)).toBeNull()
  })
})

describe('3PL partner', () => {
  const p = [{ key: 'WareIQ', shipments: 21608, cost: 2.54e6, operation_fee: 2e6, rental_fee: 5e5 }, { key: 'Hexalog', shipments: 1000000, cost: 2.5e7, operation_fee: 1.4e7, rental_fee: 1.1e7 }, { key: 'Tiny', shipments: 200, cost: 9e5 }]
  it('fires for a partner 1.25x blended, ignoring tiny volumes', () => {
    const a = tplPartnerAction(p, 3)
    expect(a.problem).toContain('WareIQ'); expect(a.problem).not.toContain('Tiny'); expect(a.owner).toBe('Ops'); expect(a.impactInr).toBeGreaterThan(100000)
  })
  it('does not fire when partners are close', () => {
    expect(tplPartnerAction([{ key: 'A', shipments: 10000, cost: 3e5 }, { key: 'B', shipments: 10000, cost: 3.2e5 }], 1)).toBeNull()
  })
})

describe('data checks and part-invoiced months', () => {
  it('unpriced lines and bad zones are grey Data checks, never business actions', () => {
    const l = costDataChecks({ health: { unpriced_rows: 482372, unpriced_cost: 5.38e7, bad_zone: 50677 }, b2bTotals: { unpriced_rows: 12, unpriced_cost: 1e6 }, spend: { b2c: 3e8, b2b: 5e6 } })
    expect(l.map(c => c.id)).toEqual(['cost-unpriced-b2c', 'cost-bad-zone', 'cost-unpriced-b2b']); expect(l.every(c => c.severity === 'data' && c.owner === 'Data')).toBe(true)
    expect(costDataChecks({ health: { unpriced_rows: 5, unpriced_cost: 1000 }, spend: { b2c: 3e8 } })).toEqual([])
  })
  const input = { couriers: [K('Shadowfax', 120000, 9e6, 300000, 41000, 57864)], lfl: [lfl('Bluedart', 38646, 64.9), lfl('Urbanbolt', 900, 38.8)], health: { unpriced_rows: 100, unpriced_cost: 1e7 }, spend: { b2c: 2e8 }, today: new Date('2026-12-10') }
  it('every month in view part-invoiced: only a grey hold card, on every tab', () => {
    const r = buildCostActions({ ...input, monthsInView: ['2026-11'] })
    for (const k of ['all', 'b2c', 'b2b', 'tpl']) { expect(r[k]).toHaveLength(1); expect(r[k][0].severity).toBe('data') }
  })
  it('full months: cards by tab, Overview gets all, ranked', () => {
    const r = buildCostActions({ ...input, monthsInView: ['2026-09', '2026-10'] })
    expect(r.b2c.map(a => a.id)).toContain('cost-same-lane'); expect(r.b2b).toEqual([]); expect(r.all.length).toBeGreaterThanOrEqual(r.b2c.length)
    expect(r.b2c.at(-1).severity).toBe('data')
  })
  it('renders desktop and phone', () => {
    const r = buildCostActions({ ...input, monthsInView: ['2026-09'] }).b2c
    for (const phone of [false, true]) expect(renderToStaticMarkup(h(ActionList, { actions: r, phone }))).toContain('Bluedart')
  })
})

describe('cost per kg drift: lighter parcels are not an action', () => {
  const t = (m, n, cost, wt) => ({ courier_name: 'Swift', month_year: m, n, cost, wt })
  it('cost per kg up but cost per parcel down does not fire', () => {
    expect(costPerKgAction([t('2026-01', 20000, 8e5, 40000), t('2026-09', 30000, 6e5, 15000)], '2026-09', new Date('2026-12-20'))).toEqual([])
  })
})

describe('like-for-like ₹ is spread over the ledger months, not the selected one', () => {
  it('uses lflMonths for the per-month figure', () => {
    const base = { lfl: [lfl('Bluedart', 38646, 64.9), lfl('Urbanbolt', 900, 38.8)], monthsInView: ['2026-09'], today: new Date('2026-12-20') }
    const one = buildCostActions({ ...base }).b2c[0].impactInr, eleven = buildCostActions({ ...base, lflMonths: 11 }).b2c[0].impactInr
    expect(Math.round(one / eleven)).toBe(11)
  })
})
