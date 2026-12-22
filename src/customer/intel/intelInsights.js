// Customer Intelligence "What stands out" lines. Every line is computed from the loaded response by the rules and thresholds in
// ../customerInsightRules.js; a line hides when its data is missing or its base is under INTEL_RULES.minBase. Nothing is hand-written.
import { fmt, fmtN, fmtUnit } from '../../utils.js'
import { INTEL_RULES as R, INTEL_TEXT as T, fill, makeDedupe } from '../customerInsightRules.js'
import { latestCohortM1 } from '../customerRules.js'
import { ltvCacOnMargin, paybackMonthsOf, paybackMargin } from '../customerDerive.js'
import { chg, dayLabel, monthLabel, cohortModel, crossModel, discountModel, rfmModel, buildSeries, rangeLabel } from './intelModel.js'

const B = s => `**${s}**`
const L = v => (v >= 1e5 ? `${(v / 1e5).toFixed(2)} L` : fmtN(Math.round(v)))
const P1 = v => `${Math.abs(v).toFixed(1)}%`
const up = (v, a = 'rose', b = 'fell') => (v >= 0 ? a : b)
const line = (id, tone, text, key) => ({ id, tone, text, key })

// A day that is still loading is named in one line and left out of the maths below.
function partialLine(ctx) {
  if (!ctx.partial?.size) return null
  const day = [...ctx.partial].sort().at(-1)
  const spendRow = (ctx.data.dailySpend || []).find(r => r.date === day)
  const why = spendRow && !(spendRow.totalSpend > 0) ? 'ad spend ₹0 so far' : 'the day is not over yet'
  return line('partial', 'watch', fill(T.incompleteDay, { day: dayLabel(day), why }), 'partial')
}
const completeDaily = ctx => buildSeries(ctx.data, 'daily', ctx.partial).filter(r => !r.partial)

export function overviewInsights(ctx) {
  const { k, p } = ctx
  const out = []
  const O = R.overview
  const days = completeDaily(ctx)
  // 1. sales change + step change inside the range
  const g = p.grossSales > 0 ? chg(k.grossSales, p.grossSales) : null
  if (g != null) {
    let txt = `Gross sales ${up(g, 'rose', 'fell')} ${B(P1(g))} to ${B(fmt(k.grossSales))}.`
    const w = O.stepWindow
    if (days.length >= O.stepMinDays) {
      const first = days.slice(0, w), last = days.slice(-w)
      const a = first.reduce((s, r) => s + r.gross, 0) / w, b = last.reduce((s, r) => s + r.gross, 0) / w
      const step = chg(b, a)
      if (step != null && Math.abs(step) > O.stepPct) txt += ` Daily sales ${up(step, 'rose', 'dropped')} from about ${B(fmt(a))} to ${B(fmt(b))} a day from ${dayLabel(last[0].key)}.`
    }
    out.push(line('sales', g >= 0 ? 'good' : 'bad', txt, 'sales'))
  }
  // 2. spend moved faster than sales
  const sC = p.totalSpend > 0 ? chg(k.totalSpend, p.totalSpend) : null
  if (g != null && sC != null && p.roas > 0 && k.roas > 0) {
    if (sC < 0 && sC < g && k.roas > p.roas) out.push(line('spend', 'good', `Ad spend fell faster than sales (${B('▼' + P1(sC))}), so ROAS rose to ${B(k.roas.toFixed(2) + 'x')} and CAC ${up(k.cac - p.cac, 'rose', 'fell')} to ${B(fmtUnit(k.cac))}.`, 'spend'))
    else if (sC > 0 && sC > g && k.roas < p.roas) out.push(line('spend', 'bad', `Ad spend rose faster than sales (${B('▲' + P1(sC))}), so ROAS fell to ${B(k.roas.toFixed(2) + 'x')} and CAC ${up(k.cac - p.cac, 'rose', 'fell')} to ${B(fmtUnit(k.cac))}.`, 'spend'))
  }
  // 3. channel concentration
  if (k.totalSpend > 0 && k.metaSpend / k.totalSpend * 100 >= O.spendConcentrationPct) {
    const gc = p.googleSpend > 0 ? chg(k.googleSpend, p.googleSpend) : null
    out.push(line('conc', 'watch', `Spend is almost all Meta: ${B((k.metaSpend / k.totalSpend * 100).toFixed(1) + '%')} of ${B(fmt(k.totalSpend))}.${gc != null ? ` Google ${up(gc, 'rose', 'fell')} ${P1(gc)}.` : ''}`, 'conc'))
  }
  // 4. LTV:CAC on revenue vs on margin
  const lm = ltvCacOnMargin(k)
  if (k.ltvCac > 0 && lm != null && lm < O.ltvCacTarget) out.push(line('ltv', 'watch', `LTV:CAC is ${B(k.ltvCac.toFixed(2) + 'x')} on revenue but ${B(lm.toFixed(2) + 'x on a ' + Math.round(paybackMargin().margin * 100) + '% margin')}.`, 'ltv'))
  const pl = partialLine(ctx)
  if (pl) out.push(pl)
  return out
}

export function acquisitionInsights(ctx) {
  const { k, p } = ctx
  const out = []
  const A = R.acquisition
  const days = completeDaily(ctx).filter(r => r.spend > 0 && r.newC > 0)
  const h = Math.floor(days.length / 2)
  if (h >= A.stepMinDaysPerHalf) {
    const cac = rows => rows.reduce((s, r) => s + r.spend, 0) / rows.reduce((s, r) => s + r.newC, 0)
    const c1 = cac(days.slice(0, h)), c2 = cac(days.slice(-h))
    const d = chg(c2, c1)
    if (d != null && Math.abs(d) > A.cacStepPct) out.push(line('cacstep', d > 0 ? 'bad' : 'good', `CAC ${up(d)} ${B(P1(d))} from the first half of the range to the second (${fmtUnit(c1)} → ${B(fmtUnit(c2))}).`, 'cacstep'))
  }
  const pb = paybackMonthsOf(k, paybackMargin().margin)
  if (pb != null && pb > 0) out.push(line('payback', pb > A.paybackWatchMonths ? 'watch' : 'good', `Payback is ${B(pb.toFixed(1) + ' months')} at a ${Math.round(paybackMargin().margin * 100)}% margin${pb > A.paybackWatchMonths ? `, longer than ${A.paybackWatchMonths} months` : ''}.`, 'payback'))
  // best weekday (whole weeks only, as the day-of-week chart)
  const all = completeDaily(ctx)
  const weeks = Math.floor(all.length / 7)
  if (all.length >= A.dowMinDays && weeks >= 2) {
    const use = all.slice(-weeks * 7), sum = Array(7).fill(0), cnt = Array(7).fill(0)
    use.forEach(r => { const d = new Date(r.key).getDay(); sum[d] += r.newC; cnt[d]++ })
    const avg = sum.map((s, i) => (cnt[i] ? s / cnt[i] : 0)), mean = avg.reduce((a, b) => a + b, 0) / 7
    const bi = avg.indexOf(Math.max(...avg))
    const above = mean > 0 ? (avg[bi] / mean - 1) * 100 : 0
    if (above > A.dowAbovePct) out.push(line('dow', 'good', `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][bi]} is the best day to acquire: ${B(fmtN(Math.round(avg[bi])) + ' new customers a day')}, ${B(above.toFixed(0) + '% above')} the weekday average.`, 'dow'))
  }
  if (k.totalCustomers >= R.minBase && p.totalCustomers > 0) {
    const ar = k.newCustomers / k.totalCustomers * 100, pr = p.newCustomers / p.totalCustomers * 100
    if (Math.abs(ar - pr) >= 1) out.push(line('acqrate', ar >= pr ? 'good' : 'watch', `New customers are ${B(ar.toFixed(1) + '%')} of buyers, ${up(ar - pr, 'up', 'down')} ${B(Math.abs(ar - pr).toFixed(1) + ' pts')} on the previous period.`, 'acqrate'))
  }
  const pl = partialLine(ctx)
  if (pl) out.push(pl)
  return out
}

export function retentionInsights(ctx) {
  const { data, end } = ctx
  const out = []
  const Rr = R.retention
  const cm = cohortModel(data.cohort, 'customer', end)
  const below = cm.curve.find(d => d.pct > 0 && d.pct < Rr.belowPct)
  if (below) out.push(line('below2', 'watch', `Retention drops below ${Rr.belowPct}% at ${B(below.m)} (${below.pct.toFixed(1)}%): most customers are gone within ${below.i - 1} months.`, 'below2'))
  const lc = latestCohortM1(data.cohort, end, Rr.m1MinCohort, true)
  if (lc && lc.avg != null) {
    const gap = lc.m1 - lc.avg
    out.push(line('m1', gap < -Rr.m1GapPts ? 'bad' : gap > Rr.m1GapPts ? 'good' : 'watch', `The latest complete cohort, ${B(monthLabel(lc.cohort))} (${fmtN(lc.size)} customers), kept ${B(lc.m1.toFixed(1) + '%')} in month 1, ${gap < -Rr.m1GapPts ? 'below' : gap > Rr.m1GapPts ? 'above' : 'in line with'} the ${lc.n}-cohort average of ${B(lc.avg.toFixed(1) + '%')}.`, 'm1'))
  }
  const q = cm.quality.filter(x => x.complete && x.size >= Rr.m1MinCohort)
  if (q.length >= 3) {
    const f = q[0], l = q.at(-1), lo = Math.min(...q.map(x => x.m1)), hi = Math.max(...q.map(x => x.m1))
    const sc = chg(l.size, f.size)
    if (sc != null) out.push(line('size', 'watch', `Cohorts ${up(sc, 'grew', 'shrank')} ${B(P1(sc))} (${L(f.size)} → ${L(l.size)} customers) while month-1 retention stayed between ${B(lo.toFixed(1) + '%')} and ${B(hi.toFixed(1) + '%')}.`, 'size'))
  }
  const inactTotal = (data.inactivity || []).reduce((s, r) => s + (r.customers || 0), 0)
  const inact = (data.inactivity || []).filter(r => (r.bucket || '').includes('90')).reduce((s, r) => s + (r.customers || 0), 0)
  if (inactTotal >= R.minBase && inact > 0) {
    const sh = inact / inactTotal * 100
    out.push(line('inact', sh >= Rr.inactiveSharePct ? 'bad' : 'watch', `${B(L(inact))} customers have not ordered for 90+ days, ${B(sh.toFixed(0) + '%')} of the base.`, 'inact'))
  }
  const incomplete = cm.quality.filter(x => !x.complete).at(-1)
  if (incomplete && incomplete.size > 0) out.push(line('incomplete', 'watch', fill(T.incompleteCohort, { cohort: monthLabel(incomplete.cohort) }), 'incomplete'))
  return out
}

export function behaviourInsights(ctx) {
  const { data } = ctx
  const out = []
  const Bh = R.behaviour
  const of = (data.orderFreqDist || [])
  const tot = of.reduce((s, r) => s + (r.customers || 0), 0)
  const one = of.find(r => r.orderCount === '1')?.customers || 0
  const d2 = data.daysToSecondPurchase || []
  const dTot = d2.reduce((s, r) => s + (r.customers || 0), 0)
  const w30 = d2.filter(r => ['0-7d', '8-30d'].includes(r.bucket)).reduce((s, r) => s + (r.customers || 0), 0)
  if (tot >= R.minBase && one > 0) {
    const sh = one / tot * 100
    out.push(line('onetime', sh >= Bh.oneTimeWatchPct ? 'bad' : 'watch', `${B(sh.toFixed(1) + '%')} of customers have ordered only once${dTot >= R.minBase ? `; ${B((w30 / dTot * 100).toFixed(0) + '%')} of repeaters come back within 30 days` : ''}.`, 'onetime'))
  }
  const cm = crossModel(data, false)
  const best = cm.pairs.filter(x => x.count >= Bh.liftMinCustomers).slice(0, Bh.topPairs)
  if (best.length) out.push(line('bundle', 'good', `Best bundle pairs: ${B(`${best[0].f} → ${best[0].s} ${best[0].lift}x`)}, ${best.slice(1).map(x => `${x.f} → ${x.s} ${x.lift}x (${fmtN(x.count)} customers)`).join(', ')}${best.length > 1 ? '.' : ` (${fmtN(best[0].count)} customers).`}`, 'bundle'))
  const due = (data.repurchaseDue || [])
  const dueTot = due.reduce((s, r) => s + (r.dueCustomers || 0), 0)
  if (dueTot >= R.minBase) {
    const top = [...due].sort((a, b) => b.dueCustomers - a.dueCustomers).slice(0, Bh.topDue)
    out.push(line('due', 'watch', `${B(L(dueTot))} customers are due to repurchase now; ${top.map(r => `${B(r.category)} (${fmtN(r.dueCustomers)})`).join(' and ')} lead.`, 'due'))
  }
  const aov = data.aovByOrderNumber || []
  const f1 = aov.find(r => r.orderLabel === '1st'), last = aov.at(-1)
  if (f1 && last && f1.aov > 0 && last !== f1) {
    const gr = chg(last.aov, f1.aov)
    if (Math.abs(gr) >= Bh.aovGrowthMinPct) out.push(line('aov', gr >= 0 ? 'good' : 'watch', `AOV ${up(gr, 'grows', 'drops')} ${B(P1(gr))} from the 1st to the ${last.orderLabel} order.`, 'aov'))
  }
  return out
}

export function segmentInsights(ctx) {
  const { data } = ctx
  const out = []
  const S = R.segments
  const m = rfmModel(data.rfm, data.inactivity)
  if (m.totalCust >= R.minBase) {
    const sh = m.atRiskCust / m.totalCust * 100
    out.push(line('winback', sh >= S.winBackWatchPct ? 'bad' : 'watch', `${B(L(m.atRiskCust))} customers (${B(sh.toFixed(1) + '%')}) are in win-back segments, holding ${B(fmt(m.atRiskRev))} of 12-month revenue.`, 'winback'))
    const cl = data.rfm.find(r => r.segment === 'Cannot Lose Them')
    if (cl && cl.customers >= S.cannotLoseMinCustomers) out.push(line('cannot', 'bad', `${B(fmtN(cl.customers))} customers in Cannot lose them hold ${B(fmt(cl.totalRevenue || 0))}: they used to be your best buyers.`, 'cannot'))
    const ch = data.rfm.filter(r => ['Champions', 'Loyal Customers'].includes(r.segment))
    const cc = ch.reduce((s, r) => s + (r.customers || 0), 0), cr = ch.reduce((s, r) => s + (r.totalRevenue || 0), 0)
    if (cc > 0 && m.totalRev > 0) out.push(line('healthy', 'good', `Champions and Loyal are ${B((cc / m.totalCust * 100).toFixed(1) + '%')} of customers but ${B((cr / m.totalRev * 100).toFixed(1) + '%')} of revenue.`, 'healthy'))
    const ru = data.rfm.find(r => r.segment === 'Recent Users')
    if (ru && ru.customers / m.totalCust * 100 >= S.recentMinPct) out.push(line('recent', 'good', `${B(L(ru.customers))} Recent users (${B((ru.customers / m.totalCust * 100).toFixed(1) + '%')}) are the group to nudge toward a second order.`, 'recent'))
  }
  return out
}

export function spendInsights(ctx) {
  const { data } = ctx
  const out = []
  const S = R.spend
  const dm = discountModel(data.discountDist, data.discountRepeatRateByFirst)
  if (dm.all >= R.minBase) {
    const sh = dm.dOrders / dm.all * 100
    out.push(line('share', sh >= S.discountedShareWatchPct ? 'watch' : 'good', `${B(sh.toFixed(1) + '%')} of orders used a discount${dm.avgDiscPct != null ? `, averaging ${B(dm.avgDiscPct.toFixed(1) + '% off')}${dm.discValuePerOrder != null ? ` (${fmt(dm.discValuePerOrder)} an order)` : ''}` : ''}.`, 'share'))
    if (dm.dOrders >= R.minBase && dm.nOrders >= R.minBase) {
      const rd = dm.repD?.repeatRate, rn = dm.repN?.repeatRate
      const repText = rd != null && rn != null ? `; ${up(rd - rn, 'repeat rate is higher', 'repeat rate is lower')} for discounted first orders (${B(rd + '%')} vs ${B(rn + '%')})` : ''
      out.push(line('gap', rd != null && rn != null && rn - rd > S.repeatGapPts ? 'bad' : 'watch', `Discounted orders average ${B(fmtUnit(dm.dAov))} against ${B(fmtUnit(dm.nAov))} at full price${repText}.`, 'gap'))
    }
  }
  const cats = (data.categoryDiscountAnalysis || []).filter(r => (r.totalOrders || 0) >= R.minBase).sort((a, b) => b.discountedOrderPct - a.discountedOrderPct).slice(0, S.topCategories)
  if (cats.length) out.push(line('cats', 'watch', `Most discounted: ${cats.map(r => `${B(r.category)} (${r.discountedOrderPct}% of orders)`).join(', ')}.`, 'cats'))
  const bands = dm.rows.filter(r => (r.totalOrders || 0) >= R.minBase && (r.aovExc || 0) > 0)
  if (bands.length > 1) {
    const top = [...bands].sort((a, b) => b.aovExc - a.aovExc)[0]
    const full = dm.rows.find(r => r.bucket === '0%')
    if (full && top.bucket !== '0%' && (top.aovExc / full.aovExc - 1) * 100 > S.bandAovMinGapPct) out.push(line('band', 'good', `AOV is highest in the ${B(top.bucket)} discount band (${B(fmtUnit(top.aovExc))}).`, 'band'))
  }
  const pl = partialLine(ctx)
  if (pl) out.push(pl)
  return out
}

// One-line note above each Overview ledger (same facts as the old italic lines, now rule-driven).
export function ledgerNotes(ctx) {
  const { k, p } = ctx
  const out = { spend: null, revenue: null }
  const mc = chg(k.metaSpend, p.metaSpend), gc = chg(k.googleSpend, p.googleSpend)
  if (p.metaSpend > 0 && p.googleSpend > 0 && mc != null && gc != null && Math.abs(mc - gc) >= 2) {
    const lead = mc > gc ? 'Meta' : 'Google'
    out.spend = { tone: 'watch', text: `Meta spend ${up(mc, 'grew', 'fell')} ${P1(mc)} while Google ${up(gc, 'grew', 'fell')} ${P1(gc)}: the mix moved further to ${lead}.` }
  }
  const rr = chg(k.repeatRevenue, p.repeatRevenue), rp = (k.repeatRevenueRate || 0) * 100 - (p.repeatRevenueRate || 0) * 100
  const hasRepeat = p.repeatRevenue > 0 && p.repeatRevenueRate
  if (hasRepeat && rr >= 0 && rp < 0) out.revenue = { tone: 'watch', text: `Repeat revenue grew ${P1(rr)} but its share fell ${Math.abs(rp).toFixed(1)} pts: new-customer growth is outpacing repeat.` }
  else if (hasRepeat && rr < 0 && rp >= 0) out.revenue = { tone: 'watch', text: `Repeat share improved ${rp.toFixed(1)} pts even though repeat revenue fell ${P1(rr)}: the base got smaller.` }
  else {
    const nc = chg(k.netRevenue, p.netRevenue)
    if (nc != null) out.revenue = { tone: nc >= 0 ? 'good' : 'bad', text: `Net revenue ${up(nc, 'grew', 'fell')} ${P1(nc)} this period.` }
  }
  return out
}

// Next-best points per tab, strongest first, used only to make the "What stands out" count even (two columns). Every one comes from
// numbers the tab already shows; the same dedupe and base rules apply (a point never repeats a line already shown).
export function overviewExtras(ctx) {
  const { k, p } = ctx
  const out = []
  if (k.totalCustomers >= R.minBase && p.newCustomers > 0) {
    const c = chg(k.newCustomers, p.newCustomers)
    if (c != null) out.push(line('newcust', 'watch', `New customers ${up(c)} ${B(P1(c))} to ${B(fmtN(k.newCustomers))}, ${B(fmtN(k.returningCustomers || 0))} returning.`, 'newcust'))
  }
  if (k.repeatRate > 0 && p.repeatRate > 0) {
    const d = (k.repeatRate - p.repeatRate) * 100
    out.push(line('repeat', d >= 0 ? 'good' : 'watch', `Repeat rate is ${B((k.repeatRate * 100).toFixed(1) + '%')}, ${Math.abs(d) < 0.05 ? 'unchanged' : `${up(d, 'up', 'down')} ${B(Math.abs(d).toFixed(1) + ' pts')}`} on the previous period.`, 'repeat'))
  }
  if (k.roas > 0 && p.roas > 0) {
    const c = chg(k.roas, p.roas)
    out.push(line('roas', c >= 0 ? 'good' : 'watch', `ROAS is ${B(k.roas.toFixed(2) + 'x')}, ${up(c, 'up', 'down')} ${P1(c)} on the previous period.`, 'roas'))
  }
  return out
}

export function acquisitionExtras(ctx) {
  const { k, p } = ctx
  const out = []
  if (k.cac > 0 && p.cac > 0) {
    const c = chg(k.cac, p.cac)
    out.push(line('cac', c <= 0 ? 'good' : 'watch', `CAC is ${B(fmtUnit(k.cac))}, ${up(c, 'up', 'down')} ${B(P1(c))} on the previous period (${fmtUnit(p.cac)}).`, 'cac'))
  }
  if (k.totalCustomers >= R.minBase && p.newCustomers > 0) {
    const c = chg(k.newCustomers, p.newCustomers)
    if (c != null) out.push(line('newvol', c >= 0 ? 'good' : 'watch', `New customers ${up(c)} ${B(P1(c))} to ${B(fmtN(k.newCustomers))} on the previous period.`, 'newvol'))
  }
  const all = completeDaily({ ...ctx })
  const weeks = Math.floor(all.length / 7)
  if (weeks >= 1) {
    const use = all.slice(-weeks * 7), sum = Array(7).fill(0), cnt = Array(7).fill(0)
    use.forEach(r => { const d = new Date(r.key).getDay(); sum[d] += r.newC; cnt[d]++ })
    const avg = sum.map((s, i) => (cnt[i] ? s / cnt[i] : 0)), bi = avg.indexOf(Math.max(...avg))
    if (avg[bi] > 0) out.push(line('dowany', 'watch', `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][bi]} brings the most new customers: ${B(fmtN(Math.round(avg[bi])) + ' a day')} on average.`, 'dow'))
  }
  return out
}

export function retentionExtras(ctx) {
  const cm = cohortModel(ctx.data.cohort, 'customer', ctx.end)
  const out = []
  if (cm.avgM1 != null && cm.avgM6 != null && cm.avgM1 > 0) out.push(line('avgcurve', 'watch', `Average retention is ${B(cm.avgM1.toFixed(1) + '%')} after month 1 and ${B(cm.avgM6.toFixed(1) + '%')} after month 6.`, 'avgcurve'))
  return out
}

export function behaviourExtras(ctx) {
  const { data } = ctx
  const out = []
  const of = data.orderFreqDist || []
  const tot = of.reduce((s, r) => s + (r.customers || 0), 0)
  const two = of.find(r => r.orderCount === '2')?.customers || 0
  if (tot >= R.minBase && two > 0) out.push(line('twoorders', 'watch', `${B((two / tot * 100).toFixed(1) + '%')} of customers have ordered exactly twice (${fmtN(two)}).`, 'twoorders'))
  return out
}

export function segmentExtras(ctx) {
  const m = rfmModel(ctx.data.rfm, ctx.data.inactivity)
  const out = []
  if (m.totalCust >= R.minBase && m.totalRev > 0) {
    const top = [...ctx.data.rfm].sort((a, b) => (b.totalRevenue || 0) - (a.totalRevenue || 0))[0]
    if (top && top.totalRevenue > 0) out.push(line('toprev', 'watch', `${B(top.segment)} holds the most revenue: ${B(fmt(top.totalRevenue))}, ${B((top.totalRevenue / m.totalRev * 100).toFixed(1) + '%')} of the 12-month total.`, 'toprev'))
  }
  return out
}

export function spendExtras(ctx) {
  const { data } = ctx
  const dm = discountModel(data.discountDist, data.discountRepeatRateByFirst)
  const out = []
  if (dm.all >= R.minBase && dm.nOrders >= R.minBase) out.push(line('fullprice', 'watch', `${B((dm.nOrders / dm.all * 100).toFixed(1) + '%')} of orders were at full price (${fmtN(dm.nOrders)}), averaging ${B(fmtUnit(dm.nAov))}.`, 'fullprice'))
  return out
}

const EXTRAS = { overview: overviewExtras, trends: acquisitionExtras, cohort: retentionExtras, purchase: behaviourExtras, rfm: segmentExtras, spend: spendExtras }

export function insightsFor(tab, ctx) {
  const fn = { overview: overviewInsights, trends: acquisitionInsights, cohort: retentionInsights, purchase: behaviourInsights, rfm: segmentInsights, spend: spendInsights }[tab]
  if (!fn || !ctx?.data) return []
  const dedupe = makeDedupe()
  const lines = dedupe(fn(ctx)).slice(0, R.maxLines)
  // Even count (A7): never drop a point; if odd, add the next-best one that is not already shown (same dedupe).
  if (lines.length % 2 === 1 && EXTRAS[tab]) {
    const next = dedupe(EXTRAS[tab](ctx))[0]
    if (next) lines.push(next)
  }
  return lines
}

export const subLabel = (start, end, p) => `${rangeLabel(start, end)} vs ${rangeLabel(p.start, p.end)}`
