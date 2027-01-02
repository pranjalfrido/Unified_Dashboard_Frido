import { describe, it, expect } from 'vitest'
import { applyMarketing } from './ui/marketingUi.jsx'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'
import { cookSummary } from './marginFixture.js'
import { defaultControls, planAll, planSku, withSkuOverride } from './plan.js'
import {
  NO_LIFT_TEXT, marketingProducts, productPushState, productToggleSkus, lastPushText,
  monthOptions, seasonFor, projectSku, supportStatus, marketingRows, filterMarketingRows, parseMarketingCsv, exportMarketingCsv, marketingSummary, monthFromKey, rankRows,
} from './marketing.js'

const month = monthFromKey('2027-01')
const plan = planAll(S, defaultControls(), TODAY)
const sku = id => S.skus.find(s => s.sku === id)
const row = id => plan.bySku[id]
const rows = (entries = {}) => marketingRows(S, plan.rows, { month, today: TODAY, entries })
const byId = (rs, id) => rs.find(r => r.sku === id)

describe('months and season', () => {
  it('starts next month, handles the year end', () => {
    const o = monthOptions('2026-12-30', 3)
    expect(o.map(m => m.key)).toEqual(['2027-01', '2027-02', '2027-03'])
    expect(o[0]).toMatchObject({ label: 'Jan 2027', days: 31, start: '2027-01-01', end: '2027-01-31' })
    expect(o[1].days).toBe(28)
    expect(monthOptions('2027-01-15', 1)[0].key).toBe('2027-02')
    expect(monthOptions('2026-12-30').length).toBe(6)
  })
  it('seasonFor reads the calendar month, falls back to 1', () => {
    expect(seasonFor(S, 'Pillows', '2027-12')).toBe(1.35)
    expect(seasonFor(S, 'Pillows', month)).toBe(1.15)
    expect(seasonFor(S, 'Nope', '2027-01')).toBe(1)
    expect(seasonFor({}, 'Pillows', '2027-01')).toBe(1)
  })
})

describe('projection and uplift fallback', () => {
  it('base = forecast rate x days x season; push = base x own uplift', () => {
    const p = projectSku(sku('ORT-HEEL-PROT'), row('ORT-HEEL-PROT'), month, { summary: S })
    expect(p.base).toBeCloseTo(32 * 31 * 1.0)
    expect(p.x).toBe(1.8); expect(p.xFrom).toBe('sku'); expect(p.estimated).toBe(false)
    expect(p.push).toBeCloseTo(p.base * 1.8)
    expect(p.pushRev).toBeCloseTo(p.push * 549)
    const t = projectSku(sku('PIL-TRAVEL-NECK'), row('PIL-TRAVEL-NECK'), month, { summary: S })
    expect(t.base).toBeCloseTo(12 * 31 * 1.15)
  })
  it('falls back: sku -> sub-category -> 1.5 default (flagged estimated); marketing uplift wins', () => {
    const sc = projectSku(sku('SLIDE-GRY-L'), row('SLIDE-GRY-L'), month, { summary: S })
    expect(sc).toMatchObject({ x: 1.6, xFrom: 'subcategory', estimated: true })
    const d = projectSku(sku('FIL-WRIST'), row('FIL-WRIST'), month, { summary: S })
    expect(d).toMatchObject({ x: 1.5, xFrom: 'default', estimated: true })
    const missing = { ...sku('FIL-WRIST'), push: undefined }
    expect(projectSku(missing, row('FIL-WRIST'), month, { summary: S }).xFrom).toBe('default')
    const o = projectSku(sku('ORT-HEEL-PROT'), row('ORT-HEEL-PROT'), month, { summary: S, uplift: 3 })
    expect(o).toMatchObject({ x: 3, xFrom: 'entry', estimated: true })
  })
})

describe('no response (measured uplift below 1)', () => {
  const half = { ...S, skus: S.skus.map(s => (s.sku === 'ORT-HEEL-PROT' ? { ...s, push: { x: 0.5, from: 'sku' } } : s.sku === 'KNEE-BLK-M' ? { ...s, push: { x: 0.8, from: 'subcategory' } } : s)) }
  const hp = planAll(half, defaultControls(), TODAY)
  it('with-push never below base; flagged noResponse; never suggested', () => {
    const p = projectSku(half.skus.find(s => s.sku === 'ORT-HEEL-PROT'), hp.bySku['ORT-HEEL-PROT'], month, { summary: half })
    expect(p.push).toBeCloseTo(p.base); expect(p.x).toBe(1); expect(p.measuredX).toBe(0.5); expect(p.noResponse).toBe(true)
    const rs2 = marketingRows(half, hp.rows, { month, today: TODAY })
    const r = byId(rs2, 'ORT-HEEL-PROT'); expect(r.list).toBe('other'); expect(r.noResponse).toBe(true); expect(r.reasons.join(' ')).toMatch(/no response in the last 12 months/)
    expect(byId(rs2, 'KNEE-BLK-M').list).not.toBe('suggest')
    expect(rs2.filter(x => x.noResponse && x.list === 'suggest')).toEqual([])
  })
  it('planning rate uses uplift floored at 1', () => {
    const c = { ...defaultControls(), marketing: { month: '2027-01', entries: { 'ORT-HEEL-PROT': { push: true } } } }
    const r = planSku(half.skus.find(s => s.sku === 'ORT-HEEL-PROT'), c, TODAY, half)
    expect(r.marketingX).toBe(1); expect(r.rate).toBeCloseTo(32 * seasonFor(half, 'Orthotics', '2027-01') / 1.1)
  })
})

describe('support status', () => {
  const mkRow = (o = {}) => ({ stock: 0, putaway: 0, backlog: 0, openPo: 0, poSuspect: false, inboundEta: null, notForSale: false, ...o })
  const run = (r, base = 100, push = 150) => supportStatus(r, { push: { x: 1.5 } }, month, push, TODAY, { baseUnits: base })
  it('yes when stock + inbound covers the push', () => {
    expect(run(mkRow({ stock: 100, openPo: 60, inboundEta: '2027-01-20' }))).toMatchObject({ status: 'yes', runsOut: null, stockPlusInbound: 160, inbound: 60 })
  })
  it('partly between base and push, with a runs-out date', () => {
    const s = run(mkRow({ stock: 124 }))   // push 150/31 per day -> 124 lasts 25 days
    expect(s.status).toBe('partly'); expect(s.runsOut).toBe('2027-01-26')
  })
  it('no below base, not for sale, or backlog >= stock', () => {
    expect(run(mkRow({ stock: 50 })).status).toBe('no')
    expect(run(mkRow({ stock: 500, notForSale: true })).status).toBe('no')
    expect(run(mkRow({ stock: 100, backlog: 100 })).status).toBe('no')
  })
  it('PO after month end, without ETA, or suspect is not counted', () => {
    expect(run(mkRow({ stock: 50, openPo: 500, inboundEta: '2027-02-02' })).inbound).toBe(0)
    expect(run(mkRow({ stock: 50, openPo: 500, inboundEta: null })).inbound).toBe(0)
    expect(run(mkRow({ stock: 50, openPo: 500, inboundEta: '2027-01-05', poSuspect: true })).status).toBe('no')
    expect(run(mkRow({ stock: 50, openPo: 500, inboundEta: '2027-01-05' })).status).toBe('yes')
    expect(run(mkRow({ stock: 50, openPo: 500, inboundEta: '2026-12-01' })).inbound).toBe(500)   // late PO counts
  })
})

describe('lists', () => {
  const rs = rows()
  it('never suggests not-for-sale; low stock / gap / suspect PO go to Dont push', () => {
    expect(byId(rs, 'SPARE-CASTOR-WHEEL').list).toBe('other')
    expect(rs.filter(r => r.notForSale && r.list === 'suggest')).toEqual([])
    expect(byId(rs, 'RF-PO-SUSPECT').list).toBe('dont')
    expect(byId(rs, 'VAJRA-GC-BLK').list).toBe('dont')
    expect(byId(rs, 'RF-BACKLOG').list).toBe('dont')
    expect(byId(rs, 'RF-GAP-C').list).toBe('dont')
  })
  it('suggests supported, responsive, good-margin SKUs', () => {
    const h = byId(rs, 'ORT-HEEL-PROT')
    expect(h.list).toBe('suggest'); expect(h.reasons.join(' ')).toMatch(/Ads lift/)
    expect(h).not.toHaveProperty('cm1Pct'); expect(h).not.toHaveProperty('potentialMargin')
  })
  it('excess / slow stock with support is suggested; low response alone is not', () => {
    expect(byId(rs, 'CUS-SEAT-CLASSIC').list).toBe('other')   // measured 1.05x: never, even as excess
    expect(byId(rs, 'CUS-SEAT-CLASSIC').reasons[0]).toMatch(/only 1.1x|lift/)
    const ex = S.skus.map(s => (s.sku === 'CUS-SEAT-CLASSIC' ? { ...s, push: { x: 1.5, from: 'default' } } : s))
    const sum = { ...S, skus: ex }
    const e = byId(marketingRows(sum, planAll(sum, defaultControls(), TODAY).rows, { month, today: TODAY }), 'CUS-SEAT-CLASSIC')
    expect(e.list).toBe('suggest'); expect(e.reasons[0]).toMatch(/Excess/)   // default estimate still allowed for excess
    expect(byId(rs, 'FIL-WRIST').list).not.toBe('suggest')   // default (estimated) uplift is not a measured response
  })
  it('tiny sellers and dead SKUs are never suggested; rows expose gainRev', () => {
    expect(byId(rs, 'FW-SLIDE-OLD').list).not.toBe('suggest')
    expect(byId(rs, 'FIL-DORMANT-BAG').list).not.toBe('suggest')
    const tiny = S.skus.map(s => (s.sku === 'ORT-HEEL-PROT' ? { ...s, rates: { ...s.rates, forecast: 0.2 } } : s))
    const sum = { ...S, skus: tiny }
    expect(byId(marketingRows(sum, planAll(sum, defaultControls(), TODAY).rows, { month, today: TODAY }), 'ORT-HEEL-PROT').list).not.toBe('suggest')
    const h = byId(rs, 'ORT-HEEL-PROT'); expect(h.gainRev).toBeCloseTo(h.pushRev - h.baseRev)
  })
  it('margin: below floor is not suggested when margin is known; ignored when absent', () => {
    const lowM = S.skus.map(s => (s.sku === 'KNEE-BLK-L' ? { ...s, cm1PerUnit: 50 } : s))
    const sum = cookSummary({ ...S, skus: lowM })      // the page sees the server's badge ladder, never the cm fields
    const p = planAll(sum, defaultControls(), TODAY)
    expect(byId(marketingRows(sum, p.rows, { month, today: TODAY }), 'KNEE-BLK-L').list).toBe('other')
    const noM = cookSummary({ ...S, skus: S.skus.map(s => ({ ...s, cm1PerUnit: undefined, cm2PerUnit: undefined })) })
    const rr = byId(marketingRows(noM, planAll(noM, defaultControls(), TODAY).rows, { month, today: TODAY }), 'KNEE-BLK-L')
    expect(rr.list).toBe('suggest')
  })
  it('filters', () => {
    expect(filterMarketingRows(rs, { list: 'dont' }).every(r => r.list === 'dont')).toBe(true)
    expect(filterMarketingRows(rs, { category: 'Footwear', q: 'cloud' }).every(r => r.subCategory === 'Cloud Slides')).toBe(true)
    expect(filterMarketingRows(rs, { q: 'heel-prot' }).length).toBe(1)
    expect(filterMarketingRows(rs, {}).length).toBe(rs.length)
  })
  it('label is SKU code · sub-category', () => { expect(byId(rs, 'KNEE-BLK-M').label).toBe('KNEE-BLK-M · Active Knee Cap Support') })
})

describe('summary tile', () => {
  it('counts pushed and those needing stock', () => {
    const entries = { 'ORT-HEEL-PROT': { push: true }, 'VAJRA-GC-BLK': { push: true }, 'FIL-WRIST': { push: false } }
    const m = marketingSummary(S, plan.rows, { month, entries, today: TODAY })
    expect(m.pushed).toBe(2); expect(m.needMoreStock).toBe(1); expect(m.no).toBe(1); expect(m.pushUnits).toBeGreaterThan(0)
  })
})

describe('CSV', () => {
  const parse = t => parseMarketingCsv(t, { summary: S, month })
  it('imports good rows, handles BOM, CRLF, quotes, case-insensitive header', () => {
    const t = '\uFEFFSKU,Month,Push,Ad_Spend,Uplift,Note\r\nORT-HEEL-PROT,2027-01,yes,"50,000",2.2,"big, bold"\r\nFIL-WRIST,2027-01,no,,,\r\n'
    const { entries, report } = parse(t)
    expect(report).toMatchObject({ rows: 2, ok: 2, skipped: 0, errors: [] })
    expect(entries['ORT-HEEL-PROT']).toEqual({ push: true, adSpend: 50000, uplift: 2.2, note: 'big, bold' })
    expect(entries['FIL-WRIST'].push).toBe(false)
  })
  it('reports every kind of error with line and field', () => {
    const t = ['sku,month,push,ad_spend,uplift', 'NOPE,2027-01,yes,,', 'ORT-HEEL-PROT,Jan,yes,,', 'ORT-HEEL-PROT,2027-01,maybe,,', 'ORT-HEEL-PROT,2027-01,yes,-5,', 'ORT-HEEL-PROT,2027-01,yes,abc,', 'ORT-HEEL-PROT,2027-01,yes,,0.5', 'ORT-HEEL-PROT,2027-01,yes,,11', 'SPARE-CASTOR-WHEEL,2027-01,push,,'].join('\n')
    const { entries, report } = parse(t)
    expect(entries).toEqual({})
    expect(report.ok).toBe(0)
    expect(report.errors.map(e => [e.line, e.field])).toEqual([[2, 'SKU'], [3, 'month'], [4, 'push'], [5, 'ad_spend'], [6, 'ad_spend'], [7, 'uplift'], [8, 'uplift'], [9, 'push']])
  })
  it('other month skipped with a warning; duplicates: last wins with a warning', () => {
    const t = 'sku,month,push,ad_spend,uplift\nFIL-WRIST,2027-02,yes,,\nFIL-WRIST,2027-01,yes,,\nFIL-WRIST,2027-01,no,,'
    const { entries, report } = parse(t)
    expect(report.skipped).toBe(1); expect(report.ok).toBe(1); expect(report.rows).toBe(3)
    expect(entries['FIL-WRIST'].push).toBe(false)
    expect(report.warnings.length).toBe(2)
  })
  it('missing columns / empty file', () => {
    expect(parse('sku,push\nA,yes').report.errors[0].message).toMatch(/month/)
    expect(parse('').report.errors.length).toBe(1)
  })
  it('export has no cost / margin / rupee columns and round-trips', () => {
    const entries = { 'ORT-HEEL-PROT': { push: true, adSpend: 1000, uplift: 2 } }
    const csv = exportMarketingCsv(rows(entries), month)
    const head = csv.split('\n')[0]
    expect(head).toBe('sku,product,sku_name,month,base_units,push_units,push,ad_spend,uplift,support,stock_plus_inbound,last_push_lift,note')
    expect(head).not.toMatch(/cost|cm1|margin|rev/i)
    const back = parse(csv)
    expect(back.entries['ORT-HEEL-PROT']).toMatchObject({ push: true, adSpend: 1000, uplift: 2 })
    expect(back.report.errors).toEqual([])
  })
})

describe('push -> planning rate link', () => {
  const entries = { 'ORT-HEEL-PROT': { push: true } }
  const ctl = (extra = {}) => ({ ...defaultControls(), marketing: { month: '2027-01', entries }, ...extra })
  const base = planSku(sku('ORT-HEEL-PROT'), defaultControls(), TODAY, S)
  it('push raises rate and order qty; formula = rate x season ratio x uplift', () => {
    const r = planSku(sku('ORT-HEEL-PROT'), ctl(), TODAY, S)
    const ratio = seasonFor(S, 'Orthotics', '2027-01') / 1.1    // Dec ORT = 1.10
    expect(r.rate).toBeCloseTo(32 * ratio * 1.8)
    expect(r.rate).toBeGreaterThan(base.rate)
    const w = planSku(sku('FIL-WRIST'), { ...defaultControls(), marketing: { month: '2027-01', entries: { 'FIL-WRIST': { push: true } } } }, TODAY, S)
    expect(w.orderQty).toBeGreaterThan(planSku(sku('FIL-WRIST'), defaultControls(), TODAY, S).orderQty)
    expect(r).toMatchObject({ marketingPush: true, marketingApplied: true, marketingX: 1.8, marketingFrom: 'sku', marketingOverridden: false })
  })
  it('can change status', () => {
    const e = { 'FIL-WRIST': { push: true, uplift: 3 } }
    const b = planSku(sku('FIL-WRIST'), defaultControls(), TODAY, S)
    const r = planSku(sku('FIL-WRIST'), { ...defaultControls(), marketing: { month: '2027-01', entries: e } }, TODAY, S)
    expect(r.rate).toBeGreaterThan(b.rate * 2)
    expect(r.status).not.toBe(b.status)
  })
  it('buyer override wins, row says so', () => {
    const c = withSkuOverride(ctl(), 'ORT-HEEL-PROT', { method: 'now' })
    const r = planSku(sku('ORT-HEEL-PROT'), c, TODAY, S)
    const o = planSku(sku('ORT-HEEL-PROT'), withSkuOverride(defaultControls(), 'ORT-HEEL-PROT', { method: 'now' }), TODAY, S)
    expect(r.rate).toBe(o.rate); expect(r.marketingOverridden).toBe(true); expect(r.marketingApplied).toBe(false)
    const c2 = withSkuOverride(ctl(), 'ORT-HEEL-PROT', { method: 'custom', customRate: 40 })
    expect(planSku(sku('ORT-HEEL-PROT'), c2, TODAY, S).rate).toBe(40)
  })
  it('not pushed / push false / not for sale: identical rows to before', () => {
    const none = planAll(S, defaultControls(), TODAY)
    const off = planAll(S, { ...defaultControls(), marketing: { month: '2027-01', entries: { 'ORT-HEEL-PROT': { push: false }, 'SPARE-CASTOR-WHEEL': { push: true } } } }, TODAY)
    expect(off.rows.map(r => ({ ...r, marketingPush: 0 }))).toEqual(none.rows.map(r => ({ ...r, marketingPush: 0 })))
    expect(off.bySku['SPARE-CASTOR-WHEEL'].marketingPush).toBe(false)
  })
  it('fast path with changed set picks up the new entry', () => {
    const a = planAll(S, defaultControls(), TODAY)
    const c = ctl()
    const b = planAll(S, c, TODAY, { prev: a, changed: new Set(['ORT-HEEL-PROT']) })
    expect(b.bySku['ORT-HEEL-PROT'].marketingApplied).toBe(true)
    expect(b.bySku['FIL-WRIST']).toBe(a.bySku['FIL-WRIST'])
    expect(b.controlsHash).not.toBe(a.controlsHash)
  })
  it('missing push payload uses the 1.5x default', () => {
    const s2 = { ...sku('FIL-WRIST'), push: undefined }
    const r = planSku(s2, { ...defaultControls(), marketing: { month: '2027-01', entries: { 'FIL-WRIST': { push: true } } } }, TODAY, { seasonality: {} })
    expect(r.marketingX).toBe(1.5); expect(r.marketingFrom).toBe('default')
  })
})

describe('ranking (top-N)', () => {
  const rs = rows()
  it('potential = supported extra units x price (x margin per unit with access)', () => {
    for (const r of rs) {
      expect(r.supportedExtraUnits).toBeCloseTo(Math.max(0, Math.min(r.pushUnits, r.stockPlusInbound) - r.baseUnits))
      expect(r.potentialRev).toBeCloseTo(r.supportedExtraUnits * (r.pushRev / (r.pushUnits || 1) || 0), 4)
    }
    // revenue only: the same figure whether or not the payload carries margin
    const noM = { ...S, skus: S.skus.map(s => ({ ...s, cm1PerUnit: undefined, cm2PerUnit: undefined })) }
    const h = byId(rs, 'ORT-HEEL-PROT')
    const h2 = byId(marketingRows(noM, planAll(noM, defaultControls(), TODAY).rows, { month, today: TODAY }), 'ORT-HEEL-PROT')
    expect(h.potential).toBeCloseTo(h.potentialRev); expect(h2.potential).toBeCloseTo(h.potential)
    for (const r of rs) for (const k of ['cm1Pct', 'potentialMargin', 'rankBasis']) expect(r).not.toHaveProperty(k)
  })
  it('atRisk = max(gap loss, unserved normal sales)', () => {
    for (const r of rs) expect(r.atRisk).toBeGreaterThanOrEqual(0)
    const g = byId(rs, 'RF-GAP-C'); expect(g.atRisk).toBeCloseTo(Math.max(row('RF-GAP-C').gapLoss, Math.max(0, g.baseUnits - g.stockPlusInbound) * (g.baseRev / g.baseUnits)), 2)
  })
  it('suggest sorted by potential desc, tie by gainRev; dont by atRisk; all keeps order; not-for-sale never ranked', () => {
    const t = [{ sku: 'a', potential: 5, gainRev: 1 }, { sku: 'b', potential: 9, gainRev: 1 }, { sku: 'c', potential: 5, gainRev: 7 }, { sku: 'n', potential: 99, gainRev: 99, notForSale: true }]
    expect(rankRows(t, 'suggest').map(r => r.sku)).toEqual(['b', 'c', 'a'])
    const d = [{ sku: 'a', atRisk: 1, gainRev: 3 }, { sku: 'b', atRisk: 8, gainRev: 1 }, { sku: 'c', atRisk: 1, gainRev: 5 }]
    expect(rankRows(d, 'dont').map(r => r.sku)).toEqual(['b', 'c', 'a'])
    expect(rankRows(d, 'all').map(r => r.sku)).toEqual(['a', 'b', 'c'])
    const sg = rankRows(rs.filter(r => r.list === 'suggest'), 'suggest')
    for (let i = 1; i < sg.length; i++) expect(sg[i - 1].potential).toBeGreaterThanOrEqual(sg[i].potential)
    expect(sg.every(r => !r.notForSale)).toBe(true)
  })
})

describe('estimated uplift rules (30 Dec)', () => {
  it('sub-category estimate is capped at 2.5x, own measured keeps its value, default stays 1.5x', () => {
    const hi = { ...S, skus: S.skus.map(x => (x.sku === 'PIL-TRAVEL-NECK' ? { ...x, push: { x: 5, from: 'subcategory' } } : x.sku === 'ORT-HEEL-PROT' ? { ...x, push: { x: 4.2, from: 'sku' } } : x)) }
    const a = projectSku(hi.skus.find(x => x.sku === 'PIL-TRAVEL-NECK'), row('PIL-TRAVEL-NECK'), month, { summary: hi })
    expect(a.x).toBe(2.5); expect(a.estimatedUplift).toBe(true)
    const b = projectSku(hi.skus.find(x => x.sku === 'ORT-HEEL-PROT'), row('ORT-HEEL-PROT'), month, { summary: hi })
    expect(b.x).toBe(4.2); expect(b.estimatedUplift).toBe(false)
    const d = projectSku({ ...sku('FIL-WRIST'), push: undefined }, row('FIL-WRIST'), month, { summary: { ...S, pushBySubCategory: {} } })
    expect(d.x).toBe(1.5); expect(d.estimatedUplift).toBe(true)
  })
  it('rows carry estimatedUplift (false for the SKU\'s own and for typed input)', () => {
    const rs = rows({ 'ORT-HEEL-PROT': { push: true, uplift: 3 } })
    expect(byId(rs, 'ORT-HEEL-PROT').estimatedUplift).toBe(false)
  })
})

describe('product level (sub-category)', () => {
  const rs = rows()
  const prods = marketingProducts(rs, 'all')
  it('one product per sub-category; totals equal the sum of its variants', () => {
    expect(prods.length).toBe(new Set(rs.map(r => r.subCategory || 'Other')).size)
    expect(prods.reduce((a, p) => a + p.count, 0)).toBe(rs.length)
    for (const p of prods) {
      const vs = rs.filter(r => (r.subCategory || 'Other') === p.name)
      expect(p.count).toBe(vs.length)
      expect(p.baseUnits).toBeCloseTo(vs.reduce((a, r) => a + r.baseUnits, 0))
      expect(p.pushUnits).toBeCloseTo(vs.reduce((a, r) => a + r.pushUnits, 0))
      expect(p.pushRev).toBeCloseTo(vs.reduce((a, r) => a + r.pushRev, 0))
      expect(p.stockPlusInbound).toBeCloseTo(vs.reduce((a, r) => a + r.stockPlusInbound, 0))
      expect(p.estimatedUplift).toBe(vs.some(r => r.estimatedUplift))
    }
  })
  it('ranked by revenue potential (suggest) / revenue at risk (dont) only', () => {
    const sg = marketingProducts(rs.filter(r => r.list === 'suggest'), 'suggest')
    for (let i = 1; i < sg.length; i++) expect(sg[i - 1].potential).toBeGreaterThanOrEqual(sg[i].potential)
    const dg = marketingProducts(rs.filter(r => r.list === 'dont'), 'dont')
    for (let i = 1; i < dg.length; i++) expect(dg[i - 1].atRisk).toBeGreaterThanOrEqual(dg[i].atRisk)
    for (const p of prods) { expect(p).not.toHaveProperty('potentialMargin'); expect(p).not.toHaveProperty('cm1Pct') }
  })
  it('product toggle = per-SKU entries; mixed state when a variant differs', () => {
    const p = prods.find(x => x.count > 1)
    const ks = productToggleSkus(p.variants)
    let st = applyMarketing({ month: month.key, entries: {} }, { type: 'many', skus: ks, patch: { push: true } }).state
    expect(Object.keys(st.entries).sort()).toEqual(ks.slice().sort())
    expect(productPushState(p.variants, st.entries)).toBe('push')
    st = applyMarketing(st, { type: 'entry', sku: ks[0], patch: { push: false } }).state
    expect(productPushState(p.variants, st.entries)).toBe('mixed')
    st = applyMarketing(st, { type: 'many', skus: ks, patch: { push: null } }).state
    expect(st.entries).toEqual({}); expect(productPushState(p.variants, st.entries)).toBeNull()
    expect(productPushState(p.variants, Object.fromEntries(ks.map(k => [k, { push: false }])))).toBe('no')
  })
  it('not-for-sale variants are never toggled', () => {
    expect(productToggleSkus([{ sku: 'a' }, { sku: 'b', notForSale: true }])).toEqual(['a'])
  })
  it('last push lift wording', () => {
    expect(lastPushText({ x: 1.8, end: '2026-10-15' })).toBe('×1.8 (Oct 2026)')
    expect(lastPushText(null)).toBe('No push yet')
    // r10: a running push is not measured (never 0.0x); the previous measured push is shown if there is one
    expect(lastPushText({ x: 0, end: '2026-12-26', running: true })).toBe('–')
    expect(lastPushText({ x: 0, end: '2026-12-26', running: true, prev: { x: 1.8, end: '2026-10-15' } })).toBe('×1.8 (Oct 2026)')
  })
  it('export has no cost / margin columns', () => {
    expect(exportMarketingCsv(rs, month).split('\n')[0]).not.toMatch(/cost|cm1|cm2|margin/i)
  })
})

describe('r9: measured last push beats estimates; lift <= 1.1x is never suggested', () => {
  const withPush = (id, x, over = {}) => {
    const lp = x === null ? null : { start: '2026-10-01', end: '2026-10-15', adSpend: 80000, x }
    const S2 = { ...S, skus: S.skus.map(k => (k.sku === id ? { ...k, lastPush: lp, ...over } : k)) }
    return { S2, row: marketingRows(S2, plan.rows, { month, today: TODAY, entries: {} }).find(r => r.sku === id), sku: S2.skus.find(k => k.sku === id) }
  }
  const ID = 'ORT-HEEL-PROT'   // own on/off uplift 1.8 in the fixture
  it('uses the measured last push, not the pooled / own on-off estimate', () => {
    const { row: r } = withPush(ID, 2.2)
    expect(r.xFrom).toBe('lastpush'); expect(r.x).toBe(2.2); expect(r.estimated).toBe(false); expect(r.estimatedUplift).toBe(false); expect(r.noLift).toBe(false)
  })
  it('no measured push -> the old estimate chain still applies', () => {
    const { row: r } = withPush(ID, null)
    expect(r.xFrom).toBe('sku'); expect(r.x).toBe(1.8)
  })
  it('1.1x or less: not suggested, no extra revenue, with-push = base, clear reason', () => {
    for (const x of [0.9, 1.0, 1.1]) {
      const { row: r } = withPush(ID, x)
      expect(r.noLift).toBe(true); expect(r.list).not.toBe('suggest')
      expect(r.potentialRev).toBe(0); expect(r.supportedExtraUnits).toBe(0)
      expect(r.pushUnits).toBeCloseTo(r.baseUnits); expect(r.gainRev).toBeCloseTo(0)
      expect(r.reasons).toContain(NO_LIFT_TEXT)
    }
    expect(withPush(ID, 1.2).row.noLift).toBe(false)
  })
  it("excess-stock path never suggests a no-lift SKU", () => {
    const { row: r } = withPush(ID, 1.0, { slowDead: 'Slow' })
    expect(r.list).not.toBe('suggest')
  })
  it('product shows no-lift, ranked last in All, kept visible; suggested ranking excludes it', () => {
    const { S2 } = withPush(ID, 0.9)
    const rs2 = marketingRows(S2, plan.rows, { month, today: TODAY, entries: {} })
    const all = marketingProducts(rs2, 'all')
    const p = all.find(q => q.variants.some(v => v.sku === ID))
    expect(p.noLiftCount).toBeGreaterThan(0)
    if (p.noLift) expect(all[all.length - 1].key).toBe(p.key)
    const sug = marketingProducts(rs2.filter(r => r.list === 'suggest'), 'suggest')
    expect(sug.flatMap(q => q.variants).some(v => v.sku === ID)).toBe(false)
  })
  it('CSV carries last_push_lift and the no-lift note', () => {
    const { row: r } = withPush(ID, 0.9)
    const lines = exportMarketingCsv([r], month).trim().split('\n')
    expect(lines[1]).toContain(',0.9,'); expect(lines[1]).toContain(NO_LIFT_TEXT)
  })
})

describe('r10: a push less than 30 days old is running, not measured', () => {
  const ID = 'ORT-HEEL-PROT'
  const mk = lp => {
    const S2 = { ...S, skus: S.skus.map(k => (k.sku === ID ? { ...k, lastPush: lp } : k)) }
    return marketingRows(S2, plan.rows, { month, today: TODAY, entries: {} }).find(r => r.sku === ID)
  }
  it('running push with a 0.0x result: not no-lift, tagged, estimate used', () => {
    const r = mk({ start: '2026-12-20', end: '2026-12-26', adSpend: 9000, x: 0, running: true })
    expect(r.pushRunning).toBe(true); expect(r.noLift).toBe(false); expect(r.xFrom).not.toBe('lastpush'); expect(r.lastPushX).toBe(null)
    expect(r.reasons).not.toContain(NO_LIFT_TEXT)
    expect(exportMarketingCsv([r], month).trim().split('\n')[1]).toContain('Push running')
  })
  it('running push uses the previous measured push', () => {
    const r = mk({ start: '2026-12-20', end: '2026-12-26', adSpend: 9000, x: 0, running: true, prev: { start: '2026-10-01', end: '2026-10-07', x: 2.1 } })
    expect(r.xFrom).toBe('lastpush'); expect(r.x).toBeCloseTo(2.1); expect(r.pushRunning).toBe(true)
  })
})
