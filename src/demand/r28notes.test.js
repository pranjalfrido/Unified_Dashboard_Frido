// @vitest-environment jsdom
// r28: (1) Critical & watch, Planner and Summary read the SAME plan: same critical count, same order qty / gap / ₹ lost per product, for Forecast and Best 30d, also after switching in the same session.
// (2) The Notes column helper: short words, priority, max 2 + "+N", only the expedite is red, filters, no cost wording.
import { describe, it, expect, vi } from 'vitest'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { buildNotes, hasNote, NOTE_MAX, NOTE_FILTERS } from './notes.js'
import { criticalModel, productOrderQty } from './criticalModel.js'
import { summaryKpis, rollupProducts } from './product.js'
import { defaultControls, planAll } from './plan.js'
import { withChoice, defaultChoice } from './rateChoice.js'
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { inrShort } from './format.js'
import { fixtureSummary as S, fixtureToday as TODAY } from './fixtures.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../authFetch.js', () => ({ authFetch: vi.fn() }))
const n0 = v => Math.round(Number(v)).toLocaleString('en-IN')

const CHOICES = [['Forecast', defaultChoice()], ['Best 30d', { ...defaultChoice(), method: 'best', window: 30 }]]

describe('Critical = Planner = Summary (pure model)', () => {
  for (const [label, choice] of CHOICES) {
    it(`${label}: one critical count and the same per-product numbers`, () => {
      const plan = planAll(S, withChoice(defaultControls(), choice), TODAY), products = rollupProducts(plan, S)
      const k = summaryKpis(plan, products, S, TODAY)
      const m = criticalModel(plan, products, S, TODAY)
      const plannerCritical = products.filter(p => p.bucket === 'critical')   // the Planner's Critical filter
      expect(m.critical.length).toBe(k.criticalCount)
      expect(m.critical.length).toBe(plannerCritical.length)
      const byKey = new Map(products.map(p => [p.key, p]))
      for (const c of m.critical) {
        const p = byKey.get(c.key)
        expect(c.gapDays).toBe(p.gapDays); expect(c.gapLoss).toBe(p.gapLoss)
        expect(productOrderQty(c, {})).toBe(productOrderQty(p, {}))
        expect(productOrderQty(c, {})).toBe(p.rows.filter(r => !r.notForSale || p.rows.length === 1).reduce((a, r) => a + r.orderQty, 0))
      }
      // the rows are the plan rows themselves: no second plan
      for (const c of m.critical) for (const r of c.rows) expect(plan.bySku[r.sku]).toBe(r)
      // Critical-tab ₹ lost = sum over the same critical products the Summary counts
      expect(m.critical.reduce((a, p) => a + p.gapLoss, 0)).toBeCloseTo(plannerCritical.reduce((a, p) => a + p.gapLoss, 0), 6)
    })
  }
  it('Forecast and Best 30d really differ (the test can tell them apart)', () => {
    const f = planAll(S, withChoice(defaultControls(), CHOICES[0][1]), TODAY), b = planAll(S, withChoice(defaultControls(), CHOICES[1][1]), TODAY)
    expect(f.rows.some((r, i) => r.rate !== b.rows[i].rate)).toBe(true)
  })
})

// the cached payload too (skipped when the file is absent)
const P = 'api/data/demand/summary.json.gz'
const real = fs.existsSync(P) ? JSON.parse(gunzipSync(fs.readFileSync(P)).toString('utf8')) : null
describe.skipIf(!real)('Critical = Planner = Summary on the cached payload', () => {
  for (const [label, choice] of CHOICES) {
    it(`${label}: same critical count and ₹ lost, Critical rows are the plan rows`, () => {
      const today = real.asOf || real.generatedAt.slice(0, 10)
      const plan = planAll(real, withChoice(defaultControls(), choice), today), products = rollupProducts(plan, real)
      const k = summaryKpis(plan, products, real, today), m = criticalModel(plan, products, real, today)
      expect(m.critical.length).toBe(k.criticalCount); expect(m.critical.length).toBe(products.filter(p => p.bucket === 'critical').length)
      expect(m.critical.length).toBeGreaterThan(0)
      for (const c of m.critical.slice(0, 200)) for (const r of c.rows) expect(plan.bySku[r.sku]).toBe(r)
    })
  }
})

describe('Critical = Planner = Summary (rendered, same session)', () => {
  it('counts and the top product match on all three tabs, and again after switching the rate choice', async () => {
    vi.stubEnv('VITE_DEMAND_FIXTURE', '1')
    const { useDemandPlan } = await import('./ui/useDemandPlan.js')
    const { default: SummaryTab } = await import('./ui/SummaryTab.jsx')
    const { default: OrderPlannerTab } = await import('./ui/OrderPlannerTab.jsx')
    const { default: CriticalTab } = await import('./ui/CriticalTab.jsx')
    let dd
    function Probe() {
      const d = useDemandPlan({ isAdmin: true, allowedTabs: null })
      dd = d
      if (!d.plan) return h('div', null, 'loading')
      const dx = { ...d, goTab: () => {}, plannerFilter: { bucket: 'critical' } }
      return h('div', null, h('div', { id: 'sum' }, h(SummaryTab, { d: dx, phone: false })), h('div', { id: 'pl' }, h(OrderPlannerTab, { d: dx, phone: false })), h('div', { id: 'cr' }, h(CriticalTab, { d: dx, phone: false })))
    }
    const div = document.createElement('div'); document.body.appendChild(div)
    const root = createRoot(div)
    const settle = async () => { await act(async () => { await new Promise(r => setTimeout(r, 60)) }); await act(async () => { await new Promise(r => setTimeout(r, 60)) }) }
    await act(async () => { root.render(h(Probe)) }); await settle()
    const read = () => {
      const t = id => div.querySelector('#' + id).textContent
      const sum = Number(/Critical now\D*([\d,]+)/.exec(t('sum'))[1].replace(/,/g, ''))
      const pl = Number(/([\d,]+) products/.exec(t('pl'))[1].replace(/,/g, ''))
      const cr = Number(/Critical\D*?([\d,]+) products/.exec(t('cr'))[1].replace(/,/g, ''))
      return { sum, pl, cr }
    }
    for (const [label, patch] of [['Forecast', null], ['Best 30d', { method: 'best', window: 30 }], ['Forecast again', { method: 'forecast' }], ['Best 7d', { method: 'best', window: 7 }]]) {
      if (patch) { await act(async () => { dd.setRateChoice(patch) }); await settle() }
      const want = dd.products.filter(p => p.bucket === 'critical').length
      const got = read()
      expect(got, label).toEqual({ sum: want, pl: want, cr: want })
      // the top critical product: same gap and ₹ lost text on Summary, Planner and Critical
      const top = [...dd.products].filter(p => p.bucket === 'critical').sort((a, b) => b.gapLoss - a.gapLoss)[0]
      if (top && top.gapLoss > 0) {
        const qty = n0(productOrderQty(top, dd.qtyEdits))
        for (const id of ['pl', 'cr']) {
          const link = [...div.querySelectorAll('#' + id + ' button.dp-link')].find(e => e.textContent === top.name)
          expect(link, `${label} ${id} shows the top critical product`).toBeTruthy()
          let row = link
          for (let i = 0; i < 8 && row && !row.textContent.includes(`${n0(top.gapDays)} d`); i++) row = row.parentElement
          expect(row, `${label} ${id} row`).toBeTruthy()
          expect(row.textContent, `${label} ${id} ₹ lost`).toContain(inrShort(top.gapLoss))
          const typed = [...row.querySelectorAll('input[aria-label="Order qty"]')].map(i => n0(i.value.replace(/,/g, '')))   // a one-SKU product shows its qty in an input
          expect(row.textContent.includes(qty) || typed.includes(qty), `${label} ${id} qty ${qty}`).toBe(true)
        }
      }
    }
    act(() => root.unmount()); div.remove()
  })
})

describe('Notes column helper', () => {
  const idx = new Map()
  const base = { idx, summary: {}, admin: true, showInvestigate: true, fmt: s => s }
  const row = o => ({ sku: 'A', product: 'P', orderQty: 0, ...o })
  it('no notes for a clean row; no cost wording anywhere', () => {
    const n = buildNotes([row()], { ...base, single: true })
    expect(n.list).toEqual([]); expect(n.shown).toEqual([]); expect(n.more).toBe(0)
  })
  it('PO check is amber and clickable, Low sales is grey, max 2 shown then +N with the rest in the hover', () => {
    const n = buildNotes([row({ poChip: true, poLeftOut: true, poLeftOutN: 1, backlogDays: 12 })], { ...base, why: 'supply', single: true, productOverrides: {}, overrides: { A: { method: 'custom', customRate: 4 } } })
    expect(n.list.map(x => x.id)).toEqual(['po', 'backlog', 'low', 'custom'])
    expect(n.shown.map(x => x.label)).toEqual(['PO check', 'Backlog']); expect(NOTE_MAX).toBe(2)
    expect(n.shown[0]).toMatchObject({ tone: 'amber', action: 'product' }); expect(n.shown[1].tone).toBe('grey')
    expect(n.more).toBe(2); expect(n.moreTitle).toBe('Low sales, Custom rate')
    expect(n.list.find(x => x.id === 'low').title).toBe('Low sales here are supply-limited.')
    expect(n.list.find(x => x.id === 'custom').label).toBe('Custom rate')
    expect(n.list.map(x => x.label + x.title).join(' ')).not.toMatch(/cost|margin|cogs|cm1|cm2|s&d/i)
  })
  it('only the expedite is red and it comes first, short, with the full lines on hover', () => {
    const r = row({ expedite: { po: 'PO1', eta: '2027-02-01', pending: 100 }, inboundGapDays: 74, gapDays: 74, poChip: true })
    const n = buildNotes([r], { ...base, single: true, fmt: s => s })
    const red = n.list.filter(x => x.tone === 'red')
    expect(red.length).toBe(1); expect(n.list[0].id).toBe('expedite')
    expect(n.list[0].label).toMatch(/^Expedite 1 PO · gap 74 d$/)
    expect(n.list[0].title.length).toBeGreaterThan(n.list[0].label.length - 1)
  })
  it('filters: PO check / Investigate / Expedite / Check', () => {
    expect(NOTE_FILTERS.map(([v]) => v)).toEqual(['po', 'investigate', 'expedite', 'check'])
    const rows = [row({ poChip: true })]
    expect(hasNote(rows, 'po', { ...base, single: true })).toBe(true)
    expect(hasNote(rows, 'expedite', { ...base, single: true })).toBe(false)
    expect(hasNote(rows, '', { ...base })).toBe(true)
  })
  it('a suspect PO also reads as PO check (amber)', () => {
    const n = buildNotes([row({ poSuspect: true })], { ...base, single: true })
    expect(n.list[0]).toMatchObject({ id: 'po', label: 'PO check', tone: 'amber' }); expect(n.list[0].title).toContain('PO quantity looks wrong')
  })
})
