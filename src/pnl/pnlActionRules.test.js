import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { computeMarginRules } from '../responsive/useMarginRules.js'
import { buildPnlActions, priceRiseFor, periodDays, dragOf } from './pnlActionRules.js'
import { rankActions } from '../actions/actionModel.js'
import ActionList from '../actions/ActionCard.jsx'

// 30-day period so the per-month scale is 1
const base = { startDate: '2026-11-01', endDate: '2026-11-30' }
const mk = (sc, o = {}) => {
  const gross = o.gross ?? 1000000, net = o.net ?? gross * 0.8, cm1Pct = o.cm1Pct ?? 40
  return { cat: 'Cat', sc, gross, excRev: gross * 0.85, net, units: o.units ?? 1000, totalReturnRev: o.totalReturnRev ?? gross * 0.05, returnPct: o.returnPct ?? 5,
    cogsPct: o.cogsPct ?? 30, gmPct: o.gmPct ?? 60, sndPct: o.sndPct ?? 8, cm1Pct, cm1: net * cm1Pct / 100, spend: o.spend ?? 0, cm2: o.cm2 ?? net * cm1Pct / 100, cm2Pct: o.cm2Pct ?? cm1Pct, roas: o.roas ?? null, cogsEstimated: !!o.cogsEstimated }
}
const run = (rows, extra = {}, prevRows = null, avail = { cm1: true, cogs: true, ret: true, spend: true }) => {
  const margin = computeMarginRules({ rows, tab: 'shopify', avail, prevRows })
  return buildPnlActions({ tab: 'shopify', title: 'D2C', margin, fvRows: rows, kpi: { cm1Pct: 25 }, ...base, ...extra })
}
const ids = a => a.map(x => x.id)

describe('helpers', () => {
  it('price rise lifts CM1 to the bar', () => { expect(priceRiseFor(20, 30)).toBeCloseTo(0.1428, 3); expect(priceRiseFor(35, 30)).toBe(0) })
  it('period days and drag', () => { expect(periodDays('2026-12-01', '2026-12-11')).toBe(11); expect(dragOf({ sndPct: 30, cogsPct: 40 })).toBe('S&D'); expect(dragOf({ sndPct: 5, cogsPct: 50 })).toBe('COGS') })
})

describe('CM1 below the bar', () => {
  const rows = [mk('Neck Pillow', { cm1Pct: 15, cogsPct: 55, sndPct: 8 }), mk('Wedge Cushion', { cm1Pct: 18, cogsPct: 50, sndPct: 9 }), mk('Good One'), mk('Heavy Mat', { cm1Pct: 12, cogsPct: 20, sndPct: 40 })]
  it('fires a channel card naming the top 3 with a driver-specific action', () => {
    const a = run(rows)
    expect(ids(a)).toContain('pnl-shopify-channel-cm1')
    const ch = a.find(x => x.id === 'pnl-shopify-channel-cm1')
    expect(ch.problem).toMatch(/CM1 is 25.0% against the 30% bar/)
    expect(ch.severity).toBe('bad')
    expect(ch.impactInr).toBeGreaterThan(0); expect(ch.impactKind).toBe('loss'); expect(ch.impactPer).toBe('month')
    expect(ch.action).toMatch(/Heavy Mat \(check weight slab and courier\)/)
  })
  it('every card with a rupee figure is loss per month', () => {
    const a = run(rows).filter(x => x.impactInr != null)
    expect(a.length).toBeGreaterThan(0)
    for (const x of a) { expect(x.impactKind).toBe('loss'); expect(x.impactPer).toBe('month') }
  })
  it('names a product once across cards', () => {
    const a = run(rows)
    const txt = a.filter(x => x.severity !== 'data').map(x => x.action)
    const count = n => txt.filter(t => t.includes(n)).length
    expect(count('Neck Pillow')).toBe(1)
    expect(count('Heavy Mat')).toBe(1)
  })
  it('COGS card carries a Simulate button when the page has one', () => {
    const r = [mk('A', { cm1Pct: 10, cogsPct: 60 }), mk('B', { cm1Pct: 12, cogsPct: 58 }), mk('C', { cm1Pct: 14, cogsPct: 57 }), mk('D', { cm1Pct: 16, cogsPct: 56 }), mk('E')]
    const a = run(r, { canSimulate: true }), c = a.find(x => x.id === 'pnl-shopify-cm1-cogs')
    expect(c.button.kind).toBe('simulate')
    expect(c.action).toMatch(/Raise the price of D by about/)
  })
  it('does not fire when everything is above the bar', () => { expect(run([mk('A'), mk('B')], { kpi: { cm1Pct: 40 } }).filter(x => x.severity !== 'data')).toEqual([]) })
  it('below materiality: a tiny product is ignored', () => {
    const r = [mk('Big', { gross: 5000000 }), mk('Tiny', { gross: 1000, units: 5, cm1Pct: -50, cogsPct: 120 })]
    expect(run(r).some(x => (x.action || '').includes('Tiny'))).toBe(false)
  })
})

describe('loss after ads', () => {
  const r = [mk('Posture Pro', { cm1Pct: 35, spend: 300000, cm2: -200000, cm2Pct: -25, roas: 2.75 }), mk('Fine')]
  it('fires, names ROAS vs breakeven, exports, per month', () => {
    const c = run(r, { kpi: { cm1Pct: 40 } }).find(x => x.id === 'pnl-shopify-loss-after-ads')
    expect(c.owner).toBe('Marketing'); expect(c.impactInr).toBe(200000); expect(c.button.kind).toBe('export'); expect(c.action).toMatch(/Posture Pro/)
  })
  it('scales a short period to 30 days', () => {
    const c = run(r, { kpi: { cm1Pct: 40 }, startDate: '2026-12-01', endDate: '2026-12-15' }).find(x => x.id === 'pnl-shopify-loss-after-ads')
    expect(c.impactInr).toBe(400000)
  })
  it('below the minimum impact is dropped', () => {
    const t = [mk('Small', { spend: 1000, cm2: -500, cm2Pct: -1, roas: 4 }), mk('Fine')]
    expect(run(t, { kpi: { cm1Pct: 40 } }).some(x => x.id === 'pnl-shopify-loss-after-ads')).toBe(false)
  })
})

describe('estimated COGS and the cost-sheet guard', () => {
  const rows = [mk('Est A', { cm1Pct: 10, cogsPct: 60, cogsEstimated: true, spend: 100000, cm2: -90000, roas: 3 }), mk('Real B', { cm1Pct: 12, cogsPct: 62 }), mk('Fine')]
  it('an individually estimated product gets a Finance card and no COGS card', () => {
    const a = run(rows), f = a.find(x => x.id === 'pnl-shopify-cogs-estimated')
    expect(f.owner).toBe('Finance'); expect(f.severity).toBe('warn')
    expect(a.some(x => (x.action || '').includes('Est A') && x.id !== 'pnl-shopify-cogs-estimated')).toBe(false)
  })
  it('cost sheet not loaded: one grey Data check and no COGS-based business card', () => {
    const a = run(rows, { cogsFailed: true })
    const data = a.filter(x => x.severity === 'data')
    expect(data.map(x => x.id)).toEqual(['pnl-shopify-cost-sheet'])
    expect(data[0].owner).toBe('Data')
    expect(a.filter(x => x.severity !== 'data').map(x => x.id).filter(i => /cm1|loss|thin|cogs|scale/.test(i))).toEqual([])
  })
  it('S&D, price given up and returns still work without the cost sheet', () => {
    const r = [mk('Heavy', { sndPct: 40 }), mk('Fine')]
    expect(run(r, { cogsFailed: true }).some(x => x.id === 'pnl-shopify-snd')).toBe(true)
  })
  it('COGS above 100% of net is a data check, never a business card', () => {
    const a = run([mk('Bad cost', { cogsPct: 130 }), mk('Fine')], { kpi: { cm1Pct: 40 } })
    expect(a.find(x => x.id === 'pnl-shopify-cogs-over-net').severity).toBe('data')
  })
})

describe('price given up, returns, scale ads', () => {
  const prev = { 'Cat::Cheap': { gross: 1000000, units: 1000, returnRev: 40000 }, 'Cat::Ret': { gross: 1000000, units: 1000, returnRev: 50000 }, 'Cat::Fine': { gross: 1000000, units: 1000, returnRev: 50000 }, 'Cat::Jump': { gross: 1000000, units: 1000, returnRev: 50000 } }
  it('ASP down fires without COGS', () => {
    const rows = [mk('Cheap', { gross: 800000, units: 1000 }), mk('Fine')]
    const c = run(rows, { cogsFailed: true, kpi: { cm1Pct: 40 } }, prev).find(x => x.id === 'pnl-shopify-price-given-up')
    expect(c.owner).toBe('Category'); expect(c.impactInr).toBe(200000); expect(c.action).toMatch(/Cheap/)
  })
  it('returns above bar names the product, links to Return analysis on D2C', () => {
    const rows = [mk('Sandal', { returnPct: 35, totalReturnRev: 350000 }), mk('Fine')]
    const c = run(rows, { kpi: { cm1Pct: 40 } }).find(x => x.id === 'pnl-shopify-returns')
    expect(c.button.kind).toBe('link'); expect(c.problem).toMatch(/more than 25%/)
  })
  it('returns jump is a separate card for other products', () => {
    const rows = [mk('Ret', { returnPct: 30, totalReturnRev: 300000 }), mk('Jump', { returnPct: 20, totalReturnRev: 200000 }), mk('Fine', { returnPct: 5 })]
    const a = run(rows, { kpi: { cm1Pct: 40 } }, prev)
    expect(a.find(x => x.id === 'pnl-shopify-returns-up').action).toMatch(/Jump/)
    expect(a.find(x => x.id === 'pnl-shopify-returns-up').action).not.toMatch(/Ret\b/)
  })
  it('scale ads: good card when ROAS and CM2 are strong, off when estimated or sheet missing', () => {
    const rows = [mk('Star', { spend: 100000, roas: 6, cm2Pct: 40, cm2: 300000 }), mk('Fine')]
    const c = run(rows, { kpi: { cm1Pct: 40 } }).find(x => x.id === 'pnl-shopify-scale-ads')
    expect(c.severity).toBe('good')
    expect(run(rows, { kpi: { cm1Pct: 40 }, cogsFailed: true }).some(x => x.id === 'pnl-shopify-scale-ads')).toBe(false)
  })
  it('returns not captured and Mobility not-listed are data checks', () => {
    const a = run([mk('Fine')], { returnsNotCaptured: true, mobNotListed: 2, kpi: { cm1Pct: 40 } }, null, { cm1: true, cogs: true, ret: false, spend: true })
    expect(ids(a)).toEqual(expect.arrayContaining(['pnl-shopify-returns-missing', 'pnl-shopify-mobility-list']))
    expect(a.every(x => x.severity === 'data')).toBe(true)
  })
})

describe('ranking and render', () => {
  it('bad before warn, data last', () => {
    const rows = [mk('Neck', { cm1Pct: 10, cogsPct: 60 }), mk('Sandal', { returnPct: 35, totalReturnRev: 350000 }), mk('Fine')]
    const a = rankActions(run(rows, { mobNotListed: 1 }))
    const sev = a.map(x => x.severity), last = sev.lastIndexOf('data')
    expect(sev.indexOf('bad')).toBeLessThan(sev.indexOf('warn'))
    expect(last).toBe(sev.length - 1)
  })
  it('renders cards on desktop and phone', () => {
    const a = run([mk('Neck', { cm1Pct: 10, cogsPct: 60 }), mk('Fine')])
    expect(renderToStaticMarkup(createElement(ActionList, { actions: a, phone: false }))).toContain('data-testid="action-card"')
    expect(renderToStaticMarkup(createElement(ActionList, { actions: a, phone: true }))).toContain('ac ph')
  })
  it('nothing without a margin result or while in progress', () => {
    expect(buildPnlActions({ tab: 'shopify', margin: null })).toEqual([])
    expect(run([mk('Neck', { cm1Pct: 10 })], { inProgress: true })).toEqual([])
  })
})
