import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildPerfActions, rtoAboveMixAction, stuckAction, eddZoneAction, codRtoAction, reverseCancelledAction, reverseSlowAction, ndrOpenAction, reasonCoverageCheck } from './perfActionRules.js'
import { reasonSplit, reasonActions } from './perfInsights.js'
import ActionList from '../../actions/ActionCard.jsx'

const fwdK = (o = {}) => ({ total_shipments: 100000, rto: 8000, in_transit: 10000, delivered: 80000, on_time: 60000, sla_breach: 20000, fwd_orders_delivered_total: 80000, ...o })
const cz = (c, z, total, rto, on_time = 0, sla_breach = 0) => ({ courier_group: c, zone_group: z, total, rto, on_time, sla_breach })

describe('RTO above its zone mix', () => {
  // Zone A 6% blended, zone B 10% blended; Big ships mostly to B and runs 2 points above the zone rate.
  const rows = [cz('Big', 'A', 20000, 1400), cz('Big', 'B', 50000, 6000), cz('Small', 'A', 20000, 1000), cz('Small', 'B', 10000, 600)]
  it('fires and names the courier, zone and ₹', () => {
    const a = rtoAboveMixAction({ kpis: fwdK(), byCourierZone: rows })
    expect(a.id).toBe('logi-rto-mix'); expect(a.action).toContain('Big'); expect(a.impactInr).toBeGreaterThan(10000); expect(a.button.kind).toBe('alloc')
  })
  it('does not fire when RTO matches the mix, or the excess is below the floor', () => {
    const even = [cz('Big', 'A', 20000, 1200), cz('Big', 'B', 50000, 5000), cz('Small', 'A', 20000, 1200), cz('Small', 'B', 10000, 1000)]
    expect(rtoAboveMixAction({ kpis: fwdK(), byCourierZone: even })).toBeNull()
    const tiny = [cz('Big', 'A', 20000, 1230), cz('Big', 'B', 50000, 5020), cz('Small', 'A', 20000, 1200), cz('Small', 'B', 10000, 1000)]
    expect(rtoAboveMixAction({ kpis: fwdK(), byCourierZone: tiny })).toBeNull()
  })
})

describe('stuck shipments', () => {
  const by = [{ courier_group: 'Bluedart', critical_stuck: 2706, in_transit: 18000, total: 60000 }, { courier_group: 'Delhivery', critical_stuck: 407, total: 40000 }, { courier_group: 'Tiny', critical_stuck: 3, total: 100 }]
  it('fires, names couriers with an export of the courier table', () => {
    const a = stuckAction({ kpis: fwdK(), byCourier: by })
    expect(a.problem).toContain('Bluedart 2,706'); expect(a.action).toContain('Bluedart'); expect(a.button.kind).toBe('export'); expect(a.button.getRows ? a.button.getRows().length : a.button.rows().length).toBeGreaterThan(0)
  })
  it('does not fire below the count floor', () => { expect(stuckAction({ kpis: fwdK(), byCourier: [{ courier_group: 'X', critical_stuck: 40 }] })).toBeNull() })
})

describe('courier and count lead the problem line, ₹ from GMV / shipments', () => {
  it('stuck card starts with the courier, count and verb; ₹ = stuck x average order value', () => {
    const by = [{ courier_group: 'Bluedart', critical_stuck: 2421, total: 60000 }, { courier_group: 'Delhivery', critical_stuck: 407, total: 40000 }]
    const a = stuckAction({ kpis: fwdK({ total_value: 100000 * 1000 }), byCourier: by })
    expect(a.problem.startsWith('Bluedart: 2,421 stuck. Escalate.')).toBe(true)
    expect(a.impactKind).toBe('held'); expect(a.impactPer).toBe('once')
    expect(a.impactInr).toBeCloseTo(2421 * 1000 * 0.08 + 407 * 1000 * 0.08, 0)   // parcels x AOV x overall RTO % (no courier RTO in the rows)
    expect(a.why).toContain('AOV')
    const own = stuckAction({ kpis: fwdK({ total_value: 100000 * 1000 }), byCourier: [{ ...by[0], rto: 6000, total: 60000 }, by[1]] })
    expect(own.impactInr).toBeCloseTo(2421 * 1000 * 0.1 + 407 * 1000 * 0.08, 0)   // Bluedart's own 10% RTO
    expect(stuckAction({ kpis: fwdK(), byCourier: by }).impactInr).toBeNull()
  })
})

describe('every ₹ card carries a kind and period', () => {
  it('RTO mix and COD are loss per month when the range is known, held cards are held/once', () => {
    const rows = [cz('Big', 'A', 20000, 1400), cz('Big', 'B', 50000, 6000), cz('Small', 'A', 20000, 1000), cz('Small', 'B', 10000, 600)]
    const r = { start: '2026-12-01', end: '2026-12-10' }
    const a = rtoAboveMixAction({ kpis: fwdK(), byCourierZone: rows }, r)
    expect(a.impactKind).toBe('loss'); expect(a.impactPer).toBe('month')
    expect(rtoAboveMixAction({ kpis: fwdK(), byCourierZone: rows }).impactPer).toBe('once')
    const e = eddZoneAction({ kpis: fwdK({ total_value: 1e8 }), byCourierZone: [cz('Bluedart', 'B', 6000, 300, 3000, 2500), cz('Other', 'A', 20000, 1000, 19000, 800)] })
    expect(e.impactKind).toBe('held'); expect(e.impactPer).toBe('once')
  })
})

describe('EDD miss by courier x zone', () => {
  const rows = [cz('Bluedart', 'B', 6000, 300, 3000, 2500), cz('Bluedart', 'D', 8000, 400, 6000, 2000), cz('Delhivery', 'B', 100, 5, 40, 60), cz('Other', 'A', 20000, 1000, 19000, 800)]
  it('fires for the lanes well above the blended miss and ignores thin lanes', () => {
    const a = eddZoneAction({ kpis: fwdK({ on_time: 60000, sla_breach: 20000 }), byCourierZone: rows })
    expect(a.problem).toContain('Bluedart'); expect(a.problem).not.toContain('Delhivery')
  })
  it('does not fire when every lane is near the blended miss', () => {
    expect(eddZoneAction({ kpis: fwdK({ on_time: 15000, sla_breach: 5000 }), byCourierZone: [cz('A', 'A', 8000, 1, 6000, 2000)] })).toBeNull()
  })
})

describe('COD vs prepaid RTO', () => {
  const pay = (cod, pre) => [{ payment_mode: 'COD', ...cod }, { payment_mode: 'PREPAID', ...pre }]
  it('fires with ₹ from the excess over the target', () => {
    const a = codRtoAction({ kpis: fwdK(), byPaymentDetail: pay({ total: 27000, rto: 4900 }, { total: 72000, rto: 1300 }) })
    expect(a.owner).toBe('Ops'); expect(a.impactInr).toBeGreaterThan(0); expect(a.problem).toContain('18.1%')
  })
  it('does not fire when COD is not 3x prepaid, or COD is a minority of RTO', () => {
    expect(codRtoAction({ kpis: fwdK(), byPaymentDetail: pay({ total: 27000, rto: 2000 }, { total: 72000, rto: 1800 }) })).toBeNull()
    expect(codRtoAction({ kpis: fwdK(), byPaymentDetail: pay({ total: 5000, rto: 900 }, { total: 90000, rto: 1500 }) })).toBeNull()
  })
  it('is below materiality when the saving is small', () => {
    expect(codRtoAction({ kpis: fwdK(), byPaymentDetail: pay({ total: 300, rto: 60 }, { total: 9000, rto: 10 }) })).toBeNull()
  })
})

describe('reverse', () => {
  const revK = { total_shipments: 20000, rvp_created: 20000, rto: 0, cancelled: 4500, in_transit: 5000 }
  it('cancelled pickups name the couriers', () => {
    const a = reverseCancelledAction({ kpis: revK, byCourier: [{ courier_group: 'Delhivery', total: 14000, cancelled: 3400 }, { courier_group: 'Shadowfax', total: 5000, cancelled: 1100 }, { courier_group: 'Bluedart', total: 1000, cancelled: 10 }] })
    expect(a.action).toContain('Delhivery'); expect(a.action).toContain('Shadowfax'); expect(a.action).not.toContain('Bluedart'); expect(a.button.kind).toBe('alloc')
  })
  it('does not fire on forward data or low cancellation', () => {
    expect(reverseCancelledAction({ kpis: fwdK(), byCourier: [] })).toBeNull()
    expect(reverseCancelledAction({ kpis: { ...revK, cancelled: 100 }, byCourier: [{ courier_group: 'D', total: 14000, cancelled: 100 }] })).toBeNull()
  })
  it('slow return transit', () => {
    const d = { kpis: revK, byCourier: [{ courier_group: 'Delhivery', total: 14000 }, { courier_group: 'Bluedart', total: 6000 }], tatByCourier: [{ courier_group: 'Delhivery', delivered: 10000, bucket_5plus: 5000 }, { courier_group: 'Bluedart', delivered: 5000, bucket_5plus: 500 }] }
    expect(reverseSlowAction(d).problem).toContain('Delhivery'); expect(reverseSlowAction(d).problem).not.toContain('Bluedart')
    expect(reverseSlowAction({ ...d, tatByCourier: [{ courier_group: 'Delhivery', delivered: 10000, bucket_5plus: 1000 }] })).toBeNull()
  })
})

describe('open NDRs', () => {
  const ndr = [{ courier: 'Bluedart', payment_mode: 'COD', total_shipments: 17000, ndr_count: 6700, ndr_del: 1900, ndr_rto: 3100 }, { courier: 'Bluedart', payment_mode: 'PREPAID', total_shipments: 50000, ndr_count: 1300, ndr_del: 1000, ndr_rto: 250 }, { courier: 'Small', payment_mode: 'COD', total_shipments: 3000, ndr_count: 900, ndr_del: 100, ndr_rto: 100 }]
  it('fires for the pair with open NDRs above blended and exports the rows', () => {
    const a = ndrOpenAction({ kpis: fwdK(), ndrByCourier: ndr })
    expect(a.problem).toContain('Bluedart COD'); expect(a.problem).toContain('1,700'); expect(a.button.kind).toBe('export')
  })
  it('does not fire when nothing is open enough', () => {
    expect(ndrOpenAction({ kpis: fwdK(), ndrByCourier: [{ courier: 'X', payment_mode: 'COD', total_shipments: 9000, ndr_count: 500, ndr_del: 450, ndr_rto: 40 }] })).toBeNull()
  })
})

describe('data check, ranking, render', () => {
  it('RTO reasons recorded for too few RTOs is a grey data check', () => {
    const c = reasonCoverageCheck({ kpis: fwdK({ rto: 1000 }), rtoReasons: [{ reason: 'x', total: 300 }] })
    expect(c.severity).toBe('data'); expect(c.owner).toBe('Data')
    expect(reasonCoverageCheck({ kpis: fwdK({ rto: 1000 }), rtoReasons: [{ reason: 'x', total: 900 }] })).toBeNull()
  })
  const data = { kpis: fwdK(), byCourier: [{ courier_group: 'Bluedart', critical_stuck: 900, total: 60000 }], byPaymentDetail: [{ payment_mode: 'COD', total: 27000, rto: 4900 }, { payment_mode: 'PREPAID', total: 72000, rto: 1300 }], rtoReasons: [{ reason: 'x', total: 100 }] }
  it('ranks bad before data checks and renders both', () => {
    const l = buildPerfActions(data)
    expect(l.map(a => a.severity)).toEqual(['bad', 'bad', 'data'])
    const html = renderToStaticMarkup(h(ActionList, { actions: l, title: 'What to do', phone: false }))
    expect(html).toContain('Bluedart'); expect(html).toContain('Data check')
  })
  it('nothing without shipments', () => { expect(buildPerfActions({ kpis: {} })).toEqual([]) })
})

describe('RTO reasons: merged across couriers and extended', () => {
  const rows = [{ courier_group: 'A', reason: 'OTP-based cancellation', total: 2158 }, { courier_group: 'B', reason: 'OTP-based cancellation', total: 273 }, { courier_group: 'C', reason: 'OTP-based cancellation', total: 100 }, { courier_group: 'A', reason: 'Customer unavailable', total: 1000 },
    { courier_group: 'A', reason: 'Rejected by customer', total: 400 }, { courier_group: 'B', reason: 'Rejected by customer', total: 394 }, { courier_group: 'A', reason: 'Exception', total: 5000 }]
  it('shares use every courier row of a reason (bug fix: first row only understated them)', () => {
    const s = reasonSplit(rows)
    expect(s.rows.find(r => r.reason === 'OTP-based cancellation').total).toBe(2531)
    expect(s.rows.filter(r => r.reason === 'OTP-based cancellation')).toHaveLength(1)
    expect(s.total).toBe(2531 + 1000 + 794 + 5000)
  })
  it('already merged rows are unchanged', () => {
    const merged = [{ reason: 'a', total: 60 }, { reason: 'b', total: 40 }]
    expect(reasonSplit(merged).rows.map(r => [r.reason, r.total, r.share])).toEqual([['a', 60, 60], ['b', 40, 40]])
  })
  it('new reasons get an action line', () => {
    const lines = reasonActions(reasonSplit(rows)).map(l => l.text)
    expect(lines.some(t => t.includes('Rejected by customer') && t.includes('prepaid'))).toBe(true)
    expect(lines.length).toBeLessThanOrEqual(4)
  })
})
