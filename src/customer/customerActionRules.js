// Customer Intelligence action cards (docs/actions/CUSTOMER_SUPPORT_RULES.md). Pure functions, no React, no new data: every rule reads the
// response the page already loaded (/api/customer or public/customer-data.json). Thresholds: config/metricTargets.js (ACTION_CUSTOMER,
// plus the existing CUSTOMER_RULES / ACTION_RULES). Customer ids / phones are not on the page, so every export is counts by group.
// Ids are `customer:<tab>:<rule>` so a tab shows only its own cards (customerActionsForTab); the Overview "Top actions" gets the whole list.
import { ACTION_CUSTOMER as A, ACTION_RULES } from '../config/metricTargets.js'
import { makeAction, dataCheck, segmentAtRiskMonthly, rankActions, exportButton, linkButton, inrShort, nameList } from '../actions/actionModel.js'
import { fmtN, fmtUnit } from '../utils.js'
import { ltvCacOnMargin, paybackMargin } from './customerDerive.js'
import { buildSeries, dayStatus, chg, dayLabel, monthLabel, rangeLabel, prevPeriod } from './intel/intelModel.js'
import { latestCohortM1 } from './customerRules.js'

const PERM = 'customer'
const NAV = { page: 'customer' }
const mk = (tab, rule, o) => makeAction({ perm: PERM, nav: NAV, ...o, id: `customer:${tab}:${rule}`, page: 'customer' })
const dc = (tab, rule, o) => dataCheck({ perm: PERM, nav: NAV, ...o, id: `customer:${tab}:${rule}`, page: 'customer' })
const Lk = v => (v >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : fmtN(Math.round(v)))
const Cr = v => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : inrShort(v))
// Range totals are converted to a month (30 days) with the days in the range; snapshot estimates are 'once'.
const rangeDays = ctx => { const a = Date.parse(`${ctx.start}T00:00:00Z`), b = Date.parse(`${ctx.end}T00:00:00Z`); return Number.isFinite(a) && Number.isFinite(b) && b >= a ? Math.round((b - a) / 864e5) + 1 : null }
const perMonth = (ctx, v) => { const d = rangeDays(ctx); return v != null && d ? v * ACTION_RULES.daysPerMonth / d : v }
const minImpact = v => v == null || v >= ACTION_RULES.minImpactInr

// The page's own context (same shape CustomerIntelV2 builds); the phone view calls this with its props.
export function customerActionCtx(data, start, end, today) {
  if (!data) return null
  return { data, k: data.kpis || {}, p: data.prevKpis || {}, start, end, partial: dayStatus(data, end, today) }
}

const completeDays = ctx => buildSeries(ctx.data, 'daily', ctx.partial).filter(r => !r.partial)

// Overview O1: LTV:CAC on margin under the bar. ₹ = the spend in scope that does not earn its keep on margin (estimate: margin is the fixed 35 %).
function ltvCacCard(ctx) {
  const { k } = ctx
  const lm = ltvCacOnMargin(k)
  if (lm == null || !(k.ltvCac > 0) || lm >= A.ltvCacMarginMin || !(k.totalCustomers >= 100)) return null
  const m = Math.round(paybackMargin().margin * 100)
  const meta = k.totalSpend > 0 ? k.metaSpend / k.totalSpend * 100 : 0
  const impact = k.totalSpend > 0 ? perMonth(ctx, k.totalSpend * (1 - lm / A.ltvCacMarginMin)) : null
  if (!minImpact(impact)) return null
  return mk('overview', 'ltvcac', {
    severity: 'warn', owner: 'Marketing',
    problem: `Each new customer earns back only ${lm.toFixed(2)}x its acquisition cost on margin (bar ${A.ltvCacMarginMin}x), against ${k.ltvCac.toFixed(2)}x on revenue.`,
    why: `Estimate: 12-month revenue per customer (${fmtUnit(k.ltv12)}) at a fixed ${m}% margin, not the P&L margin, against a CAC of ${fmtUnit(k.cac)}${meta >= 50 ? `; ${meta.toFixed(0)}% of the ${Cr(k.totalSpend)} spend is Meta` : ''}.`,
    action: `Cut CAC (now ${fmtUnit(k.cac)}) or lift AOV and repeat before scaling spend further.`,
    impactInr: impact, impactKind: 'atRisk', impactPer: 'month', button: linkButton('Open Ads', { page: 'ads' }),
  })
}

// Overview O2: spend and acquisition both stepped down inside the range. Honours the 14-complete-day guard (silent below it).
function stepDownCard(ctx) {
  const days = completeDays(ctx), w = A.stepWindow
  if (days.length < A.stepMinDays) return null
  const first = days.slice(0, w), last = days.slice(-w)
  const sum = (rows, f) => rows.reduce((s, r) => s + (r[f] || 0), 0) / rows.length
  const s0 = sum(first, 'spend'), s1 = sum(last, 'spend'), n0 = sum(first, 'newC'), n1 = sum(last, 'newC')
  const sc = chg(s1, s0), nc = chg(n1, n0)
  if (sc == null || nc == null || sc > -A.stepPct || nc > -A.stepPct) return null
  // ₹ = first orders lost a month at the new daily rate: (new customers a day before - now) x AOV x 30. Estimate.
  const stepLoss = (n0 - n1) * (ctx.k.aov || 0) * 30
  return mk('overview', 'stepdown', {
    severity: 'warn', owner: 'Marketing',
    problem: `Ad spend fell ${Math.abs(sc).toFixed(0)}% inside the range (${inrShort(s0)} to ${inrShort(s1)} a day from ${dayLabel(last[0].key)}) and new customers fell ${Math.abs(nc).toFixed(0)}% with it (${fmtN(Math.round(n0))} to ${fmtN(Math.round(n1))} a day).`,
    why: `Acquisition followed spend: CAC went ${fmtUnit(s0 / n0)} to ${fmtUnit(s1 / n1)} a customer, so the drop is budget, not efficiency.`,
    action: `Confirm the cut was planned (post-sale); if not, restore the daily budget from ${dayLabel(last[0].key)}.`,
    impactInr: minImpact(stepLoss) && stepLoss > 0 ? stepLoss : null, impactKind: 'loss', impactPer: 'month', button: linkButton('Open Ads', { page: 'ads' }),
  })
}

// Acquisition A1: CAC up while ROAS down (the watchlist rule, as an action).
function cacUpCard(ctx) {
  const { k, p } = ctx
  const cc = chg(k.cac, p.cac), rc = chg(k.roas, p.roas)
  if (cc == null || rc == null || cc < A.cacUpPct || rc >= 0) return null
  const extra = perMonth(ctx, (k.cac - p.cac) * (k.newCustomers || 0))
  if (!minImpact(extra)) return null
  return mk('trends', 'cacup', {
    severity: 'bad', owner: 'Marketing',
    problem: `CAC rose ${cc.toFixed(1)}% to ${fmtUnit(k.cac)} (${fmtUnit(p.cac)} before) while ROAS fell ${Math.abs(rc).toFixed(1)}% to ${k.roas.toFixed(2)}x.`,
    why: `Spend ${chg(k.totalSpend, p.totalSpend) >= 0 ? 'rose' : 'fell'} ${Math.abs(chg(k.totalSpend, p.totalSpend) || 0).toFixed(1)}% and new customers ${chg(k.newCustomers, p.newCustomers) >= 0 ? 'rose' : 'fell'} ${Math.abs(chg(k.newCustomers, p.newCustomers) || 0).toFixed(1)}%.`,
    action: 'Find the campaigns that got costlier on Ads and pause or re-bid the weakest.',
    impactInr: extra, impactKind: 'loss', impactPer: 'month', button: linkButton('Open Ads', { page: 'ads' }),
  })
}

// Acquisition A2: the days the page itself calls "costly" (CAC above average + one standard deviation).
function costlyDaysCard(ctx) {
  const rows = completeDays(ctx).filter(r => r.cac > 0)
  if (rows.length < 5) return null
  const avg = rows.reduce((s, r) => s + r.cac, 0) / rows.length
  const std = Math.sqrt(rows.reduce((s, r) => s + (r.cac - avg) ** 2, 0) / rows.length)
  const costly = rows.filter(r => r.cac > avg + std)
  if (costly.length < A.costlyDays) return null
  const meanCostly = costly.reduce((s, r) => s + r.cac, 0) / costly.length
  if (meanCostly < avg * (1 + A.costlyMinCacUpPct / 100)) return null
  const excess = perMonth(ctx, costly.reduce((s, r) => s + (r.cac - avg) * r.newC, 0))
  if (!minImpact(excess)) return null
  const names = costly.map(r => dayLabel(r.key))
  return mk('trends', 'costly', {
    severity: 'warn', owner: 'Marketing',
    problem: `${costly.length} days cost more than ${fmtUnit(avg + std)} to acquire a customer: ${nameList(names, 4)} (average ${fmtUnit(meanCostly)} against ${fmtUnit(avg)}).`,
    why: `The extra spend on those days is ${inrShort(excess)} a month (range total scaled to 30 days) above the range's average CAC.`,
    action: `Review what changed on ${nameList(names, 3)}: budget moves, a creative swap or a bid change.`,
    impactInr: excess, impactKind: 'loss', impactPer: 'month',
    button: exportButton('Export costly days', costly.map(r => ({ Date: r.key, 'Ad spend': Math.round(r.spend), 'New customers': r.newC, CAC: r.cac, 'Range average CAC': Math.round(avg) })), 'customer_costly_cac_days.csv'),
  })
}

// Retention R1: the latest COMPLETE cohort kept less in month 1 than the cohorts before it. An unfinished cohort never fires.
function m1Card(ctx) {
  const lc = latestCohortM1(ctx.data.cohort, ctx.end, A.m1MinCohort, true)
  if (!lc || lc.avg == null) return null
  const gap = lc.m1 - lc.avg
  if (gap >= -A.m1DropPts) return null
  const lost = lc.size * (-gap) / 100
  const impact = lost * (ctx.k.aov || 0)
  return mk('cohort', 'm1', {
    severity: 'warn', owner: 'Marketing',
    problem: `The ${monthLabel(lc.cohort)} cohort (${fmtN(lc.size)} customers) kept ${lc.m1.toFixed(1)}% in month 1, ${(-gap).toFixed(1)} pts below the ${lc.n}-cohort average of ${lc.avg.toFixed(1)}%.`,
    why: `That is about ${fmtN(Math.round(lost))} customers who would have ordered again at the average rate. Estimate: valued at the period's AOV of ${fmtUnit(ctx.k.aov || 0)}, one order each.`,
    action: `Run a retention push to the ${monthLabel(lc.cohort)} cohort: a second-order reminder in the first 30 days.`,
    impactInr: impact > 0 ? impact : null, impactKind: 'atRisk', impactPer: 'once',
    button: exportButton('Export cohort row', [{ Cohort: lc.cohort, Customers: lc.size, 'M1 %': +lc.m1.toFixed(2), [`Average of ${lc.n} cohorts %`]: +lc.avg.toFixed(2) }], `customer_cohort_${lc.cohort}.csv`),
  })
}

// Purchase behaviour B1: customers due to repurchase, by category. ₹ is an estimate: conversion % x due x AOV.
function dueCard(ctx) {
  const rows = (ctx.data.repurchaseDue || []).filter(r => (r.dueCustomers || 0) >= A.dueMinCustomers).sort((a, b) => b.dueCustomers - a.dueCustomers)
  if (!rows.length) return null
  const top = rows.slice(0, A.dueTopCategories)
  const dueTop = top.reduce((s, r) => s + r.dueCustomers, 0)
  const aov = ctx.k.aov || 0
  const impact = dueTop * (A.dueConversionPct / 100) * aov
  return mk('purchase', 'due', {
    severity: 'warn', owner: 'Marketing',
    problem: `${Lk(dueTop)} customers are due to reorder now in ${top.length} categories: ${top.map(r => `${r.category} (${fmtN(r.dueCustomers)})`).join(', ')}.`,
    why: `Each category is past its median repurchase cycle (${top.map(r => `${r.category} ${r.medianDays} days`).join(', ')}). Estimate: ${A.dueConversionPct}% of them ordering at the period's AOV of ${fmtUnit(aov)}.`,
    action: `Send a reorder reminder to ${nameList(top.map(r => r.category), 4)} customers, timed to each category's cycle.`,
    impactInr: minImpact(impact) && impact > 0 ? impact : null, impactKind: 'atRisk', impactPer: 'once',
    button: exportButton('Export due by category', (ctx.data.repurchaseDue || []).map(r => ({ Category: r.category, 'Median days between orders': r.medianDays, 'Due customers': r.dueCustomers, Customers: r.customers })), 'customer_repurchase_due.csv'),
  })
}

// Segments S1: Cannot lose them. The ₹ is 12-month revenue at risk (what the group is worth), not a recovery forecast.
function cannotLoseCard(ctx) {
  const r = (ctx.data.rfm || []).find(x => x.segment === 'Cannot Lose Them')
  if (!r || !(r.customers >= A.cannotLoseMinCustomers)) return null
  return mk('rfm', 'cannotlose', {
    severity: 'bad', owner: 'Marketing',
    problem: `${fmtN(r.customers)} former best customers have gone quiet: they hold ${Cr(r.totalRevenue || 0)} of 12-month revenue (${fmtUnit(r.avgRevenue || 0)} each, ${r.avgFrequency ?? '-'} orders, last order ${Math.round(r.avgRecency || 0)} days ago on average).`,
    why: `The ₹ shown is ${Math.round(ACTION_RULES.segmentChurnShare * 100)}% of the group's monthly revenue (${Cr(r.totalRevenue || 0)} over 12 months), not a recovery forecast. Counts are customers with an order in the last 12 months.`,
    action: 'Run a personal win-back (call or WhatsApp from the team) for this group before any discount mailer.',
    impactInr: segmentAtRiskMonthly(r.totalRevenue || 0), impactKind: 'value',
    button: exportButton('Export RFM segments', (ctx.data.rfm || []).map(x => ({ Segment: x.segment, Customers: x.customers, Revenue: x.totalRevenue, 'Avg revenue': x.avgRevenue, 'Avg frequency': x.avgFrequency, 'Avg recency (days)': x.avgRecency })), 'customer_rfm_segments.csv'),
  })
}

// Segments S3: customers sliding a step down (Recent Users -> About To Sleep -> Hibernating).
function migrationCard(ctx) {
  const steps = (ctx.data.segMigration || []).filter(r => (r.customers || 0) >= A.migrationMinCustomers).sort((a, b) => b.customers - a.customers).slice(0, 2)
  if (!steps.length) return null
  const recent = (ctx.data.rfm || []).find(x => x.segment === 'Recent Users')
  const slide = steps.find(s => s.from === 'Recent Users') || steps[0]
  // ₹ = revenue at risk: customers that slid x the average 12-month revenue of the segment they left. Not a forecast.
  const fromRfm = (ctx.data.rfm || []).find(x => x.segment === slide.from)
  const moveRev = (slide.customers || 0) * (fromRfm?.avgRevenue || 0)
  return mk('rfm', 'migration', {
    severity: 'warn', owner: 'Marketing',
    problem: `${steps.map(s => `${Lk(s.customers)} customers slid from ${s.from} to ${s.to}`).join(' and ')} between ${dayLabel(prevPeriod(ctx.start, ctx.end).end)} and ${dayLabel(ctx.end)}.`,
    why: recent ? `${Lk(recent.customers)} customers are still Recent Users (${Cr(recent.totalRevenue || 0)} of 12-month revenue): the group that has not yet ordered a second time.` : '',
    action: `Nudge ${slide.from === 'Recent Users' ? 'Recent Users' : slide.from} toward a second order inside 30 days, before they slip to ${slide.to}.`,
    impactInr: moveRev > 0 && minImpact(segmentAtRiskMonthly(moveRev)) ? segmentAtRiskMonthly(moveRev) : null, impactKind: 'value',
    button: exportButton('Export segment moves', (ctx.data.segMigration || []).map(s => ({ From: s.from, To: s.to, Customers: s.customers })), 'customer_segment_migration.csv'),
  })
}

// Segments data check: the undefined 'Others' RFM bucket holds real revenue.
function othersCheck(ctx) {
  const rfm = ctx.data.rfm || []
  const o = rfm.find(r => r.segment === 'Others')
  const tot = rfm.reduce((s, r) => s + (r.totalRevenue || 0), 0)
  if (!o || !(tot > 0) || (o.totalRevenue || 0) / tot * 100 < A.othersMinSharePct) return null
  return dc('rfm', 'others', {
    problem: `${fmtN(o.customers)} customers sit in an undefined RFM bucket ("Others") holding ${Cr(o.totalRevenue || 0)}, ${((o.totalRevenue || 0) / tot * 100).toFixed(1)}% of 12-month revenue.`,
    why: 'Their recency and frequency fall outside the segment rules, so no action above covers them.',
    action: '',
  })
}

// Spend D1: customers whose first order was discounted repeat more often than full-price ones, by more than the bar.
function discountGapCard(ctx) {
  const by = ctx.data.discountRepeatRateByFirst || []
  const d = by.find(r => r.type === 'Discounted'), n = by.find(r => r.type === 'Non-Discounted')
  if (!d || !n) return null
  const gap = Number(d.repeatRate) - Number(n.repeatRate)
  if (!(gap > A.discountGapPts)) return null
  return mk('spend', 'gap', {
    severity: 'warn', owner: 'Marketing',
    problem: `Repeat demand leans on discounts: ${Number(d.repeatRate).toFixed(1)}% of customers whose first order was discounted came back, against ${Number(n.repeatRate).toFixed(1)}% at full price (${gap.toFixed(1)} pts, bar ${A.discountGapPts}).`,
    why: `${fmtN(d.totalCustomers || 0)} customers started on a discount and ${fmtN(n.totalCustomers || 0)} at full price.`,
    action: 'Test a smaller first-order discount, or a full-price first order with a bundle offer, before the second order.',
    impactInr: null, button: null,
  })
}

// Spend D2: categories discounted on most orders at a deep average. ₹ = discount given on those orders (estimate from page fields).
function deepDiscountCard(ctx) {
  const all = (ctx.data.categoryDiscountAnalysis || []).filter(r => (r.totalOrders || 0) >= A.discountMinOrders)
  const deep = all.filter(r => r.discountedOrderPct >= A.discountedOrderPct && r.avgDiscPct >= A.discountAvgDiscPct).sort((a, b) => b.avgDiscPct - a.avgDiscPct)
  if (!deep.length) return null
  const given = r => r.totalOrders * (r.discountedOrderPct / 100) * (r.aov || 0) * (r.avgDiscPct / 100)
  const impact = perMonth(ctx, deep.reduce((s, r) => s + given(r), 0))
  if (!minImpact(impact)) return null
  const rest = all.filter(r => !deep.includes(r))
  const bestRest = [...rest].sort((a, b) => (b.repeatOrderPct || 0) - (a.repeatOrderPct || 0))[0]
  return mk('spend', 'deep', {
    severity: 'warn', owner: 'Category',
    problem: `${nameList(deep.map(r => r.category), 3)} sell on discount: ${deep.map(r => `${r.category} ${r.discountedOrderPct}% of orders at ${r.avgDiscPct}% off`).join(', ')}.`,
    why: `Estimate: about ${inrShort(impact)} a month of discount given on these orders (period total scaled to 30 days) (orders x discounted share x AOV x average discount).${bestRest && bestRest.repeatOrderPct != null ? ` Their repeat order share (${deep.map(r => `${r.repeatOrderPct}%`).join(' / ')}) is not above ${bestRest.category} at ${bestRest.repeatOrderPct}% on ${bestRest.avgDiscPct}% off.` : ''}`,
    action: `Cap the discount depth on ${nameList(deep.map(r => r.category), 3)}, starting with the deepest (${deep[0].category}, ${deep[0].avgDiscPct}% off).`,
    impactInr: impact, impactKind: 'loss', impactPer: 'month',
    button: exportButton('Export category discounts', (ctx.data.categoryDiscountAnalysis || []).map(r => ({ Category: r.category, Orders: r.totalOrders, 'Discounted orders %': r.discountedOrderPct, 'Avg discount %': r.avgDiscPct, AOV: r.aov, 'Repeat order %': r.repeatOrderPct })), 'customer_category_discounts.csv'),
  })
}

// Partial day: the cards above read complete days only; this says so.
function partialCheck(ctx) {
  if (!ctx.partial?.size) return null
  const day = [...ctx.partial].sort().at(-1)
  return dc('overview', 'partial', {
    problem: `${dayLabel(day)} is still loading, so it is left out of the daily rules (costly days, spend step-down).`,
    why: 'Orders are in but ad spend has not landed, or the day is not over yet.', action: '',
  })
}

export function buildCustomerActions(ctx) {
  if (!ctx?.data) return []
  const fns = [ltvCacCard, stepDownCard, cacUpCard, costlyDaysCard, m1Card, dueCard, cannotLoseCard, migrationCard, othersCheck, discountGapCard, deepDiscountCard, partialCheck]
  return rankActions(fns.map(f => { try { return f(ctx) } catch { return null } }).filter(Boolean))
}

export const customerActionsForTab = (list, tab) => (list || []).filter(a => a.id.startsWith(`customer:${tab}:`) || (a.severity === 'data' && a.id.startsWith('customer:overview:partial') && (tab === 'overview' || tab === 'trends')))
export const customerRange = (start, end) => rangeLabel(start, end)
