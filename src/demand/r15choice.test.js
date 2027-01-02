// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { defaultChoice, isDefault, planningLabel, parseChoiceFromUrl, serializeChoice, loadChoice, saveChoice, withChoice, choiceOf, resolveSkuRate, BEST_INFO, skuShare, bestAll } from './rateChoice.js'
import { defaultControls, planSku } from './plan.js'
import { skuActions, orderNowLine, productExpedite } from './product.js'
import { poDraftRows } from './exports.js'
import { WhyMix } from './ui/ProductPage.jsx'
import { INFO2 } from './ui/infoText2.js'
import { COL_INFO } from './ui/infoText.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v }, removeItem: k => { delete m[k] } } }
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = null })

describe('rate choice', () => {
  it('default is Forecast 30d; label appears only when changed', () => {
    expect(isDefault(defaultChoice())).toBe(true)
    const c = { ...defaultChoice(), method: 'best' }
    expect(isDefault(c)).toBe(false)
    expect(planningLabel(c)).toBe('Planning at: Best 30-day (your choice) · Reset to Forecast')
    expect(planningLabel({ ...c, window: 7, excludeSale: true })).toContain('Best 7-day (sale days excluded)')
    expect(planningLabel({ ...defaultChoice(), custom: { product: { a: 5 }, sku: {} } })).toContain('custom rate on 1 product')
  })
  it('URL: ?rm=best&bw=15&xs=1 round trips; defaults are left out', () => {
    const c = parseChoiceFromUrl('?rm=best&bw=15&xs=1')
    expect(c).toMatchObject({ method: 'best', window: 15, excludeSale: true })
    expect(serializeChoice(c).toString()).toBe('rm=best&bw=15&xs=1')
    expect(serializeChoice(defaultChoice()).toString()).toBe('')
    expect(parseChoiceFromUrl('?bw=99').window).toBe(30)
  })
  it('kept for the session but reset on a new day; URL wins', () => {
    const st = mem()
    saveChoice({ ...defaultChoice(), method: 'best', window: 7, custom: { product: { p: 9 }, sku: {} } }, '2026-12-30', st)
    expect(loadChoice('2026-12-30', '', st)).toMatchObject({ method: 'best', window: 7, custom: { product: { p: 9 } } })
    expect(loadChoice('2026-12-30', '?bw=15', st)).toMatchObject({ method: 'best', window: 15 })
    expect(isDefault(loadChoice('2026-12-31', '', st))).toBe(true)
  })
  it('controls <-> choice round trip incl. custom', () => {
    const ch = { method: 'best', window: 15, excludeSale: true, custom: { product: { P: 12 }, sku: { X: 3 } } }
    expect(choiceOf(withChoice(defaultControls(), ch))).toEqual(ch)
  })
  it('Best window dates, est. from product and all three windows', () => {
    const sku = { sku: 'A', product: 'P', rates: { best: 5, forecast: 4 }, bestEst: true, bestW: { d7: { rate: 9, start: '2026-08-11', end: '2026-08-17', days: 7 }, d15: { rate: 7, start: 'a', end: 'b', days: 15 }, d30: { rate: 5, start: '2026-08-11', end: '2026-09-09', days: 30 } } }
    const r = resolveSkuRate(sku, { ...defaultChoice(), method: 'best', window: 30 })
    expect(r).toMatchObject({ rate: 5, type: 'best', estFromProduct: true, custom: false, window: { start: '2026-08-11', end: '2026-09-09', size: 30 } })
    expect(bestAll(sku).map(w => w.rate)).toEqual([9, 7, 5])
    expect(resolveSkuRate({ ...sku, bestW: null }, { ...defaultChoice(), method: 'best' }).rate).toBe(5)   // old payload: rates.best
  })
  it('product custom spreads by Normal share; sums to the typed rate', () => {
    const sk = S.skus.filter(s => !s.notForSale && s.product === S.skus[0].product)
    const t = sk.reduce((a, s) => a + skuShare(S, s), 0)
    expect(t).toBeCloseTo(1, 9)
  })
  it('planning rate follows the resolver and rows carry rate type / window / custom (PO draft + CSV columns)', () => {
    const sku = S.skus.find(s => (s.stock || 0) < 100 && !s.notForSale)
    const row = planSku(sku, withChoice(defaultControls(), { ...defaultChoice(), method: 'best', window: 7 }), TODAY, S)
    expect(row.rate).toBeCloseTo(sku.bestW.d7.rate, 9); expect(row.rateType).toBe('best'); expect(row.rateWindow.size).toBe(7)
    const forced = { ...row, orderQty: 10, carton: 1, notForSale: false }
    const out = poDraftRows([forced], {})[0]
    expect(out).toMatchObject({ 'Rate type': 'Best', Window: '7-day', 'Window dates': `${row.rateWindow.start} to ${row.rateWindow.end}`, 'Custom rate': 'No' })
    expect(out['Rate (units/day)']).toBeCloseTo(row.rate, 2)
  })
  it('Best info text is the exact required wording everywhere', () => {
    const want = 'Best = highest average daily sale in any 7/15/30-day window in the last 12 months (in-stock days only). Pick the window size; you can also type your own rate.'
    expect(BEST_INFO).toBe(want); expect(COL_INFO.best).toBe(want); expect(INFO2.dvBest).toBe(want)
    expect(JSON.stringify([COL_INFO, INFO2])).not.toMatch(/Peak|80th|percentile/)
  })
})

describe('Critical SKU actions and mix cell', () => {
  const r = { sku: 'FR-A', orderQty: 120, orderArrives: '2027-03-05', expedite: { po: 'PO-7', eta: '2027-03-17' }, inboundEtaUsed: '2027-03-17', inboundGapDays: 12, gapDays: 12, notForSale: false }
  it('shows BOTH actions when the SKU also gets an order, only Expedite when it does not', () => {
    expect(skuActions(r, x => x)).toEqual(['Order 120 now (arrives ~2027-03-05)', 'Expedite PO PO-7 (ETA 2027-03-17) — gap 12 d'])
    expect(skuActions({ ...r, orderQty: 0 }, x => x)).toEqual(['Expedite PO PO-7 (ETA 2027-03-17) — gap 12 d'])
    expect(orderNowLine({ orderQty: 0 })).toBe(null)
    expect(productExpedite([r], x => x).actions).toHaveLength(2)
  })
  it('plan: expedite is set whenever the inbound arrives after run-out, order or not; arrival = today + lead time', () => {
    const sku = { ...S.skus.find(s => !s.notForSale), stock: 10, putaway: 0, backlog: 0, openPo: 500, openPoEta: '2027-06-01', openPoLines: [{ po: 'PO-9', pending: 500, eta: '2027-06-01', counted: true }], lt: 20, rates: { now: 5, normal: 5, best: 5, forecast: 5 } }
    const row = planSku(sku, defaultControls(), TODAY, null)
    expect(row.inboundGapDays).toBeGreaterThan(0); expect(row.expedite.po).toBe('PO-9')
    expect(row.orderArrives).toBe(new Date(Date.parse(TODAY) + 20 * 864e5).toISOString().slice(0, 10))
  })
  it('mix table: two labelled lines', () => {
    const mix = { lines: [{ sku: 'FR-A', need: 100, inbound: 50, inboundEta: '2027-03-17', etaAssumed: false, extra: -30, shortUntil: 40, order: 30, rounding: 0 }, { sku: 'FR-B', need: 10, inbound: 90, inboundEta: '2027-03-17', extra: 80, shortUntil: 0, order: 0, rounding: 0 }], needTotal: 110, haveTotal: 140, total: 30, enough: false, imbalanced: true, mixOff: true }
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
    act(() => root.render(createElement(WhyMix, { mix })))
    const rows = [...host.querySelectorAll('[data-testid="why-mix-row"]')]
    expect(rows[0].querySelector('[data-testid="why-mix-after"]').textContent).toBe('After inbound: −30 short')
    expect(rows[0].querySelector('[data-testid="why-mix-short"]').textContent).toMatch(/^Before 17 Mar: short 40 u$/)
    expect(rows[1].querySelector('[data-testid="why-mix-after"]').textContent).toBe('After inbound: +80 extra')
    expect(rows[1].querySelector('[data-testid="why-mix-short"]')).toBe(null)
  })
})
