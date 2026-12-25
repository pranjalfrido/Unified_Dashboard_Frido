import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ActionList from '../actions/ActionCard.jsx'
import { segmentAtRiskMonthly } from '../actions/actionModel.js'
import { buildCustomerActions, customerActionsForTab, customerActionCtx } from './customerActionRules.js'
import { ACTION_CUSTOMER as A } from '../config/metricTargets.js'

// Frozen copy of the prebuilt file: the 1-11 Dec 2026 view the page opens on.
const file = JSON.parse(readFileSync(new URL('./fixtures/customer-data-2026-12-12.json', import.meta.url), 'utf8'))
const real = file.views['{"end":"2026-12-11","start":"2026-12-01"}']
const clone = o => JSON.parse(JSON.stringify(o))
const ctxOf = (d, today = '2026-12-12') => customerActionCtx(d, '2026-12-01', '2026-12-11', today)
const ids = list => list.map(a => a.id)
const days = n => Array.from({ length: n }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)

describe('customer actions on the cached 1-11 Dec data', () => {
  const list = buildCustomerActions(ctxOf(real))
  it('fires the rules the audit expected', () => {
    for (const id of ['overview:ltvcac', 'purchase:due', 'rfm:cannotlose', 'rfm:migration', 'spend:deep']) expect(ids(list)).toContain(`customer:${id}`)
  })
  it('migration carries a revenue-at-risk figure (customers slid x avg revenue of the segment left)', () => {
    const m = list.find(x => x.id === 'customer:rfm:migration')
    expect(m.impactInr == null || m.impactInr > 0).toBe(true)
  })
  it('every card with a rupee figure has an explicit valid kind and period', () => {
    const KINDS = { 'overview:ltvcac': ['atRisk', 'month'], 'overview:stepdown': ['loss', 'month'], 'trends:cacup': ['loss', 'month'], 'trends:costly': ['loss', 'month'], 'cohort:m1': ['atRisk', 'once'], 'purchase:due': ['atRisk', 'once'], 'rfm:cannotlose': ['value', 'month'], 'rfm:migration': ['value', 'month'], 'spend:deep': ['loss', 'month'] }
    const withInr = list.filter(a => a.impactInr != null)
    expect(withInr.length).toBeGreaterThan(0)
    for (const a of withInr) { const want = KINDS[a.id.replace('customer:', '')]; expect(want, a.id).toBeTruthy(); expect([a.impactKind, a.impactPer]).toEqual(want) }
  })
  it('does not fire O2 (under 14 complete days), A1, R1 or D1', () => {
    for (const id of ['overview:stepdown', 'trends:cacup', 'cohort:m1', 'spend:gap']) expect(ids(list)).not.toContain(`customer:${id}`)
  })
  it('names the real categories and segments', () => {
    const t = id => list.find(a => a.id === `customer:${id}`)
    expect(t('purchase:due').problem).toMatch(/Orthotics/)
    expect(t('rfm:cannotlose').problem).toMatch(/42,824/)
    expect(t('spend:deep').problem).toMatch(/Cushions/)
    expect(t('rfm:cannotlose').impactInr).toBeCloseTo(segmentAtRiskMonthly(real.rfm.find(x => x.segment === 'Cannot Lose Them').totalRevenue), 0) // 12-month revenue / 12 x churn share
    expect(t('rfm:cannotlose').impactKind).toBe('value'); expect(t('rfm:cannotlose').impactPer).toBe('month'); expect(t('rfm:cannotlose').why).toMatch(/12 months/)
  })
  it('every business card has a perm, an owner and an action; data checks are grey with owner Data', () => {
    for (const a of list) {
      expect(a.perm).toBe('customer')
      if (a.severity === 'data') { expect(a.owner).toBe('Data'); expect(a.impactInr).toBeNull() } else { expect(a.owner).toBeTruthy(); expect(a.action).toBeTruthy() }
    }
  })
  it('the Overview tab shows only its cards; each tab only its own', () => {
    expect(ids(customerActionsForTab(list, 'overview')).every(i => i.startsWith('customer:overview:'))).toBe(true)
    expect(ids(customerActionsForTab(list, 'rfm')).every(i => i.startsWith('customer:rfm:'))).toBe(true)
  })
  it('ranks bad before warn', () => {
    const sev = list.filter(a => a.severity !== 'data').map(a => a.severity)
    expect(sev).toEqual([...sev].sort((a, b) => (a === 'bad' ? 0 : 1) - (b === 'bad' ? 0 : 1)))
  })
  it('renders on desktop and phone', () => {
    const d = renderToStaticMarkup(createElement(ActionList, { actions: customerActionsForTab(list, 'rfm'), phone: false }))
    expect(d).toContain('data-testid="action-card"')
    const p = renderToStaticMarkup(createElement(ActionList, { actions: customerActionsForTab(list, 'rfm'), phone: true }))
    expect(p).toContain('ac ph')
  })
})

describe('does not fire / materiality', () => {
  it('Cannot lose them below the customer floor stays silent', () => {
    const d = clone(real); d.rfm.find(r => r.segment === 'Cannot Lose Them').customers = A.cannotLoseMinCustomers - 1
    expect(ids(buildCustomerActions(ctxOf(d)))).not.toContain('customer:rfm:cannotlose')
  })
  it('due categories below the floor stay silent', () => {
    const d = clone(real); d.repurchaseDue.forEach(r => { r.dueCustomers = A.dueMinCustomers - 1 })
    expect(ids(buildCustomerActions(ctxOf(d)))).not.toContain('customer:purchase:due')
  })
  it('deep discount needs both the share and the depth', () => {
    const d = clone(real); d.categoryDiscountAnalysis.forEach(r => { r.avgDiscPct = 5 })
    expect(ids(buildCustomerActions(ctxOf(d)))).not.toContain('customer:spend:deep')
    const e = clone(real); e.categoryDiscountAnalysis.forEach(r => { r.totalOrders = 10 })
    expect(ids(buildCustomerActions(ctxOf(e)))).not.toContain('customer:spend:deep')
  })
  it('LTV:CAC on margin at or above the bar stays silent', () => {
    const d = clone(real); d.kpis.ltv12 = d.kpis.cac * 20
    expect(ids(buildCustomerActions(ctxOf(d)))).not.toContain('customer:overview:ltvcac')
  })
})

describe('rules that need the right data', () => {
  it('A1 fires when CAC is up 10%+ and ROAS down', () => {
    const d = clone(real); d.prevKpis.cac = d.kpis.cac / 1.2; d.prevKpis.roas = d.kpis.roas * 1.1
    const a = buildCustomerActions(ctxOf(d)).find(x => x.id === 'customer:trends:cacup')
    expect(a).toBeTruthy(); expect(a.severity).toBe('bad'); expect(a.problem).toMatch(/20\./)
  })
  it('A1 stays silent when ROAS did not fall', () => {
    const d = clone(real); d.prevKpis.cac = d.kpis.cac / 1.2; d.prevKpis.roas = d.kpis.roas * 0.9
    expect(ids(buildCustomerActions(ctxOf(d)))).not.toContain('customer:trends:cacup')
  })
  it('D1 fires above the repeat-gap bar and not at it', () => {
    const d = clone(real); const by = d.discountRepeatRateByFirst
    by.find(r => r.type === 'Discounted').repeatRate = 40; by.find(r => r.type === 'Non-Discounted').repeatRate = 30
    expect(ids(buildCustomerActions(ctxOf(d)))).toContain('customer:spend:gap')
    by.find(r => r.type === 'Discounted').repeatRate = 30 + A.discountGapPts
    expect(ids(buildCustomerActions(ctxOf(d)))).not.toContain('customer:spend:gap')
  })
  it('O2 fires on 14+ complete days with spend and new customers both down 25%+', () => {
    const ds = days(16)
    const d = { kpis: real.kpis, prevKpis: real.prevKpis, daily: ds.map((k, i) => ({ date: k, totalOrders: 100, grossSales: 1e5, newCustomers: i < 8 ? 100 : 40, repeatCustomers: 10 })), dailySpend: ds.map((k, i) => ({ date: k, totalSpend: i < 8 ? 1e5 : 4e4 })) }
    const c = customerActionCtx(d, '2026-11-01', '2026-11-16', '2026-12-12')
    const a = buildCustomerActions(c).find(x => x.id === 'customer:overview:stepdown')
    expect(a).toBeTruthy(); expect(a.problem).toMatch(/fell 6\d%/)
    expect(a.impactInr).toBeGreaterThan(0) // first orders lost a month x AOV
    // 13 days: the 14-day guard keeps it silent
    const short = { ...d, daily: d.daily.slice(0, 13), dailySpend: d.dailySpend.slice(0, 13) }
    expect(ids(buildCustomerActions(customerActionCtx(short, '2026-11-01', '2026-11-13', '2026-12-12')))).not.toContain('customer:overview:stepdown')
  })
  it('A2 names the costly days and skips when only one day is costly', () => {
    const ds = days(10)
    const mkd = costly => ({ kpis: real.kpis, prevKpis: real.prevKpis, daily: ds.map(k => ({ date: k, totalOrders: 100, grossSales: 1e5, newCustomers: 100, repeatCustomers: 5 })), dailySpend: ds.map((k, i) => ({ date: k, totalSpend: costly.includes(i) ? 3e5 : 1e5 })) })
    const a = buildCustomerActions(customerActionCtx(mkd([3, 7]), '2026-11-01', '2026-11-10', '2026-12-12')).find(x => x.id === 'customer:trends:costly')
    expect(a).toBeTruthy(); expect(a.problem).toMatch(/4 Nov/); expect(a.button.kind).toBe('export')
    expect(ids(buildCustomerActions(customerActionCtx(mkd([3]), '2026-11-01', '2026-11-10', '2026-12-12')))).not.toContain('customer:trends:costly')
  })
  it('R1 fires on a complete cohort below its average and never on an unfinished one', () => {
    const co = (m, n0, n1) => [{ cohortMonth: m, cohortIndex: 0, customers: n0 }, { cohortMonth: m, cohortIndex: 1, customers: n1 }]
    const base = ['2026-01', '2026-02', '2026-03', '2026-04'].flatMap(m => co(m, 10000, 600))
    const d = { kpis: real.kpis, prevKpis: real.prevKpis, daily: [], dailySpend: [], cohort: [...base, ...co('2026-05', 10000, 400)] }
    const a = buildCustomerActions(customerActionCtx(d, '2026-06-01', '2026-06-30', '2026-07-01')).find(x => x.id === 'customer:cohort:m1')
    expect(a).toBeTruthy(); expect(a.problem).toMatch(/May 2026/)
    // the same cohort when its month 1 has not ended yet: no card
    expect(ids(buildCustomerActions(customerActionCtx(d, '2026-05-01', '2026-05-20', '2026-05-21')))).not.toContain('customer:cohort:m1')
  })
})

describe('data checks', () => {
  it('a large undefined Others bucket gives a grey card, never a business action', () => {
    const d = clone(real)
    const a = buildCustomerActions(ctxOf(d)).find(x => x.id === 'customer:rfm:others')
    expect(a).toBeTruthy(); expect(a.severity).toBe('data'); expect(a.owner).toBe('Data')
    const small = clone(real); small.rfm.find(r => r.segment === 'Others').totalRevenue = 1
    expect(ids(buildCustomerActions(ctxOf(small)))).not.toContain('customer:rfm:others')
  })
  it('a partial day is named in a grey card', () => {
    const d = clone(real)
    const a = buildCustomerActions(ctxOf(d, '2026-12-11')).find(x => x.id === 'customer:overview:partial')
    expect(a).toBeTruthy(); expect(a.severity).toBe('data')
  })
})
