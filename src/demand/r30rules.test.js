// r30 (buyer-pass rules): at-risk with POs counted from their ETA, one gap definition, Best warning, × Forecast, PO ETA passed, Order by, CSV names, history label.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { planSku, planAll, defaultControls, withGlobal, withSkuOverride, gapToNextStock, outDaysWithin, poArrivals, poEtaPassedInfo } from './plan.js'
import { rollupProducts, productExpedite, expediteLine } from './product.js'
import { criticalModel } from './criticalModel.js'
import { withChoice, defaultChoice } from './rateChoice.js'
import { bestWarningNote } from './bestWarning.js'
import { poNotes } from './poNote.js'
import { buildNotes } from './notes.js'
import { poDraftRows, poAssumedRows } from './exports.js'
import { productOrderBy } from './ui/plannerModel.js'
import { historySpanText } from './ui/diveHelpers.js'
import { screenProductName } from './format.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

const addDays = (s, n) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10)
const base = (o = {}) => ({ ...S.skus.find(s => !s.notForSale), stock: 0, putaway: 0, backlog: 0, openPo: 0, openPoEta: null, openPoLines: [], poAssumedLines: [], poLeftOut: false, poAssumed: false, poConverted: 0, lt: 60, carton: 1,
  rates: { now: 10, normal: 10, best: 10, forecast: 10, forecastLow: 8, forecastHigh: 12 }, bestW: null, bestWx: null, best: null, asp: 100, abc: 'A', sigma: 1, ...o })
const ctl = defaultControls()

describe('item 4: one gap definition = days out of stock until the NEXT stock arrives', () => {
  it('helper: min(first PO ETA, new order after lt) - days of stock, never negative', () => {
    expect(gapToNextStock({ runOutDays: 0, etaDays: null, lt: 60 })).toBe(60)                 // no PO: a new order lands after lt
    expect(gapToNextStock({ runOutDays: 0, etaDays: 74, lt: 60 })).toBe(60)                   // PO later than a new order: the new order is the next stock
    expect(gapToNextStock({ runOutDays: 0, etaDays: 20, lt: 60 })).toBe(20)                   // PO first
    expect(gapToNextStock({ runOutDays: 15, etaDays: 20, lt: 60 })).toBe(5)
    expect(gapToNextStock({ runOutDays: 90, etaDays: 20, lt: 60 })).toBe(0)                   // stock lasts beyond the next arrival
    expect(gapToNextStock({ runOutDays: 0, etaDays: -5, lt: 60 })).toBe(0)                    // a past ETA counts as arriving today
    expect(gapToNextStock({ runOutDays: Infinity, etaDays: 5, lt: 60 })).toBe(0)
  })
  it('every row of the cached payload: gapDays = the helper, and the note / Critical / product gap all read that number', () => {
    const real = JSON.parse(gunzipSync(fs.readFileSync('api/data/demand/summary.json.gz')))
    for (const choice of [defaultChoice(), { ...defaultChoice(), method: 'best', window: 30 }]) {
      const plan = planAll(real, withChoice(ctl, choice), '2027-01-02'), products = rollupProducts(plan, real)
      for (const r of plan.rows) {
        if (r.notForSale || !(r.rate > 0)) continue
        const eta = r.inboundEta ? Math.max(0, Math.round((Date.parse(r.inboundEta) - Date.parse('2027-01-02')) / 864e5)) : r.openPo > 0 ? Math.round(r.lt) : null
        expect(r.gapDays).toBeCloseTo(gapToNextStock({ runOutDays: r.daysToStockout ?? Infinity, etaDays: eta, lt: r.lt }), 6)
      }
      const m = criticalModel(plan, products, real, '2027-01-02')
      const byKey = new Map(products.map(p => [p.key, p]))
      for (const c of [...m.critical, ...m.watch].slice(0, 400)) {
        const p = byKey.get(c.key)
        expect(c.gapDays).toBe(p.gapDays)
        expect(p.gapDays).toBe(Math.max(0, ...p.rows.filter(r => !r.notForSale || p.rows.length === 1).map(r => r.gapDays || 0)))
        const ex = productExpedite(p.rows, s => s)
        if (ex && Math.round(p.gapDays) > 0) expect(ex.text + ex.actions.join('|')).toContain(`gap ${Math.round(p.gapDays)} d`)   // expedite note = the Gap column
        if (ex) expect(ex.text + ex.actions.join('|')).not.toMatch(new RegExp(`gap (?!${Math.round(p.gapDays)} d)\\d+ d`))
      }
    }
  })
  it('Anti-Slip Bath Mat 8040-WB1: Planner Gap, Critical Gap and the Expedite note show one number (60, not 60 and 74)', () => {
    const real = JSON.parse(gunzipSync(fs.readFileSync('api/data/demand/summary.json.gz')))
    const plan = planAll(real, ctl, '2027-01-02')
    const r = plan.bySku['FR-IMP-BGBM-8040-WB1']
    expect(Math.round(r.gapDays)).toBe(60)
    expect(expediteLine(r, s => s)).toContain('gap 60 d')
    expect(r.inboundGapDays).toBe(74)   // the status rule (runs out before the PO lands) is unchanged; it is no longer shown as a second "gap"
  })
})

describe('item 1: an open PO counts as available only from its ETA', () => {
  it('timeline helper: out-of-stock days inside the horizon', () => {
    expect(outDaysWithin(30, { runOutDays: 0, lines: [{ etaDays: 10, qty: 1000 }], rate: 10 })).toBe(10)        // out 0-10, then 100 days of cover
    expect(outDaysWithin(30, { runOutDays: 0, lines: [{ etaDays: 74, qty: 2325 }], rate: 5.95 })).toBe(30)     // the PO lands after the horizon: all 30 days out
    expect(outDaysWithin(30, { runOutDays: 0, lines: [{ etaDays: 5, qty: 10 }], rate: 10 })).toBeCloseTo(5 + 24, 6)   // a PO of 1 day of cover leaves a second outage
    expect(outDaysWithin(30, { runOutDays: 40, lines: [], rate: 10 })).toBe(0)
    expect(outDaysWithin(30, { runOutDays: 0, lines: [{ etaDays: -3, qty: 1000 }], rate: 10 })).toBe(0)        // a past ETA = today
  })
  it('FR-IMP-BGBM-8040-WB1 (stock 5, PO 17 Mar) shows real ₹ at risk at Forecast (it was ₹0: the PO was counted as available now)', () => {
    const real = JSON.parse(gunzipSync(fs.readFileSync('api/data/demand/summary.json.gz')))
    const r = planAll(real, ctl, '2027-01-02').bySku['FR-IMP-BGBM-8040-WB1']
    expect(r.salesAtRisk30).toBeGreaterThan(100000)
    expect(r.salesAtRisk30).toBeCloseTo(r.rate * 30 * r.asp, 0)
  })
  it('synthetic: stock 0, PO of 1,000 lands in 10 days, rate 10 -> 10 days at risk (was 0)', () => {
    const sku = base({ openPo: 1000, openPoEta: addDays(TODAY, 10), openPoLines: [{ po: 'P1', pending: 1000, eta: addDays(TODAY, 10), counted: true }] })
    const r = planSku(sku, ctl, TODAY, null)
    expect(r.salesAtRisk30).toBeCloseTo(10 * 10 * 100, 6)
    expect(r.gapDays).toBeCloseTo(10, 6)
  })
  it('PO lines with their own ETAs are used when they add up to the open PO', () => {
    const sku = { openPo: 300, openPoEta: '2027-01-12', openPoLines: [{ po: 'A', pending: 100, eta: '2027-01-12', counted: true }, { po: 'B', pending: 200, eta: '2027-02-12', counted: true }] }
    expect(poArrivals(sku, '2027-01-02', 60).map(x => [x.etaDays, x.qty])).toEqual([[10, 100], [41, 200]])
    expect(poArrivals({ openPo: 300, openPoEta: '2027-01-12', openPoLines: [] }, '2027-01-02', 60)).toEqual([{ etaDays: 10, qty: 300 }])
  })
})

describe('item 2: Best warning (warning only, never a cap)', () => {
  const win = (startAgo, rate) => ({ rate, start: addDays(TODAY, -startAgo - 29), end: addDays(TODAY, -startAgo), days: 30 })
  it('flags a Best window that started more than 90 days ago OR a Best rate above 2x Forecast; not otherwise', () => {
    const mk = (startAgo, rate) => base({ rates: { now: 10, normal: 10, best: rate, forecast: 10 }, bestW: { d30: win(startAgo, rate) }, best: { w30: { ...win(startAgo, rate), adSpend: 500000 } } })
    const c = withChoice(ctl, { ...defaultChoice(), method: 'best', window: 30 })
    expect(planSku(mk(10, 15), c, TODAY, null).bestWarning).toBe(null)                     // recent and 1.5x
    expect(planSku(mk(130, 15), c, TODAY, null).bestWarning).toMatchObject({ old: true, high: false })
    expect(planSku(mk(10, 25), c, TODAY, null).bestWarning).toMatchObject({ old: false, high: true })
    expect(planSku(mk(130, 25), c, TODAY, null).bestWarning).toMatchObject({ old: true, high: true, adSpend: 500000 })
    expect(planSku(mk(130, 25), ctl, TODAY, null).bestWarning).toBe(null)                  // not planning at Best: no warning
    expect(planSku(mk(130, 25), c, TODAY, null).rate).toBe(25)                              // not capped
  })
  it('note text, product level (any flagged variant), and the PO draft column', () => {
    const c = withChoice(ctl, { ...defaultChoice(), method: 'best', window: 30 })
    const flagged = planSku(base({ sku: 'FR-X-A', rates: { now: 10, normal: 10, best: 25, forecast: 10 }, bestW: { d30: win(130, 25) }, best: { w30: { ...win(130, 25), adSpend: 9400000 } } }), c, TODAY, null)
    const calm = planSku(base({ sku: 'FR-X-B' }), c, TODAY, null)
    const n = bestWarningNote([calm, flagged])
    expect(n.text).toMatch(/^Best from an old \/ ad-driven peak \(\d+ \w{3} – \d+ \w{3}, ad spend ₹94\.0 L\)$/)
    expect(n.skus).toEqual(['FR-X-A'])
    expect(bestWarningNote([calm])).toBe(null)
    const rows = poDraftRows([{ ...flagged, orderQty: 10, carton: 1, notForSale: false }, { ...calm, orderQty: 10, carton: 1, notForSale: false }], {})
    expect(rows.find(r => r.SKU === 'FR-X-A')['Best warning']).toBe(n.text)
    expect(rows.find(r => r.SKU === 'FR-X-B')['Best warning']).toBe('')
    expect(buildNotes([flagged], { single: true }).list.some(x => x.id === 'best' && x.title.includes('not capped'))).toBe(true)
  })
  it('Orthotics Heel Protector at Best 30d on the cached payload is flagged (window from July, rate above 2x Forecast)', () => {
    const real = JSON.parse(gunzipSync(fs.readFileSync('api/data/demand/summary.json.gz')))
    const plan = planAll(real, withChoice(ctl, { ...defaultChoice(), method: 'best', window: 30 }), '2027-01-02')
    const rows = plan.rows.filter(r => /Orthotics Heel Protector/i.test(r.product) && !r.notForSale)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some(r => r.bestWarning)).toBe(true)
    expect(bestWarningNote(rows).text).toMatch(/\(9 Jun – 21 Aug, ad spend ₹94\.4 L\)/)
    const def = planAll(real, ctl, '2027-01-02').rows.filter(r => /Orthotics Heel Protector/i.test(r.product))
    expect(def.every(r => !r.bestWarning)).toBe(true)
  })
})

describe('item 3: global Custom is "× Forecast"', () => {
  it('rate = Forecast x number (default 1.0); typed per-SKU rates stay absolute', () => {
    const sku = base({ rates: { now: 10, normal: 10, best: 10, forecast: 8 } })
    expect(planSku(sku, withGlobal(ctl, { method: 'custom' }), TODAY, null).rate).toBe(8)
    expect(planSku(sku, withGlobal(ctl, { method: 'custom', mult: 1.5 }), TODAY, null).rate).toBeCloseTo(12, 9)
    expect(planSku(sku, withSkuOverride(withGlobal(ctl, { method: 'custom', mult: 1.5 }), sku.sku, { method: 'custom', customRate: 3 }), TODAY, null).rate).toBe(3)
    expect(planSku(sku, withGlobal(ctl, { method: 'custom', mult: 1.5, customRate: 99 }), TODAY, null).rate).toBeCloseTo(12, 9)   // a stale global customRate from an old session is ignored
  })
})

describe('item 9: open PO with an ETA in the past', () => {
  const sku = base({ openPo: 300, openPoEta: '2026-12-10', openPoLines: [{ po: 'OLD1', pending: 100, eta: '2026-12-10', counted: true }, { po: 'NEW1', pending: 200, eta: '2027-02-01', counted: true }], product: 'Cat::Thing', name: 'Thing - Black' })
  it('row fields, Notes, product note and the PO lines check CSV', () => {
    expect(poEtaPassedInfo(sku, TODAY)).toMatchObject({ n: 1, units: 100, oldest: '2026-12-10' })
    const r = planSku(sku, ctl, TODAY, null)
    expect(r.poEtaPassedN).toBe(1); expect(r.poEtaPassedUnits).toBe(100)
    const n = buildNotes([r], { single: true })
    expect(n.list.find(x => x.id === 'etapassed')).toMatchObject({ label: 'PO ETA passed', tone: 'amber' })
    expect(poNotes([r]).etaText).toMatch(/PO ETA passed on 1 variant/)
    const csv = poAssumedRows([{ ...sku }], TODAY)
    expect(csv).toHaveLength(1)
    expect(csv[0]).toMatchObject({ 'PO code': 'OLD1', ETA: '2026-12-10', 'ETA passed': 'yes', Product: 'Thing', 'SKU name': 'Thing - Black' })
    expect(planSku({ ...sku, openPoLines: [{ po: 'NEW1', pending: 200, eta: '2027-02-01', counted: true }], openPo: 200 }, ctl, TODAY, null).poEtaPassedN).toBe(0)
  })
})

describe('item 10 (O2) Order by, (O3) history label, item 6 names', () => {
  it('Order by is one rule for Planner and Critical: the earliest date among the variants that order, none -> null', () => {
    const rows = [{ sku: 'A', orderQty: 0, orderBy: '2027-01-05' }, { sku: 'B', orderQty: 5, orderBy: '2027-03-01', overdue: false }, { sku: 'C', orderQty: 5, orderBy: '2027-02-01', overdue: true }]
    expect(productOrderBy(rows, {})).toEqual({ date: '2027-02-01', overdue: true })
    expect(productOrderBy([rows[0]], {}).date).toBe(null)
    expect(productOrderBy([rows[0]], { A: { qty: 3 } }).date).toBe('2027-01-05')    // a typed quantity makes it an order
  })
  it('history heading says what the chart really shows', () => {
    expect(historySpanText(104)).toBe('last 24 months')
    expect(historySpanText(200)).toBe('last 24 months')
    expect(historySpanText(56)).toBe('last 13 months')
    expect(historySpanText(0)).toBe('no history yet')
  })
  it('Product = the screen product name', () => {
    expect(screenProductName({ product: 'Mobility::Anti-Slip Bath Mat', name: 'Frido Bear Grip – Beige' })).toBe('Anti-Slip Bath Mat')
    expect(screenProductName({ product: '', subCategory: 'Heel Cups' })).toBe('Heel Cups')
  })
  it('the generator repairs item-master names with the same fixText', () => {
    const src = fs.readFileSync('scripts/generate-demand-plan.mjs', 'utf8')
    expect(src).toMatch(/import \{ fixText \} from '\.\.\/src\/demand\/format\.js'/)
    expect((src.match(/name: fixText\(it\.name\)/g) || []).length).toBe(2)
  })
})

describe('item 8: Trends growth cells of a new launch', () => {
  it('Ergo Furniture: the blank growth rows are products launched after the last-year window ("new"), not missing data', async () => {
    const { trendsRows } = await import('./trends.js')
    const real = JSON.parse(gunzipSync(fs.readFileSync('api/data/demand/summary.json.gz')))
    const end = real.salesYoY.windows.lastEnd
    for (const level of ['product', 'sku']) {
      const rows = trendsRows(real, level).filter(r => r.category === 'Ergo Furniture')
      const blank = rows.filter(r => r.sales.unitsYoy == null && r.yoy.lfl == null && r.lfl.last30 == null)
      expect(blank.length).toBeGreaterThan(5)
      for (const r of blank) if (level === 'product') expect(r.newSince === null || r.newSince > end).toBe(true)
      expect(blank.filter(r => r.newSince).length).toBeGreaterThan(blank.length * 0.6)   // most of the blanks are launches (a few have no sale date at all)
    }
    expect(trendsRows(real, 'category').every(r => r.newSince === undefined)).toBe(true)    // category rows are never "new"
  })
})

describe('privacy: the new CSV columns carry no cost / margin', () => {
  it('PO draft and PO lines check headers', () => {
    const r = planSku(base({ sku: 'FR-P-1' }), ctl, TODAY, null)
    const keys = Object.keys(poDraftRows([{ ...r, orderQty: 5, carton: 1, notForSale: false }], {})[0]).join('|')
    expect(keys).not.toMatch(/cost|cm1|cm2|margin|cogs/i)
    expect(keys).toContain('SKU name'); expect(keys).toContain('Best warning')
    const k2 = Object.keys(poAssumedRows([{ sku: 'X', poAssumedLines: [{ po: 'P', counted: false }] }], TODAY)[0]).join('|')
    expect(k2).not.toMatch(/cost|cm1|cm2|margin|cogs/i); expect(k2).toContain('ETA passed')
  })
})
