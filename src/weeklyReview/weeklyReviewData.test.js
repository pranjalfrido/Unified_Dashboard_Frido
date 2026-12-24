import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { reviewWeek, maturedWeek, weeksEndingAt, lastYearWeek, isoWeek, mondayOf, todayIST, label } from '../../scripts/weekly-review/weeks.mjs'
import { weightedPct, overallRoas, platformRoas, buildWeek, buildMatured, buildSupport, buildSupply, buildLastYear, fillReasons, validateFile, CHANNELS, d2cDiscountPct, cm2Of, pnlTableMarkdown, pnlInputWarnings } from '../../scripts/weekly-review/assemble.mjs'
import { calcOps, byWarehouse, warehouseOf } from '../../scripts/weekly-review/wbr/ops.mjs'
import { courierCuts } from '../../scripts/weekly-review/wbr/logistics.mjs'

describe('week and matured-week maths', () => {
  it('review week on Wed 9 Dec 2026 is W49, 30 Nov - 6 Dec', () => {
    expect(reviewWeek('2026-12-09')).toEqual({ week: 49, start: '2026-11-30', end: '2026-12-06' })
  })
  it('matured week on 9 Dec is W47, 16-22 Nov', () => {
    expect(maturedWeek('2026-12-09')).toEqual({ week: 47, start: '2026-11-16', end: '2026-11-22' })
  })
  it('matured week moves exactly 15 days after a Sunday', () => {
    expect(maturedWeek('2026-12-13').week).toBe(47)
    expect(maturedWeek('2026-12-14').week).toBe(48)
  })
  it('9 weeks end on the review week; last year is weekday aligned (364 days)', () => {
    const ws = weeksEndingAt(reviewWeek('2026-12-09'), 9)
    expect(ws).toHaveLength(9); expect(ws[0].week).toBe(41); expect(ws[8].week).toBe(49)
    expect(lastYearWeek(ws[8])).toEqual({ week: 49, start: '2025-12-01', end: '2025-12-07' })
    expect(new Date('2025-12-01T00:00:00Z').getUTCDay()).toBe(1) // a Monday
  })
  it('ISO weeks, IST date, label', () => {
    expect(isoWeek('2026-12-28')).toBe(53); expect(isoWeek('2027-01-04')).toBe(1)
    expect(mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(todayIST(new Date('2026-12-08T20:00:00Z'))).toBe('2026-12-09')
    expect(label({ week: 49, start: '2026-11-30', end: '2026-12-06' })).toBe('W49 (30 Nov–6 Dec)')
  })
})

// A synthetic /api/bq payload and P&L summaries (structure only; the numbers are arbitrary test values).
const ex = v => ({ rev: v * 1.18, excRev: v, netRev: v * 0.8, orders: 10 })
const bq = {
  totalRev: 1000, netRevenueCalc: 800, nOrders: 50, blendedAOV: 20, cirRev: 50, exchangeRev: 20,
  chMap: { Shopify: ex(400), Amazon: ex(300), Flipkart: ex(50), Blinkit: ex(40), Zepto: ex(10), Instamart: ex(5), Myntra: ex(20), CRED: ex(99), EBO: ex(77), offline_sales: ex(30) },
  ads: { totals: [{ platform: 'Meta', spend: 60 }, { platform: 'Google', spend: 40 }, { platform: 'Amazon', spend: 30 }, { platform: 'Flipkart', spend: 5 }, { platform: 'Blinkit', spend: 3 }, { platform: 'Zepto', spend: 1 }, { platform: 'Instamart', spend: 1 }, { platform: 'Myntra', spend: 10 }] },
}
const pnl = {
  shopify: { net: 320, cm1: 160, cm2: 60, spend: 100 }, amazon: { net: 240, cm1: 80, cm2: 50, spend: 30 }, flipkart: { net: 40, cm1: 10, cm2: 4, spend: 5 },
  blinkit: { net: 32, cm1: 8, cm2: 5, spend: 3 }, zepto: { net: 8, cm1: 1, cm2: 0, spend: 1 }, instamart: { net: 4, cm1: 1, cm2: -1, spend: 1 },
  offline: { net: 24, cm1: 9, cm2: 9, spend: null }, // even if the page gave a number, Offline must stay CM1-only
}
const wk = { week: 49, start: '2026-11-30', end: '2026-12-06' }

describe('International is its own channel, not inside D2C (B1)', () => {
  it('the International row reads chMap.International; D2C and the ROAS numerator read India only', () => {
    const b2 = { ...bq, chMap: { ...bq.chMap, International: ex(5) } }
    const w = buildWeek({ week: wk, label: 'W49', bq: b2, pnl, customer: null })
    expect(w.channels.International.gross).toBeCloseTo(5 * 1.18, 9)
    expect(w.channels.D2C.gross).toBeCloseTo(bq.chMap.Shopify.rev, 9)
    expect(overallRoas(b2.chMap, bq.ads.totals)).toBeCloseTo(overallRoas(bq.chMap, bq.ads.totals), 12)
  })
})

describe('weighted CM2 and ROAS', () => {
  it('CM2 % = total CM2 / total net of the 6 channels (not an average of channel %)', () => {
    const w = buildWeek({ week: wk, label: 'W49', bq, pnl, customer: null })
    const six = ['D2C', 'Amazon', 'Flipkart', 'Blinkit', 'Instamart', 'Zepto']
    const cm2 = six.reduce((s, k) => s + w.channels[k].cm2, 0), net = six.reduce((s, k) => s + w.channels[k].net, 0)
    expect(w.totals.cm2).toBeCloseTo(cm2, 9); expect(w.totals.cm2Net).toBeCloseTo(net, 9)
    expect(w.totals.cm2Pct).toBeCloseTo((cm2 / net) * 100, 9)
    const avgOfPct = six.reduce((s, k) => s + (w.channels[k].cm2 / w.channels[k].net) * 100, 0) / six.length
    expect(Math.abs(w.totals.cm2Pct - avgOfPct)).toBeGreaterThan(0.1) // proves it is weighted
  })
  it('Offline Sales is CM1 only, incomplete channels are revenue only, CM1 total uses all 7', () => {
    const w = buildWeek({ week: wk, label: 'W49', bq, pnl, customer: null })
    expect(w.channels['Offline Sales'].cm1).toBe(9); expect(w.channels['Offline Sales'].cm2).toBeNull()
    for (const k of ['EBO', 'CRED', 'Firstcry', 'Myntra', 'International']) { expect(w.channels[k].cm1).toBeNull(); expect(w.channels[k].cm2).toBeNull() }
    expect(w.channels.CRED.gross).toBeCloseTo(99 * 1.18, 6)
    expect(w.totals.cm1).toBe(160 + 80 + 10 + 8 + 1 + 1 + 9)
    expect(w.totals.cm1Pct).toBeCloseTo((w.totals.cm1 / (320 + 240 + 40 + 32 + 8 + 4 + 24)) * 100, 9)
    expect(w.d2cCm2Pct).toBeCloseTo((60 / 320) * 100, 9)
  })
  it('ROAS equals the Overview overallRoas formula (7 channels ex-GST / all ad spend; CRED, EBO, Offline not counted)', () => {
    const expected = (400 + 300 + 40 + 10 + 5 + 20 + 50) / (60 + 40 + 30 + 5 + 3 + 1 + 1 + 10)
    expect(overallRoas(bq.chMap, bq.ads.totals)).toBeCloseTo(expected, 9)
    const w = buildWeek({ week: wk, label: 'W49', bq, pnl, customer: null })
    expect(w.ads.roas).toBeCloseTo(expected, 9)
    expect(overallRoas(bq.chMap, [])).toBeNull()
  })
  it('ROAS by platform: Myntra on its own, Quick-com + others = Blinkit, Zepto, Instamart', () => {
    const p = platformRoas(bq.chMap, bq.ads.totals)
    expect(p['Meta + Google'].roas).toBeCloseTo(400 / 100, 9)
    expect(p['Quick-com + others'].spend).toBe(5); expect(p['Quick-com + others'].roas).toBeCloseTo(55 / 5, 9)
    expect(p.Myntra.roas).toBeCloseTo(20 / 10, 9)
  })
  it('weightedPct ignores channels without the figure', () => {
    expect(weightedPct([{ cm2: 10, net: 100 }, { cm2: null, net: 900 }], 'cm2').pct).toBeCloseTo(10, 9)
    expect(weightedPct([], 'cm2').pct).toBeNull()
  })
})

// A complete synthetic file, run through the same reason-filler and validator the generator uses.
const wbr = (v = 0.5) => ({ value: v, num: 1, den: 2 })
function sampleFile({ broken = false } = {}) {
  const customer = { kpis: { cac: 460, newCustomers: 45200, repeatRevenueRate: 0.382, repeatRate: 0.339 } }
  const weeks = [buildWeek({ week: wk, label: 'W49', bq: broken ? null : bq, pnl: broken ? null : pnl, customer: broken ? null : customer, errors: broken ? { bq: 'boom' } : {} })]
  const ops = { OP01: wbr(100), 'OP01.1': wbr(40), 'OP01.2': wbr(60), OP05: wbr(0.9), OP04: wbr(0.95), 'OP04.2': wbr(3), OP06: wbr(0.8), CN02: wbr(0.03), OP03S: wbr(0.02) }
  const lg = { LG05L: wbr(0.056), LG12: wbr(0.93), LG06: wbr(0.1), LG01: wbr(0.9), LG02: wbr(0.7), LG08: wbr(0.8), LG10: wbr(0.1), LG11: wbr(0.7) }
  const ret = { RE02: wbr(0.169), EX02: wbr(0.06), RV04: wbr(0.5), RV02: wbr(0.9), RF01: wbr(0.7), EF02: wbr(0.8) }
  const opsRows = synthOrders(300), cut0 = CUT
  ops._byWarehouse = byWarehouse(opsRows, cut0, { start: '2026-11-16' })
  lg._byCourier = courierCuts(synthCourierRows())
  const matured = [buildMatured({ week: { week: 47, start: '2026-11-16', end: '2026-11-22' }, label: 'W47', cutoff: '2026-12-09 10:00:00', ops, logi: lg, ret })]
  const inv = { asOf: '2026-12-09T09:00:00Z', avgSaleWindow: { start: '2026-12-02', end: '2026-12-08' }, summary: { doi: 51 }, skus: [{ sku: 'A', skuKey: 'A', subCategory: 'S', totalInvt: 1000, avgSale: 10, orderAllocation: 5, doi: 100, locations: [{ location: 'PNQ', totalInvt: 30, avgSale: 10, doi: 3 }] }] }
  const supply = buildSupply({ week: wk, inv, cogsRows: [{ sku: 'A', month: '2026-11-01', cogs: 100, subCategory: 'S' }], inward: { weekly: [{ date: '2026-11-30', qtyReceived: 500 }] }, oos: { skus: [{ dailyLoss: 100, daysOos: 20 }] }, products: [{ sku: 'a', rev: 5000, qty: 50, asp: 100 }] })
  return {
    asOf: '2026-12-09T00:00:00Z', reviewWeek: { ...wk }, maturedWeek: { week: 47 }, weeks,
    lastYear: [buildLastYear({ week: { week: 49, start: '2025-12-01', end: '2025-12-07' }, bq })],
    matured, supply, support: buildSupport({ week: wk, supp: { CS03: { value: 24.1 }, 'CS05.c0': { value: 0.8667 }, CS08: { value: 0.084 } } }),
    sources: { blocks: {} },
  }
}

// ── synthetic WBR inputs (structure only; seeded, no real data) ─────────────────────────────────────────────
const H = 3600000
const CUT = Date.parse('2026-12-09T10:00:00+05:30')
function rng(seed) { let x = seed; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296 } }
function synthOrders(n, seed = 7) {
  const r = rng(seed), cities = ['Pune', 'Delhi', 'Gurgaon', 'Bhiwandi', 'Bangalore', 'Kolkata', 'Chennai', 'Hyderabad', 'Jaipur', null]
  const base = Date.parse('2026-11-16T05:00:00+05:30')
  const rows = []
  for (let i = 0; i < n; i++) {
    const c = base + Math.floor(r() * 6 * 24) * H
    const noAwb = r() < 0.08, delay = r() < 0.2 ? 30 + r() * 80 : r() * 20
    const fc = noAwb ? null : c + delay * H
    const cancelled = r() < 0.06
    const delivered = fc && !cancelled && r() < 0.8
    rows.push({
      c, x: cancelled ? c + r() * 50 * H : null, units: 1 + Math.floor(r() * 3), cod: r() < 0.4, ppcod: false, nopay: false,
      n: noAwb ? 0 : 1, ns: noAwb ? 0 : 1, fc, nl: noAwb ? 0 : 1, llc: fc, lad: !!delivered, lld: delivered ? fc + (30 + r() * 100) * H : null,
      flp: fc ? fc + 5 * H : null, wh_city: noAwb ? null : cities[Math.floor(r() * cities.length)],
    })
  }
  return rows
}
function synthCourierRows(seed = 3) {
  const r = rng(seed), out = []
  for (const courier of ['Bluedart', 'Delhivery', 'Ekart', 'Shadowfax']) for (const cod of [false, true]) {
    const n = 200 + Math.floor(r() * 800), nc = Math.floor(n * 0.97)
    out.push({ cod, courier, n, nc, l1_den: Math.floor(nc * 0.9), l1_num: Math.floor(nc * 0.7), l2_den: Math.floor(nc * 0.6), l2_num: Math.floor(nc * 0.3), l6_den: Math.floor(nc * 0.8), l6_num: Math.floor(nc * 0.2), l8_den: Math.floor(nc * 0.7), l8_num: Math.floor(nc * 0.5), rto_live: Math.floor(nc * 0.08) })
  }
  return out
}

describe('cuts add up to the totals (same definitions, same matured denominators)', () => {
  const P = { start: '2026-11-16' }
  it('warehouse groups add up to the overall orders, processed <= 24 h, OOS-blocked and cancellations', () => {
    const rows = synthOrders(1500)
    const all = calcOps(rows, CUT, P), groups = byWarehouse(rows, CUT, P)
    const sum = f => groups.reduce((s, g) => s + f(g), 0)
    expect(sum(g => g.orders.value)).toBe(all.OP01.value)
    expect(sum(g => g.OP05.num)).toBe(all.OP05.num); expect(sum(g => g.OP05.den)).toBe(all.OP05.den)
    expect(sum(g => g['OP04.2'].value)).toBe(all['OP04.2'].value)
    expect(sum(g => g.CN01.value)).toBe(all.CN01.value)
    expect(all.OP05.den).toBeGreaterThan(0); expect(all['OP04.2'].value).toBeGreaterThan(0); expect(all.CN01.value).toBeGreaterThan(0)
    // every rate equals its numerator over its own denominator
    for (const g of groups) if (g.OP05.den) expect(g.OP05.value).toBeCloseTo(g.OP05.num / g.OP05.den, 12)
  })
  it('a warehouse group uses exactly the totals logic: one group holding every order reproduces the totals', () => {
    const rows = synthOrders(400, 11).map(o => ({ ...o, wh_city: 'Pune' }))
    const all = calcOps(rows, CUT, P), g = byWarehouse(rows, CUT, P)
    expect(g).toHaveLength(1)
    expect(g[0].OP05).toEqual(all.OP05); expect(g[0]['OP04.2']).toEqual(all['OP04.2']); expect(g[0].CN02).toEqual(all.CN02)
  })
  it('warehouse mapping follows api/logistics.js pickup cities; no AWB is its own group', () => {
    expect(['Delhi', 'GURGAON', 'Haryana', 'Bhiwandi', 'maval', 'Bengaluru', 'Howrah', 'chennai', 'Hyderabad', 'Jaipur', null].map(warehouseOf))
      .toEqual(['GGN', 'GGN', 'GGN', 'MUM', 'PNQ', 'BLR', 'KOL', 'CHN', 'HYD', 'Other', 'No AWB'])
  })
  it('courier counts add up to the totals and rates use the WBR numerators / denominators', () => {
    const agg = synthCourierRows()
    const cuts = courierCuts(agg.filter(r => r.courier !== undefined))
    // the courier query groups by courier only: collapse the synthetic cod split first
    const byC = {}
    for (const r of agg) { const o = (byC[r.courier] ||= { courier: r.courier }); for (const [k, v] of Object.entries(r)) if (typeof v === 'number') o[k] = (o[k] || 0) + v }
    const merged = courierCuts(Object.values(byC))
    const tot = k => agg.reduce((s, r) => s + r[k], 0)
    const sum = f => merged.reduce((s, c) => s + f(c), 0)
    expect(sum(c => c.shipments.value)).toBe(tot('n'))
    expect(sum(c => c.LG01.num)).toBe(tot('l1_num')); expect(sum(c => c.LG01.den)).toBe(tot('l1_den'))
    expect(sum(c => c.LG02.num)).toBe(tot('l2_num')); expect(sum(c => c.LG02.den)).toBe(tot('l2_den'))
    expect(sum(c => c.LG06.num)).toBe(tot('l6_num')); expect(sum(c => c.LG06.den)).toBe(tot('l6_den'))
    expect(sum(c => c.LG08.num)).toBe(tot('l8_num')); expect(sum(c => c.LG08.den)).toBe(tot('l8_den'))
    expect(sum(c => c.LG05L.num)).toBe(tot('rto_live')); expect(sum(c => c.LG05L.den)).toBe(tot('nc'))
    expect(cuts.length).toBe(8)
    const bc = merged.find(c => c.courier === 'Bluedart')
    expect(bc.LG01.value).toBeCloseTo(bc.LG01.num / bc.LG01.den, 12)
  })
  it('the file rows: shares add to 100%, cost per order stays null', () => {
    const w = buildMatured({ week: { week: 47, start: 'a', end: 'b' }, label: 'W47', cutoff: 'c', ops: { _byWarehouse: byWarehouse(synthOrders(500), CUT, P) }, logi: { _byCourier: courierCuts(synthCourierRows()) }, ret: {} })
    expect(w.byWarehouse.reduce((s, x) => s + x.orderSharePct, 0)).toBeCloseTo(100, 9)
    expect(w.byCourier.reduce((s, x) => s + x.sharePct, 0)).toBeCloseTo(100, 9)
    expect(w.byCourier.every(c => c.costPerOrder === null)).toBe(true)
    expect(w.byCourier[0].rtoPct).toBeGreaterThan(0)
  })
})

describe('D2C discount % and Flipkart gross', () => {
  it('d2cDiscountPct = order-weighted mean of the per-order discount %, price-less orders left out', () => {
    const c = { discountDist: [{ bucket: '0%', totalOrders: 100, avgDiscPct: 0 }, { bucket: '10–20%', totalOrders: 50, avgDiscPct: 15 }, { bucket: '30%+', totalOrders: 50, avgDiscPct: 40 }, { bucket: 'No Price Data', totalOrders: 999, avgDiscPct: 0 }] }
    expect(d2cDiscountPct(c)).toBeCloseTo((0 * 100 + 15 * 50 + 40 * 50) / 200, 9)
    expect(d2cDiscountPct({ discountDist: [] })).toBeNull(); expect(d2cDiscountPct(null)).toBeNull()
    const w = buildWeek({ week: wk, label: 'W49', bq, pnl, customer: c })
    expect(w.d2cDiscountPct).toBeCloseTo(13.75, 9); expect('discountPct' in w).toBe(false)
  })
  it("Flipkart weekly gross is the P&L page's own gross; other channels keep the payload figure; fallback when the P&L failed", () => {
    const pg = { ...pnl, flipkart: { ...pnl.flipkart, gross: 123456 } }
    const w = buildWeek({ week: wk, label: 'W49', bq, pnl: pg, customer: null })
    expect(w.channels.Flipkart.gross).toBe(123456)
    expect(w.channels.Amazon.gross).toBeCloseTo(300 * 1.18, 9)
    const f = buildWeek({ week: wk, label: 'W49', bq, pnl: null, customer: null })
    expect(f.channels.Flipkart.gross).toBeCloseTo(50 * 1.18, 9)
  })
})

describe('schema', () => {
  it('every field is a finite number / string / boolean / object / null, and every null has a reason', () => {
    const f = sampleFile(); f.sources.reasons = fillReasons(f)
    expect(validateFile(f)).toEqual([])
    expect(f.sources.reasons['weeks[].channels.Offline Sales.cm2']).toMatch(/CM1 only/)
    expect(f.sources.reasons['weeks[].d2cDiscountPct']).toBeTruthy()
    expect(f.sources.reasons['supply.inwardVendors']).toBeTruthy()
  })
  it('a failed source gives nulls with the error as the reason, never a number', () => {
    const f = sampleFile({ broken: true }); f.sources.reasons = fillReasons(f)
    expect(validateFile(f)).toEqual([])
    expect(f.weeks[0].gross).toBeNull(); expect(f.weeks[0].ads.roas).toBeNull()
    expect(f.sources.reasons['weeks[].gross']).toMatch(/boom/)
  })
  it('flags a null without a reason and a missing top-level field', () => {
    const f = sampleFile(); f.sources.reasons = {}
    expect(validateFile(f).some(p => p.startsWith('null without reason'))).toBe(true)
    const g = sampleFile(); g.sources.reasons = fillReasons(g); delete g.supply
    expect(validateFile(g)).toContain('missing top-level field: supply')
  })
  it('flags non-finite numbers', () => {
    const f = sampleFile(); f.sources.reasons = fillReasons(f); f.weeks[0].gross = NaN
    expect(validateFile(f).some(p => p.startsWith('non-finite'))).toBe(true)
  })
  it('matured values are percents; WhatsApp reply is converted from hours to minutes', () => {
    const f = sampleFile()
    expect(f.matured[0].logistics.rtoPct).toBeCloseTo(5.6, 9)
    expect(f.matured[0].fulfilment.oosBlockedOrders).toBe(3)
    expect(f.support.whatsappFirstReplyMin).toBeCloseTo(52, 1)
    expect(f.support.callAbandonmentPct).toBeCloseTo(8.4, 9)
  })
  it('supply: stock value, excess beyond 45 days, top sellers running low', () => {
    const s = sampleFile().supply
    expect(s.stockValue).toBe(100000); expect(s.stockValueCoveragePct).toBe(100)
    expect(s.excessValue).toBe((1000 - 45 * 10) * 100) // denominator = ceil(max(10, 5)) = 10
    expect(s.inwardUnits).toBe(500); expect(s.oosLoss).toBe(100 * 7)
    expect(s.topSellersLow).toEqual([{ sku: 'A', product: 'S', warehouse: 'PNQ', stock: 30, salesPerDay: 10, daysLeft: 3, revenueAtRiskPerWeek: (7 - 3) * 10 * 100 }])
  })
  it('generator schema covers every channel', () => { expect(CHANNELS).toHaveLength(12) })
})

describe('the committed sample shape', () => {
  it('weekly-review.json, when present, passes the schema', () => {
    let f = null
    try { f = JSON.parse(readFileSync(new URL('../../public/weekly-review.json', import.meta.url), 'utf8')) } catch { /* not generated yet */ }
    if (f) expect(validateFile(f)).toEqual([])
  })
})

describe('CM2 = CM1 - marketing spend (P&L page, W49 D2C, 30 Nov - 6 Dec)', () => {
  // The P&L page's D2C tab for W49: net 7.17 Cr, CM1 2.43 Cr (33.9%), marketing spend 2.39 Cr, CM2 4.09 L (0.6%).
  const W49 = { net: 71_700_000, cm1: 24_309_000, spend: 23_900_000 }
  it('CM2 is CM1 minus spend, CM2 % is CM2 over net', () => {
    const m = cm2Of(W49)
    expect(m.cm2).toBe(409_000)
    expect(m.cm2 / 1e5).toBeCloseTo(4.09, 2)
    expect(m.cm2Pct).toBeCloseTo(0.57, 2)
    expect(m.cm2Pct.toFixed(1)).toBe('0.6')
    expect(m.cm1Pct.toFixed(1)).toBe('33.9')
  })
  it('is null, not zero, when CM1 or spend is unknown', () => {
    expect(cm2Of({ ...W49, spend: null }).cm2).toBeNull()
    expect(cm2Of({ ...W49, cm1: null }).cm2Pct).toBeNull()
  })
  it('the weekly file takes D2C CM2 from the page: 0.6%, not 16.7%', () => {
    const pnl = { shopify: { net: W49.net, gross: 101_700_000, cm1: W49.cm1, spend: W49.spend, cm2: 409_000 } }
    const w = buildWeek({ week: { week: 49, start: '2026-11-30', end: '2026-12-06' }, label: 'W49', bq: null, pnl, customer: null })
    expect(w.channels.D2C.cm2).toBe(409_000)
    expect(w.d2cCm2Pct).toBeCloseTo(0.57, 2)
  })
  it('overall CM2 % is total CM2 over total net of the channels that have it (never an average of %)', () => {
    const ch = [{ net: 71_700_000, cm2: 409_000 }, { net: 27_700_000, cm2: 5_300_000 }, { net: 10_000_000, cm2: null }]
    const t = weightedPct(ch, 'cm2')
    expect(t.sum).toBe(5_709_000); expect(t.net).toBe(99_400_000)
    expect(t.pct).toBeCloseTo(5.743, 2)
  })
  it('the run-summary table shows each channel and the weighted row', () => {
    const pnl = { shopify: { gross: 101_700_000, net: W49.net, cogs: 32_800_000, cm1: W49.cm1, spend: W49.spend, cm2: 409_000 }, offline: { gross: 5e6, net: 4e6, cogs: 1e6, cm1: 1e6, spend: null, cm2: null }, amazon: { error: 'x' } }
    const md = pnlTableMarkdown({ label: 'W49', pnl })
    expect(md).toContain('| D2C | 10.17 | 7.17 | 3.28 | 2.43 | 33.9% | 2.39 | 0.04 | 0.6% |')
    expect(md).toContain('| Offline Sales |'); expect(md).toContain('n/a')
    expect(md).toContain('| Amazon | - |')
    expect(md).toContain('**All (weighted)**')
  })
  it('flags a SnD share that means the rate card is missing', () => {
    expect(pnlInputWarnings({ shopify: { sndPct: 4.3 } }, 'W49')).toHaveLength(1)
    expect(pnlInputWarnings({ shopify: { sndPct: 20.4 }, amazon: { error: 'x' } }, 'W49')).toEqual([])
  })
})
