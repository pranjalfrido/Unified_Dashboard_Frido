// Everything the Target plan page shows, built from payloads the app already loads (month to date, last month, last 90 days, stock snapshot). Pure.
import { dailyRows } from '../overview/desktop/salesTrendData.js'
import { channelReturnPcts } from '../overview/desktop/overviewDesktopData.js'
import { returnPctByChannel, isNonPushable } from '../config/metricTargets.js'
import { monthProjection, sumRows, targetFor, groupDaily, groupShares, channelPlan, biggestGap, bridge, splitLevers, monthBounds, prevYm, nextYm, MONTH_NAMES } from './targetModel.js'
import { buildLevers, skuNet } from './leverModel.js'
import { TARGET_GROUPS } from './targetAccess.js'

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)

// Verdict tag: Ahead / On track / Behind target (pct of target).
export const statusOf = pct => (pct == null ? null : pct >= 100 ? 'ahead' : pct >= 97 ? 'ontrack' : 'behind')

// Products pulling us down: daily units now vs last month's daily rate, ₹ = units lost per day × net per unit × 30. ONE row per product
// (sub-category within its category): a product sold in several colours / sizes is a single row with its SKUs under it (`skus`, for the drill-down).
// Reason chips come from what the data shows (stock, return rate). Spare covers / raw materials are left out.
export function productsDown({ monthRows, lastRows, daysDone, lastDim, invSkus, limit = 8 }) {
  const cur = skuNet(monthRows), prev = skuNet(lastRows), inv = Object.fromEntries((invSkus || []).map(s => [s.sku, s]))
  const bySku = {}
  for (const r of monthRows || []) { const e = bySku[r.sku] || (bySku[r.sku] = { g: 0, ret: 0 }); e.g += num(r.rev); e.ret += num(r.return_rev) + num(r.rto_rev) + num(r.cir_rev) }
  const skus = []
  for (const [sku, p] of Object.entries(prev)) {
    const c = cur[sku] || { units: 0, net: 0, netPerUnit: p.netPerUnit }
    if (isNonPushable({ category: p.category, subCategory: p.subCategory }) || p.units <= 0) continue
    const rateNow = daysDone > 0 ? c.units / daysDone : 0, rateThen = p.units / lastDim
    const dropPerDay = rateThen - rateNow
    if (dropPerDay <= 0) continue
    const npu = p.netPerUnit > 0 ? p.netPerUnit : c.netPerUnit
    const s = inv[sku], chips = [], g = bySku[sku]
    if (s) {
      const rtd = num(s.rtdInvt), avg = num(s.avgSale)
      if (rtd <= 0) chips.push({ id: 'oos', text: 'Out of stock', tone: 'bad' })
      else if (avg > 0 && rtd / avg <= 3) chips.push({ id: 'low', text: `${Math.max(1, Math.round(rtd / avg))} day${Math.round(rtd / avg) === 1 ? '' : 's'} of stock`, tone: 'bad' })
    }
    if (g && g.g > 0 && g.ret / g.g * 100 >= 15) chips.push({ id: 'ret', text: `Returns ${Math.round(g.ret / g.g * 100)}%`, tone: 'warn' })
    skus.push({ sku, subCategory: p.subCategory, category: p.category, rateNow, rateThen, value: dropPerDay * npu * 30, chips })
  }
  const prods = new Map()
  for (const k of skus) {
    const key = `${k.category || ''}::${k.subCategory || k.sku}`, e = prods.get(key) || { sku: k.sku, subCategory: k.subCategory, category: k.category, rateNow: 0, rateThen: 0, value: 0, chips: [], skus: [] }
    e.rateNow += k.rateNow; e.rateThen += k.rateThen; e.value += k.value; e.skus.push(k)
    for (const c of k.chips) if (!e.chips.some(x => x.id === c.id)) e.chips.push(c)
    prods.set(key, e)
  }
  for (const e of prods.values()) { e.skus.sort((a, b) => b.value - a.value); e.sku = e.skus[0].sku }
  return [...prods.values()].sort((a, b) => b.value - a.value).slice(0, limit)
}

// How much faster than today the plan needs us to sell over the next `days`: plan net per day (each day at its own month's target ÷ days in that month,
// a missing month = the last known one) ÷ today's net run-rate. 1 = same as today. Never below 1 for the stock need (we do not plan stock for a slowdown).
export function planScale({ targets, today, runRate, days = 60 }) {
  if (!(runRate > 0)) return 1
  let tot = 0, last = null, n = 0
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10), ym = d.slice(0, 7), t = targetFor(targets, ym) ?? last
    if (t == null) continue
    last = t; n++; tot += t / monthBounds(ym).dim
  }
  return tot > 0 ? Math.max(1, tot / n / runRate) : 1
}

// Stock to hit the next 60 days, per category, worked SKU by SKU so a surplus of one product never hides a shortage of another:
//   need(sku) = avgSale/day × scale × days          (sellable products only; spare covers / spare parts are counted apart)
//   have(sku) = ready-to-dispatch + raw stock that is not blocked (raw stock is finished in time; the snapshot has no purchase-order inbound)
//   short  = Σ max(0, need − have)   excess = Σ max(0, have − need)   over the category's SKUs that sell (avgSale > 0)
// `cover` = category have ÷ need (the bar); a category is "Short" when its SKUs fall short, with its excess elsewhere shown beside it.
export function stockToPlan({ invSkus, scale = 1, days = 60 }) {
  const cats = {}; let notForSale = 0
  for (const s of invSkus || []) {
    if (isNonPushable(s)) { notForSale += num(s.totalInvt); continue }
    const avg = num(s.avgSale); if (!(avg > 0)) continue
    const have = num(s.rtdInvt) + Math.max(0, num(s.rawInvt) - num(s.rawBlockedInvt)), need = avg * scale * days
    const c = cats[s.category || 'Others'] || (cats[s.category || 'Others'] = { category: s.category || 'Others', need: 0, have: 0, short: 0, excess: 0 })
    c.need += need; c.have += have; c.short += Math.max(0, need - have); c.excess += Math.max(0, have - need)
  }
  const rows = Object.values(cats).filter(c => c.need > 0).map(c => ({ ...c, net: c.have - c.need, cover: c.have / c.need }))
  return { rows: rows.sort((a, b) => b.short - a.short), notForSaleUnits: notForSale, days, scale }
}

// The 2027 plan bars: each month's target (admin / Targets only: the page itself needs the key).
const planBar = ([ym, v]) => ({ ym, value: v, label: MONTH_NAMES[Number(ym.slice(5)) - 1].slice(0, 3) })
// The bars: the calendar year of the selected month. A year with only one or two target months (Dec 2026) shows the next 12 months from it instead.
export function yearPlan(targets, ym) {
  const all = Object.entries(targets?.months || {}).sort()
  const same = ym ? all.filter(([k]) => k.slice(0, 4) === ym.slice(0, 4)) : all
  if (!ym || same.length >= 3) return same.map(planBar)
  return all.filter(([k]) => k >= ym).slice(0, 12).map(planBar)
}
export const yearTitles = (year, ym) => (year.length && year[0].ym.slice(0, 4) === ym.slice(0, 4) && year[year.length - 1].ym.slice(0, 4) === ym.slice(0, 4)
  ? { title: `The ${ym.slice(0, 4)} plan`, total: 'Full year' } : { title: 'The next 12 months', total: 'Next 12 months' })

// payloads: { month, last, d90 } = /api/bq payloads for the month (1st → yesterday, or the whole closed month), the month before it, and the 90 days before today.
export function buildPlan({ ym, today, targets, access, month, last, d90, invSkus, retLimits = returnPctByChannel }) {
  const target = targetFor(targets, ym)
  if (target == null || !month) return null
  const mb = monthBounds(ym)
  const rows = dailyRows(month.dailyArr, month.chMap, month.netRevenueCalc, month.totalRev)
  const proj = monthProjection({ ym, rows, today, target, netTotal: month.netRevenueCalc, grossTotal: month.totalRev, rangeEnd: month.mtdEnd || null })
  const shares = groupShares(d90?.chMap || month.chMap)
  const groupRows = groupDaily(month.dailyArr, month.chMap)
  const fullPlan = channelPlan({ ym, today, groupRows, targets, shares, visible: null })
  const channels = channelPlan({ ym, today, groupRows, targets, shares, visible: access.groupSet })
  // Someone who holds only some channels sees SKUs, products and lever items of those channels only; the rest of a lever's value joins "Other teams' levers".
  const restricted = TARGET_GROUPS.some(g => !access.groupSet.has(g.id))
  const members = new Set(TARGET_GROUPS.filter(g => access.groupSet.has(g.id)).flatMap(g => g.members))
  const mine = rows_ => (restricted ? (rows_ || []).filter(r => members.has(r.channel)) : rows_)
  const mySku = mine(month.skuRows), myLast = mine(last?.skuRows)
  const ctx = { invSkus, daysLeft: proj.daysLeft, chMap: month.chMap, retPct: channelReturnPcts(month), limits: retLimits, dim: mb.dim, plan: fullPlan }
  const levers = proj.closed ? [] : buildLevers({ ...ctx, skuRows: mySku })
  const split = splitLevers(levers, access)
  const visible = split.visible, hiddenCount = split.hiddenCount
  let otherValue = split.otherValue
  if (restricted && !proj.closed) { const full = buildLevers({ ...ctx, skuRows: month.skuRows }); otherValue += full.reduce((s, l, i) => s + Math.max(0, l.value - (levers[i]?.value || 0)), 0) }
  const br = proj.closed ? null : bridge({ projected: proj.projected, target, levers: visible, otherValue })
  const daysDone = proj.closed ? mb.dim : proj.k
  const down = productsDown({ monthRows: mySku, lastRows: myLast, daysDone, lastDim: monthBounds(prevYm(ym)).dim, invSkus: access.inventory ? invSkus : null })
  // The stock base (avgSale) is the last 7 days, so the plan is scaled against the net/day of the same 7 complete days (falls back to the month's run-rate when the rows do not cover them).
  const from7 = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10), w7 = sumRows(rows, from7, today, today)
  const rate7 = w7.k >= 7 ? w7.sum / w7.k : proj.runRate
  // Per month of the plan: its target, and what the month did (selected month: actual if over, else projected; the month before: its actual; others: not loaded).
  const lastNet = num(last?.netRevenueCalc)
  const yearBars = yearPlan(targets, ym).map(m => {
    if (m.ym === ym) return { ...m, result: proj.closed ? proj.sofar : proj.projected, kind: proj.closed ? 'actual' : 'projected' }
    if (m.ym === prevYm(ym) && lastNet > 0) return { ...m, result: lastNet, kind: 'actual' }
    return m
  })
  const scale = planScale({ targets, today, runRate: rate7 })
  const stock = access.inventory ? stockToPlan({ invSkus, scale }) : null
  const myBiggest = biggestGap(channels)
  return {
    ym, ...mb, closed: proj.closed, daily: rows.filter(r => r.date >= mb.start && r.date <= mb.end && r.date < today).map(r => ({ date: r.date, net: r.netRevenue })),
     status: statusOf(proj.pct), proj, channels, biggestGap: myBiggest,
    levers: visible, otherValue, hiddenCount, bridge: br, covered: br ? br.covered : 0, open: br ? br.open : 0,
    products: down, stock, year: yearBars, yearLabels: yearTitles(yearPlan(targets, ym), ym), prev: prevYm(ym), next: nextYm(ym),
    nextTarget: targetFor(targets, nextYm(ym)), shares, // shares: how the channel targets were split ("split by 90-day share")
    heldBack: proj.closed ? { channels: channels.filter(c => c.gap > 0), products: down } : null,
    groupLabels: Object.fromEntries(TARGET_GROUPS.map(g => [g.id, g.label])),
  }
}
