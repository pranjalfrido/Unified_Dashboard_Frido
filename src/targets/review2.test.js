import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'
import { buildPlan, productsDown, stockToPlan, planScale } from './planModel.js'
import { pushLever, groupByProduct, LEVER_RULES } from './leverModel.js'
import { targetAccess } from './targetAccess.js'
import { stockLabel, rs, crPlain, leverLine } from './plan/format.js'
import { rsTotal } from '../responsive/phoneMoney.js'
import TargetPlanDesktop from './TargetPlanDesktop.jsx'
import TargetPlanPhone from './TargetPlanPhone.jsx'

const T = { months: { '2027-01': 3.1e8, '2027-02': 2.8e8, '2027-03': 3.0e8 } }
const day = i => `2027-01-${String(i).padStart(2, '0')}`
const month = n => ({
  dailyArr: Array.from({ length: n }, (_, i) => ({ date: day(i + 1), Amazon: 4e6, Shopify: 3e6 })),
  chMap: { Amazon: { rev: 4e6 * n, netRev: 3e6 * n }, Shopify: { rev: 3e6 * n, netRev: 2.4e6 * n } },
  netRevenueCalc: 5.4e6 * n, totalRev: 7e6 * n,
  skuRows: [
    { sku: 'TNP-SB', channel: 'Amazon', category: 'Pillows', subCategory: 'Travel Neck Pillow', units: 20 * n, exc_rev: 1e6 * n },
    { sku: 'TNP-CB', channel: 'Amazon', category: 'Pillows', subCategory: 'Travel Neck Pillow', units: 20 * n, exc_rev: 1e6 * n },
    { sku: 'HEEL', channel: 'Shopify', category: 'Orthotics', subCategory: 'Heel', units: 100 * n, exc_rev: 2e6 * n },
  ],
})
const lastMonth = month(31); lastMonth.skuRows = lastMonth.skuRows.map(r => ({ ...r, units: r.units * 2 }))
const d90 = { chMap: { Amazon: { netRev: 5e8 }, Shopify: { netRev: 3e8 } } }
const inv = [
  { sku: 'TNP-SB', category: 'Pillows', subCategory: 'Travel Neck Pillow', rtdInvt: 5000, avgSale: 20, doi: 250, totalInvt: 5000, rawInvt: 0, rawBlockedInvt: 0 },
  { sku: 'TNP-CB', category: 'Pillows', subCategory: 'Travel Neck Pillow', rtdInvt: 5000, avgSale: 20, doi: 250, totalInvt: 5000, rawInvt: 0, rawBlockedInvt: 0 },
  { sku: 'HEEL', category: 'Orthotics', subCategory: 'Heel', rtdInvt: 30, avgSale: 100, doi: 0.3, totalInvt: 30, rawInvt: 500, rawBlockedInvt: 100 },
]
const mk = (access, extra = {}) => buildPlan({ ym: '2027-01', today: '2027-01-14', targets: T, access, month: { ...month(13), mtdEnd: '2027-01-13' }, last: lastMonth, d90, invSkus: inv, ...extra })

describe('review 1: phone and laptop show the same numbers', () => {
  // The same quantities (lever ₹, other teams' levers, still open, the gap) must show on both pages, each in its own money format.
  const quantities = plan => [...plan.levers.map(l => l.value), plan.otherValue, plan.open, plan.proj.projected, plan.proj.gap].filter(v => v >= 5e4)
  for (const [name, acc] of [['admin', targetAccess({ isAdmin: true })], ['amazon only', targetAccess({ tabs: ['overview', 'overview:targets', 'sales:amazon'] })]]) {
    it(`${name}: lever ₹, other teams' levers, still open, projected and gap are on both pages`, () => {
      const plan = mk(acc), props = { ym: '2027-01', plan, status: 'ready', access: acc, targets: T, today: '2027-01-14', setYm() {}, onBack() {}, onOpenPage() {} }
      const lap = renderToStaticMarkup(h(TargetPlanDesktop, props)), ph = renderToStaticMarkup(h(TargetPlanPhone, props))
      const q = quantities(plan); expect(q.length).toBeGreaterThan(0)
      for (const v of q) {
        expect(ph.includes(rsTotal(Math.abs(v)))).toBe(true)
        expect(lap.includes(rs(Math.abs(v))) || lap.includes(crPlain(v))).toBe(true)
      }
    })
  }
  it('there is no phone input to the plan model: same inputs, same plan', () => {
    const a = mk(targetAccess({ isAdmin: true })), b = mk(targetAccess({ isAdmin: true }))
    expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(a.levers.length).toBe(4)
  })
})

const num0 = v => (typeof v === 'number' ? v : 0)
describe('review 4: push lever', () => {
  it('lists a product once (two SKUs of one product), counts products, and applies the proposed minimums', () => {
    const l = pushLever({ invSkus: inv, skuRows: month(13).skuRows, daysLeft: 18 })
    expect(l.items.filter(i => i.subCategory === 'Travel Neck Pillow')).toHaveLength(1)
    expect(l.items[0].skus).toHaveLength(2); expect(l.items[0].units).toBe(l.items[0].skus.reduce((s, k) => s + k.units, 0))
    // product level: two SKUs with 40 spare units each = 80 for the product: under the minimum of 100, out
    const small = inv.map(s => ({ ...s, rtdInvt: num0(s.avgSale) * (18 + 30) + 40 }))
    const sm = pushLever({ invSkus: small, skuRows: month(13).skuRows, daysLeft: 18 })
    expect(sm.items.filter(i => i.subCategory === 'Travel Neck Pillow')).toEqual([])
    // the same two SKUs with 60 spare each = 120 for the product: in, and the product shows its spare units
    const ok = inv.map(s => ({ ...s, rtdInvt: num0(s.avgSale) * (18 + 30) + 60 }))
    const it = pushLever({ invSkus: ok, skuRows: month(13).skuRows, daysLeft: 18 }).items.find(i => i.subCategory === 'Travel Neck Pillow')
    expect(it).toBeTruthy(); expect(it.spare).toBe(120)
    // under 30 days of stock for the product: out
    expect(pushLever({ invSkus: inv.map(s => ({ ...s, rtdInvt: num0(s.avgSale) * 20 })), skuRows: month(13).skuRows, daysLeft: 18 }).items).toEqual([])
    // nothing qualifies: ₹0 and the empty line says so
    const none = pushLever({ invSkus: small, skuRows: month(13).skuRows, daysLeft: 18, rules: { ...LEVER_RULES, pushMinSpare: 1e9 } })
    expect(none.value).toBe(0); expect(leverLine(none)).toBe('No product has enough spare stock to push.')
  })
  it('groupByProduct sums SKUs and sorts by value', () => {
    const g = groupByProduct([{ sku: 'a', category: 'X', subCategory: 'P', units: 1, value: 5 }, { sku: 'b', category: 'X', subCategory: 'P', units: 2, value: 7 }, { sku: 'c', category: 'X', subCategory: 'Q', units: 1, value: 20 }])
    expect(g.map(x => [x.subCategory, x.value, x.units])).toEqual([['Q', 20, 1], ['P', 12, 3]])
  })
})

describe('review 5: products pulling us down', () => {
  it('one row per product, with its SKUs under it', () => {
    const d = productsDown({ monthRows: month(13).skuRows, lastRows: lastMonth.skuRows, daysDone: 13, lastDim: 31, invSkus: inv })
    const pillow = d.filter(p => p.subCategory === 'Travel Neck Pillow'); expect(pillow).toHaveLength(1); expect(pillow[0].skus.map(s => s.sku).sort()).toEqual(['TNP-CB', 'TNP-SB'])
    expect(pillow[0].rateThen).toBeCloseTo(pillow[0].skus.reduce((s, k) => s + k.rateThen, 0))
  })
})

describe('review 6: stock to hit the next 60 days', () => {
  const skus = [
    { sku: 'S1', category: 'Cushions', avgSale: 10, rtdInvt: 100, rawInvt: 50, rawBlockedInvt: 10, totalInvt: 160 }, // have 140, need 10×1×60=600 → short 460
    { sku: 'S2', category: 'Cushions', avgSale: 1, rtdInvt: 900, rawInvt: 0, rawBlockedInvt: 0, totalInvt: 900 },       // have 900, need 60 → excess 840
    { sku: 'S3', category: 'Cushions', avgSale: 0, rtdInvt: 500, rawInvt: 0, rawBlockedInvt: 0, totalInvt: 500 },       // no demand: ignored
    { sku: 'X1', category: 'Sparepart (Chair & Mobility)', subCategory: 'Sparepart', avgSale: 5, rtdInvt: 10, totalInvt: 77 },
  ]
  it('worked SKU by SKU: shortage and excess are both reported, spare parts counted apart', () => {
    const s = stockToPlan({ invSkus: skus, scale: 1, days: 60 }), c = s.rows.find(r => r.category === 'Cushions')
    expect(c.need).toBe(660); expect(c.have).toBe(1040); expect(c.short).toBe(460); expect(c.excess).toBe(840)
    expect(s.notForSaleUnits).toBe(77); expect(s.rows.some(r => /Spare/.test(r.category))).toBe(false)
    const l = stockLabel(c); expect(l.label).toBe('Short 460'); expect(l.sub).toMatch(/840 excess in other products/)
  })
  it('needed units scale with the plan, not with a single month ratio', () => {
    // run-rate 1 Cr/day; targets: Jan 3.1 Cr/month = 0.1 Cr/day... use a high plan: 60 days at 2 Cr/day → scale 2
    const t = { months: { '2027-01': 62e7, '2027-02': 56e7, '2027-03': 62e7 } } // 2 Cr/day in each month
    expect(planScale({ targets: t, today: '2027-01-14', runRate: 1e7 })).toBeCloseTo(2, 5)
    expect(planScale({ targets: t, today: '2027-01-14', runRate: 4e7 })).toBe(1) // never below today's pace
    expect(planScale({ targets: t, today: '2027-01-14', runRate: 0 })).toBe(1)
  })
})
