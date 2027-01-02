import { describe, it, expect } from 'vitest'
import {
  defaultControls, planSku, planAll, withGlobal, withSkuOverride, withProductOverride, clearSkuOverride, safetyStock, addDays, daysBetween,
} from './plan.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'
import { RULES, STATUS_ORDER } from './rules.js'
import { coverText, backlogText, costLabel, daysText, sortByGapLoss, runOutDays } from './plan.js'

const base = (o = {}) => ({
  sku: 'T1', product: 'Cat::Prod', name: 'Prod', category: 'Cat', subCategory: 'Prod', source: 'Domestic', vendor: 'V', carton: 25, lt: 20, ltFrom: 'master',
  stock: 100, putaway: 20, openPo: 50, backlog: 10, sigma: 3, abc: 'A', xyz: 'X', lifecycle: 'Stable', asp: 1000, unitCost: 400,
  rates: { now: 10, normal: 10, best: 14, forecast: 10 }, notForSale: false, ...o,
})
const C = defaultControls()

describe('dates', () => {
  it('addDays / daysBetween', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02'); expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
  })
})

describe('safety stock', () => {
  it('statistical z x sigma x sqrt(LT) by class', () => {
    const r = safetyStock({ rate: 1, sigma: 10, lt: 25, abc: 'A', source: 'Domestic', floorTable: { Domestic: 0 } })
    expect(r.units).toBeCloseTo(1.65 * 10 * 5)
    expect(safetyStock({ rate: 1, sigma: 10, lt: 25, abc: 'B', source: 'Domestic', floorTable: { Domestic: 0 } }).units).toBeCloseTo(1.28 * 50)
    expect(safetyStock({ rate: 1, sigma: 10, lt: 25, abc: 'C', source: 'Domestic', floorTable: { Domestic: 0 } }).units).toBeCloseTo(1.04 * 50)
  })
  it('never below the floor days by source (30 / 10 / 7)', () => {
    for (const [src, d] of [['Import', 30], ['Domestic', 10], ['In-house', 7]]) {
      const r = safetyStock({ rate: 4, sigma: 0.1, lt: 10, abc: 'A', source: src })
      expect(r.units).toBe(4 * d); expect(r.floorApplied).toBe(true)
    }
  })
  it('fixed days switch', () => {
    expect(safetyStock({ rate: 5, sigma: 99, lt: 99, abc: 'A', source: 'Import', rule: 'fixed', fixedDays: 12 }).units).toBe(60)
  })
})

describe('order maths (hand calculated)', () => {
  // rate 10, LT 20, review 14 (Domestic); safety = max(1.65*3*sqrt(20)=22.1, 10d*10=100) = 100 => 10 days; target DOI = 44
  // available = 100 + 20 + 50 - 10 = 160; order = 10*44 - 160 = 280 -> carton 25 -> 300
  const r = planSku(base(), C, TODAY)
  it('lead time, review, safety, target DOI', () => {
    expect(r.lt).toBe(20); expect(r.review).toBe(14); expect(r.safetyUnits).toBe(100); expect(r.safetyDays).toBe(10); expect(r.targetDoi).toBe(44)
  })
  it('available = stock + putaway + open PO - backlog', () => expect(r.available).toBe(160))
  it('order qty = rate x (LT+review) + safety - available, rounded UP to the carton', () => {
    expect(r.orderQtyRaw).toBe(280); expect(r.orderQty).toBe(300); expect(r.orderCost).toBe(300 * 400)
  })
  it('never negative', () => expect(planSku(base({ stock: 9999 }), C, TODAY).orderQty).toBe(0))
  it('runs out = today + (stock + putaway - backlog) / rate, and Cover is the same number (one run-out calculation)', () => {
    expect(r.daysToStockout).toBe(11); expect(r.runsOutDate).toBe('2027-01-10'); expect(r.coverDays).toBe(r.daysToStockout)
    expect(runOutDays(100, 20, 10, 10)).toBe(11); expect(runOutDays(5, 0, 50, 10)).toBe(0); expect(runOutDays(5, 0, 0, 0)).toBe(Infinity)
  })
  it('order-by = run-out with inbound - LT - safety days; Overdue when past', () => {
    expect(r.availableDays).toBe(16)
    expect(r.daysToOrderBy).toBe(16 - 20 - 10); expect(r.orderBy).toBe(addDays(TODAY, -14)); expect(r.overdue).toBe(true)
  })
  it('sales at risk = forecast x days without stock before arrival x ASP', () => {
    // r30: the open PO has no ETA, so it lands at the lead time (20 d): out of stock from day 11 to day 20
    expect(r.gapDays).toBe(9); expect(r.salesAtRisk).toBe(10 * 9 * 1000); expect(r.salesAtRisk30).toBe(10 * 9 * 1000)
  })
  it('cost is null (not zero) when unit cost is missing', () => {
    const x = planSku(base({ unitCost: null }), C, TODAY)
    expect(x.orderCost).toBeNull(); expect(x.flags).toContain('Unit cost missing')
  })
  it('lead time blank -> source default, flagged', () => {
    const x = planSku(base({ lt: null, ltFrom: 'default', source: 'Import' }), C, TODAY)
    expect(x.lt).toBe(75); expect(x.ltFlagged).toBe(true); expect(x.review).toBe(30)
  })
  it('backlog (pre-orders not shipped) reduces what is available', () => {
    expect(planSku(base({ backlog: 60 }), C, TODAY).orderQtyRaw).toBe(280 + 50)
  })
  it('no carton -> exact units and a flag', () => {
    const x = planSku(base({ carton: null }), C, TODAY)
    expect(x.orderQty).toBe(280); expect(x.flags).toContain('Carton size unknown')
  })
})

describe('statuses', () => {
  const st = o => planSku(base(o), C, TODAY).status
  it('Critical: A/B and runs out (with inbound) before a new order could arrive', () => expect(st({})).toBe('Critical'))
  it('class C is never Critical by class: becomes Overdue (stock-out gap > 0); only running out before an inbound makes it Critical (r12)', () => { expect(st({ abc: 'C', openPo: 0 })).toBe('Overdue'); expect(st({ abc: 'C' })).toBe('Critical') })
  it('Order now: order-by within 7 days, no gap', () => expect(st({ abc: 'C', stock: 230, putaway: 0, openPo: 0, backlog: 0 })).toBe('Order now'))
  it('Order soon: order-by within 14 days', () => {
    // cover 12+? availableDays = lt + safety + 10 = 40 -> available 400 -> order qty > 0 (target 44 -> 440)
    expect(st({ stock: 400, putaway: 0, openPo: 0, backlog: 0 })).toBe('Order soon')
  })
  it('OK when comfortably covered', () => expect(st({ stock: 440, putaway: 0, openPo: 0, backlog: 0 })).toBe('OK'))
  it('Watch: fallen star in stock', () => expect(st({ stock: 440, putaway: 0, openPo: 0, backlog: 0, lifecycle: 'Fallen star' })).toBe('Watch'))
  it('Watch: cover under 1.5 x LT but no order needed', () => {
    expect(st({ stock: 440, putaway: 0, openPo: 0, backlog: 0, lt: 40, sigma: 0, abc: 'C', rates: { now: 10, normal: 10, forecast: 10, best: 10 } })).not.toBe('OK')
  })
  it('Overstock: > 180 days for imports, > 120 days for others', () => {
    expect(st({ source: 'Import', stock: 1900, putaway: 0, openPo: 0, backlog: 0, lt: 75 })).toBe('Overstock')
    expect(st({ source: 'Import', stock: 1700, putaway: 0, openPo: 0, backlog: 0, lt: 75 })).not.toBe('Overstock')
    expect(st({ stock: 1300, putaway: 0, openPo: 0, backlog: 0 })).toBe('Overstock')
    expect(st({ stock: 1100, putaway: 0, openPo: 0, backlog: 0 })).not.toBe('Overstock')
  })
  it('Not for sale: excluded', () => {
    const r = planSku(base({ notForSale: true }), C, TODAY)
    expect(r.status).toBe('Not for sale')
  })
  it('zero demand with stock = Overstock; without stock = OK', () => {
    expect(st({ rates: { now: 0, normal: 0, forecast: 0, best: 0 } })).toBe('Overstock')
    expect(st({ stock: 0, putaway: 0, openPo: 0, backlog: 0, rates: { now: 0, normal: 0, forecast: 0, best: 0 } })).toBe('OK')
  })
})

describe('fixture products land in the expected statuses', () => {
  const plan = planAll(S, C, TODAY)
  const by = plan.bySku
  it('import with stock-outs is Critical and flags inferred pre-orders', () => {
    expect(by['VAJRA-GC-BLK'].status).toBe('Critical'); expect(by['VAJRA-GC-BLK'].flags).toContain('Includes inferred pre-orders')
    expect(by['VAJRA-GC-BLK'].rate).toBe(9)
  })
  it('fallen star is not Critical (it needs a push, not stock)', () => expect(['Watch', 'Overstock']).toContain(by['WCH-ELEC-FOLD'].status))
  it('overstock, dead, not for sale', () => {
    expect(by['CUS-SEAT-CLASSIC'].status).toBe('Overstock'); expect(by['FW-SLIDE-OLD'].status).toBe('Overstock')
    expect(by['SPARE-CASTOR-WHEEL'].status).toBe('Not for sale')
  })
  it('lead time blank uses default and is flagged', () => { expect(by['EF-DESK-PRO'].ltFlagged).toBe(true); expect(by['EF-DESK-PRO'].lt).toBe(75) })
})

describe('dynamic recalculation', () => {
  it('changing the global rate method changes outputs', () => {
    const a = planAll(S, C, TODAY), b = planAll(S, withGlobal(C, { method: 'now' }), TODAY)
    expect(b.bySku['VAJRA-GC-BLK'].rate).toBe(4.1); expect(a.bySku['VAJRA-GC-BLK'].rate).toBe(9)
    expect(b.bySku['VAJRA-GC-BLK'].orderQty).toBeLessThan(a.bySku['VAJRA-GC-BLK'].orderQty)
  })
  it('best and custom methods', () => {
    expect(planAll(S, withGlobal(C, { method: 'best' }), TODAY).bySku['VAJRA-GC-BLK'].rate).toBe(9.8)
    // r30: the global "Custom" is "× Forecast" (default 1.0); a typed per-SKU rate still wins
    const fcRate = planAll(S, C, TODAY).bySku['VAJRA-GC-BLK'].rate
    expect(planAll(S, withGlobal(C, { method: 'custom' }), TODAY).bySku['VAJRA-GC-BLK'].rate).toBeCloseTo(fcRate, 9)
    expect(planAll(S, withGlobal(C, { method: 'custom', mult: 1.5 }), TODAY).bySku['VAJRA-GC-BLK'].rate).toBeCloseTo(fcRate * 1.5, 9)
    expect(planAll(S, withGlobal(C, { method: 'custom', mult: 1.5 }), TODAY).bySku['VAJRA-GC-BLK'].rateType).toBe('mult')
    expect(planAll(S, withSkuOverride(withGlobal(C, { method: 'custom', mult: 1.5 }), 'VAJRA-GC-BLK', { method: 'custom', customRate: 11 }), TODAY).bySku['VAJRA-GC-BLK'].rate).toBe(11)
  })
  it('global fixed DOI replaces LT + review + safety', () => {
    const r = planAll(S, withGlobal(C, { doiRule: 'fixed', fixedDoi: 60 }), TODAY).bySku['ORT-HEEL-PROT']
    expect(r.targetDoi).toBe(60); expect(r.targetOverridden).toBe(true)
  })
  it('longer lead time, safety rule and review period flow through', () => {
    const a = planSku(base(), C, TODAY)
    expect(planSku(base(), withGlobal(C, { ltExtraDays: 10 }), TODAY).targetDoi).toBe(a.targetDoi + 10)
    expect(planSku(base(), withGlobal(C, { safetyRule: 'fixed', fixedSafetyDays: 20 }), TODAY).safetyDays).toBe(20)
    expect(planSku(base(), withGlobal(C, { review: { ...C.review, Domestic: 30 } }), TODAY).targetDoi).toBe(a.targetDoi + 16)
  })
  it('per-row override changes only that row', () => {
    const a = planAll(S, C, TODAY)
    const b = planAll(S, withSkuOverride(C, 'ORT-HEEL-PROT', { targetDoi: 90 }), TODAY)
    expect(b.bySku['ORT-HEEL-PROT'].targetDoi).toBe(90)
    for (const r of a.rows) if (r.sku !== 'ORT-HEEL-PROT') expect(b.bySku[r.sku]).toEqual(r)
    const c2 = planAll(S, clearSkuOverride(withSkuOverride(C, 'ORT-HEEL-PROT', { targetDoi: 90 }), 'ORT-HEEL-PROT'), TODAY)
    expect(c2.bySku['ORT-HEEL-PROT']).toEqual(a.bySku['ORT-HEEL-PROT'])
  })
  it('per-product override applies to all variants of that product only', () => {
    const k = 'Orthotics::Active Knee Cap Support'
    const b = planAll(S, withProductOverride(C, k, { method: 'now' }), TODAY), a = planAll(S, C, TODAY)
    expect(b.bySku['KNEE-BLK-M'].method).toBe('now'); expect(b.bySku['KNEE-BEI-M'].method).toBe('now')
    expect(b.bySku['ORT-HEEL-PROT']).toEqual(a.bySku['ORT-HEEL-PROT'])
  })
  it('sku override beats product override; row custom rate and carton', () => {
    const k = 'Orthotics::Active Knee Cap Support'
    let c = withProductOverride(C, k, { method: 'now' })
    c = withSkuOverride(c, 'KNEE-BLK-M', { method: 'custom', customRate: 20, carton: 7 })
    const r = planAll(S, c, TODAY).bySku['KNEE-BLK-M']
    expect(r.rate).toBe(20); expect(r.carton).toBe(7); expect(r.orderQty % 7).toBe(0)
  })
  it('memoised: same inputs return the same row object; edits recompute only affected rows', () => {
    const a = planAll(S, C, TODAY), a2 = planAll(S, C, TODAY)
    expect(a2.rows[0]).toBe(a.rows[0])
    const c2 = withSkuOverride(C, 'KNEE-BLK-M', { targetDoi: 70 })
    const b = planAll(S, c2, TODAY)
    expect(b.bySku['KNEE-BLK-M']).not.toBe(a.bySku['KNEE-BLK-M'])
    expect(b.bySku['KNEE-BLK-L']).toBe(a.bySku['KNEE-BLK-L'])
  })
  it('fast path with prev + changed set gives the same result as a full pass', () => {
    const a = planAll(S, C, TODAY)
    const c2 = withSkuOverride(C, 'KNEE-BLK-M', { targetDoi: 70 })
    const fast = planAll(S, c2, TODAY, { prev: a, changed: new Set(['KNEE-BLK-M']) })
    expect(fast.rows).toEqual(planAll(S, c2, TODAY).rows)
  })
  it('stays fast on thousands of rows (re-plan under 300 ms)', () => {
    const big = { skus: Array.from({ length: 5000 }, (_, i) => ({ ...S.skus[i % 30], sku: `X${i}` })) }
    planAll(big, C, TODAY)
    const t = performance.now(); planAll(big, withGlobal(C, { method: 'normal' }), TODAY)
    expect(performance.now() - t).toBeLessThan(300)
  })
})

describe('rules wiring', () => {
  it('uses DEMAND_RULES defaults', () => {
    expect(C.review).toEqual(RULES.reviewDays); expect(C.z).toEqual(RULES.z)
  })
})

describe('review fixes 30 Dec', () => {
  it('suspect open PO: flagged, never added to available', () => {
    const x = planSku(base({ openPo: 0, openPoSuspect: true, openPoRaw: 99990, openPoSuspectQty: 99990 }), C, TODAY)
    expect(x.poSuspect).toBe(true); expect(x.flags).toContain('po-suspect'); expect(x.available).toBe(100 + 20 - 10)
    expect(planSku(base(), C, TODAY).poSuspect).toBe(false)
  })
  it('gap: days without stock if ordered today, loss = forecast x gap x ASP', () => {
    const x = planSku(base({ stock: 50, putaway: 0, openPo: 0, backlog: 0 }), C, TODAY) // 5 days of stock, LT 20
    expect(x.gapDays).toBe(15); expect(x.gapLoss).toBe(10 * 15 * 1000); expect(x.lostInGapUnits).toBe(150); expect(x.overdue).toBe(true)
    const y = planSku(base({ stock: 500, putaway: 0, openPo: 0, backlog: 0 }), C, TODAY)
    expect(y.gapDays).toBe(0); expect(y.gapLoss).toBe(0); expect(y.overdue).toBe(false)
  })
  it('gap with a valid open PO ETA: stock dry before first inbound counts', () => {
    const x = planSku(base({ stock: 50, putaway: 0, openPo: 200, backlog: 0, openPoEta: addDays(TODAY, 12) }), C, TODAY)
    expect(x.gapDays).toBe(7) // 12 days to ETA, 5 days of stock
    expect(x.flags).not.toContain('Open PO counted without arrival date')
  })
  it('status chips: Overdue > Order now (<=7) > Order soon (<=14) > OK', () => {
    const st = o => planSku(base({ abc: 'C', backlog: 0, putaway: 0, openPo: 0, ...o }), C, TODAY).status
    expect(st({ stock: 100 })).toBe('Overdue')
    expect(st({ stock: 300 })).toBe('Order now')   // 30 d cover: order-by in 0 d
    expect(st({ stock: 380 })).toBe('Order soon')  // 38 d: order-by 8 d
    expect(st({ stock: 440 })).toBe('OK')
    expect(STATUS_ORDER.slice(0, 4)).toEqual(['Critical', 'Overdue', 'Order now', 'Order soon'])
  })
  it('cover never negative; backlog days when backlog > stock', () => {
    const x = planSku(base({ stock: 20, putaway: 0, openPo: 0, backlog: 120 }), C, TODAY)
    expect(x.coverDays).toBe(0); expect(x.backlogDays).toBe(12); expect(backlogText(x)).toBe('backlog 12 d'); expect(coverText(x)).toBe('0 d')
    const z = planSku(base({ stock: -5, putaway: 0, openPo: 0, backlog: 30 }), C, TODAY)
    expect(z.coverDays).toBe(0); expect(coverText(z)).toBe('0 d')
    expect(backlogText(planSku(base(), C, TODAY))).toBe('')
  })
  it('cost labels: no cost / estimate; order cost null never 0', () => {
    const n = planSku(base({ unitCost: null }), C, TODAY), e = planSku(base({ costEstimate: true }), C, TODAY)
    expect(costLabel(n)).toBe('no cost'); expect(n.costKnown).toBe(false); expect(n.orderCost).toBeNull()
    expect(costLabel(e)).toBe('estimate'); expect(e.costEstimate).toBe(true); expect(costLabel(planSku(base(), C, TODAY))).toBe('')
  })
  it('daysText caps at 1 yr+', () => { expect(daysText(400)).toBe('1 yr+'); expect(daysText(40.4)).toBe('40 days'); expect(daysText(null)).toBe('–') })
  it('sortByGapLoss: gap loss desc then status', () => {
    const r = sortByGapLoss([{ gapLoss: 5, status: 'OK' }, { gapLoss: 50, status: 'Overdue' }, { gapLoss: 5, status: 'Critical' }])
    expect(r.map(x => x.gapLoss)).toEqual([50, 5, 5]); expect(r[1].status).toBe('Critical')
  })
})
