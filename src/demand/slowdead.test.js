import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import process from 'node:process'
import { slowDeadRollup } from './slowdead.js'
import { poDraftRows, poSummary, priceListRows, slowDeadRows } from './exports.js'
import { defaultControls, planAll } from './plan.js'
import { suggestPrices, groupByProduct, rebalanceList } from './variants.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'
import { isNonPushable, DEMAND_RULES } from '../config/metricTargets.js'
import { isNotForSale } from '../inventory/notForSale.js'

// Inventory Health's rules, read from scripts/generate-inv-cache.mjs so a change there fails this test.
const src = fs.readFileSync(path.resolve(process.cwd(), 'scripts/generate-inv-cache.mjs'), 'utf8')
const num = n => Number(new RegExp(`${n}\\s*=\\s*(\\d+)`).exec(src)[1])
const DEAD = num('DEAD_STOCK_DOI'), SLOW = num('SLOW_MOVING_DOI'), FLOOR = num('SUBCAT_QTY_FLOOR')

describe('slow & dead parity with Inventory Health', () => {
  it('Health thresholds are still the ones the fixture assumes', () => expect([DEAD, SLOW, FLOOR]).toEqual([200, 45, 50]))
  it('every SKU label matches Health sub-category rules (stock > 50 and (not sold or DOI > 45); dead = DOI > 200 or unsold > 200 units)', () => {
    const by = groupByProduct(S.skus)
    for (const [key, list] of by) {
      const inv = list.reduce((a, s) => a + s.stock, 0), avg = list.reduce((a, s) => a + s.rates.normal, 0)
      const notSold = avg <= 0, doi = notSold ? Math.round(inv) : Math.floor(inv / avg)
      const listed = inv > FLOOR && (notSold || doi > SLOW), dead = listed && ((notSold && inv > DEAD) || doi > DEAD)
      for (const s of list) {
        const skuDoi = s.rates.normal > 0 ? s.stock / s.rates.normal : Infinity
        const exp = listed && s.stock > 0 && skuDoi > SLOW ? (dead ? 'Dead' : 'Slow') : null
        expect(s.slowDead, `${key} / ${s.sku}`).toBe(exp)
      }
    }
  })
  it('rollup uses sku.slowDead as given and does not relabel', () => {
    const r = slowDeadRollup(S.skus)
    const labelled = S.skus.filter(s => s.slowDead && s.stock > 0 && !s.notForSale)
    expect(r.rows.map(x => x.sku).sort()).toEqual(labelled.map(s => s.sku).sort())
    expect(r.totals.dead.skus + r.totals.slow.skus).toBe(labelled.length)
  })
})

describe('not for sale', () => {
  it('uses the same isNonPushable rule as Inventory Health', () => {
    for (const s of S.skus) expect(isNotForSale(s)).toBe(isNonPushable(s))
    expect(S.skus.filter(s => s.notForSale).every(s => isNonPushable(s))).toBe(true)
  })
  it('not-for-sale stock is a separate total and never in slow / dead rows', () => {
    const r = slowDeadRollup(S.skus)
    expect(r.totals.notForSale.units).toBe(1200); expect(r.totals.notForSale.cost).toBe(1200 * 40)
    expect(r.rows.find(x => x.sku === 'SPARE-CASTOR-WHEEL')).toBeUndefined()
  })
  it('not-for-sale rows are not planned for ordering', () => {
    const plan = planAll(S, defaultControls(), TODAY)
    expect(poDraftRows(plan.rows).find(x => x.SKU === 'SPARE-CASTOR-WHEEL')).toBeUndefined()
    expect(plan.bySku['SPARE-CASTOR-WHEEL'].status).toBe('Not for sale')
  })
})

describe('roll-up to product', () => {
  const r = slowDeadRollup(S.skus)
  it('sums units and cost, keeps last sale and last GRN, sorted by cost', () => {
    const p = r.products.find(x => x.key === 'Footwear::Slides Old Season')
    expect(p.units).toBe(600); expect(p.cost).toBe(600 * S.skus.find(s => s.sku === 'FW-SLIDE-OLD').unitCost)
    expect(p.lastSale).toBe('2026-05-02'); expect(p.lastGrn).toBe('2025-12-10'); expect(p.kind).toBe('Dead')
    for (let i = 1; i < r.products.length; i++) expect(r.products[i - 1].cost).toBeGreaterThanOrEqual(r.products[i].cost)
  })
  it('each row has a clearance price inside the CM1 / CM2 rails, or the below-floor text', () => {
    for (const x of r.rows) {
      const c = x.clearance
      if (c.price != null) {
        const s = S.skus.find(k => k.sku === x.sku)
        expect(s.cm2PerUnit + (c.price - s.priceNow)).toBeGreaterThanOrEqual(0)
        expect((s.cm1PerUnit + (c.price - s.priceNow)) / c.price).toBeGreaterThanOrEqual(0.25 - 1e-9)
      } else expect(c.note.length).toBeGreaterThan(0)
    }
  })
  it('missing unit cost is counted, not treated as zero', () => {
    const x = slowDeadRollup(S.skus.map(s => (s.sku === 'FW-SLIDE-OLD' ? { ...s, unitCost: null } : s)))
    expect(x.totals.dead.costMissing).toBe(1); expect(x.products.find(p => p.key === 'Footwear::Slides Old Season').costMissing).toBe(1)
  })
  it('flags products handled in Variant balance', () => {
    const x = slowDeadRollup(S.skus, { variantTriggered: new Set(['Orthotics::Active Knee Cap Support']) })
    expect(x.rows.find(y => y.sku === 'KNEE-BEI-M').handledInVariantBalance).toBe(true)
    expect(x.rows.find(y => y.sku === 'FW-SLIDE-OLD').handledInVariantBalance).toBe(false)
  })
})

describe('exports', () => {
  const plan = planAll(S, defaultControls(), TODAY)
  it('PO draft grouped by source then vendor with carton qty and cost at ₹', () => {
    const rows = poDraftRows(plan.rows)
    expect(rows.length).toBeGreaterThan(0)
    const order = { Import: 0, Domestic: 1, 'In-house': 2 }
    for (let i = 1; i < rows.length; i++) expect(order[rows[i - 1].Source]).toBeLessThanOrEqual(order[rows[i].Source])
    const v = rows.find(r => r.SKU === 'VAJRA-GC-BLK')
    expect(v['Order qty']).toBe(plan.bySku['VAJRA-GC-BLK'].orderQty); expect(v['Cost at ₹']).toBe(v['Order qty'] * 6200)
    const k = rows.find(r => r.SKU === 'KNEE-BLK-M'); expect(k['Carton qty']).toBe(25); expect(k.Cartons * 25).toBe(k['Order qty'])
  })
  it('buyer edits flow into the PO; zero removes the line; cost column can be hidden', () => {
    const rows = poDraftRows(plan.rows, { 'VAJRA-GC-BLK': { qty: 500 }, 'KNEE-BLK-M': { qty: 0 } })
    expect(rows.find(r => r.SKU === 'VAJRA-GC-BLK')['Order qty']).toBe(500); expect(rows.find(r => r.SKU === 'KNEE-BLK-M')).toBeUndefined()
    expect(poDraftRows(plan.rows, {}, { withCost: false })[0]).not.toHaveProperty('Cost at ₹')
  })
  it('PO summary by source and vendor', () => {
    const s = poSummary(plan.rows)
    expect(s.reduce((a, g) => a + g.lines, 0)).toBe(poDraftRows(plan.rows).length)
  })
  it('price list holds only changed prices; slow & dead rows export', () => {
    const l = priceListRows(rebalanceList(S))
    expect(l.length).toBeGreaterThan(0); expect(l.every(r => r['New price'] !== r['Current price'])).toBe(true)
    expect(slowDeadRows(slowDeadRollup(S.skus))[0]).toHaveProperty('Clearance price')
    expect(priceListRows([suggestPrices(S.skus.slice(0, 1))])).toEqual([])
  })
})

describe('payload size', () => {
  it('fixture is far below the gzip budget', () => {
    expect(zlib.gzipSync(JSON.stringify(S)).length).toBeLessThan(DEMAND_RULES.payloadMaxBytesGzip)
  })
  const f = path.resolve(process.cwd(), 'api/data/demand/summary.json.gz')
  it.skipIf(!fs.existsSync(f))('api/data/demand/summary.json.gz is under the budget', () => {
    expect(fs.statSync(f).size).toBeLessThan(DEMAND_RULES.payloadMaxBytesGzip)
  })
})
