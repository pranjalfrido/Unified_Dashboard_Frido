// Everything the Target plan page shows, built from payloads the app already loads (month to date, last month, last 90 days, stock snapshot). Pure.
import { dailyRows } from '../overview/desktop/salesTrendData.js'
import { channelReturnPcts } from '../overview/desktop/overviewDesktopData.js'
import { returnPctByChannel, isNonPushable } from '../config/metricTargets.js'
import { monthProjection, targetFor, groupDaily, groupShares, channelPlan, biggestGap, bridge, splitLevers, monthBounds, prevYm, nextYm, MONTH_NAMES } from './targetModel.js'
import { buildLevers, skuNet } from './leverModel.js'
import { TARGET_GROUPS } from './targetAccess.js'

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)

// Verdict tag: Ahead / On track / Behind target (pct of target).
export const statusOf = pct => (pct == null ? null : pct >= 100 ? 'ahead' : pct >= 97 ? 'ontrack' : 'behind')

// Products pulling us down: SKUs whose daily units fell most vs last month's daily rate, ₹ = units lost per day × net per unit × days in month.
// Reason chips come from what the data shows (stock, return rate). Spare covers / raw materials are left out.
export function productsDown({ monthRows, lastRows, daysDone, lastDim, invSkus, limit = 8 }) {
  const cur = skuNet(monthRows), prev = skuNet(lastRows), inv = Object.fromEntries((invSkus || []).map(s => [s.sku, s]))
  const out = []
  for (const [sku, p] of Object.entries(prev)) {
    const c = cur[sku] || { units: 0, net: 0, netPerUnit: p.netPerUnit }
    const rowOf = { category: p.category, subCategory: p.subCategory }
    if (isNonPushable(rowOf) || p.units <= 0) continue
    const rateNow = daysDone > 0 ? c.units / daysDone : 0, rateThen = p.units / lastDim
    const dropPerDay = rateThen - rateNow
    if (dropPerDay <= 0) continue
    const npu = p.netPerUnit > 0 ? p.netPerUnit : c.netPerUnit
    const value = dropPerDay * npu * 30
    const s = inv[sku], chips = []
    if (s) {
      const rtd = num(s.rtdInvt), avg = num(s.avgSale)
      if (rtd <= 0) chips.push({ id: 'oos', text: 'Out of stock', tone: 'bad' })
      else if (avg > 0 && rtd / avg <= 3) chips.push({ id: 'low', text: `${Math.max(1, Math.round(rtd / avg))} day${Math.round(rtd / avg) === 1 ? '' : 's'} of stock`, tone: 'bad' })
    }
    const rows = (monthRows || []).filter(r => r.sku === sku), g = rows.reduce((a, r) => a + num(r.rev), 0), ret = rows.reduce((a, r) => a + num(r.return_rev) + num(r.rto_rev) + num(r.cir_rev), 0)
    if (g > 0 && ret / g * 100 >= 15) chips.push({ id: 'ret', text: `Returns ${Math.round(ret / g * 100)}%`, tone: 'warn' })
    out.push({ sku, subCategory: p.subCategory, category: p.category, rateNow, rateThen, value, chips })
  }
  return out.sort((a, b) => b.value - a.value).slice(0, limit)
}

// Stock to hit the next 60 days: units the plan needs (today's daily sales scaled to the target pace) vs ready stock, per category.
export function stockToPlan({ invSkus, scale = 1, days = 60 }) {
  const cats = {}; let notForSale = 0
  for (const s of invSkus || []) {
    const have = num(s.rtdInvt) + Math.max(0, num(s.rawInvt) - num(s.rawBlockedInvt))
    if (isNonPushable(s)) { notForSale += num(s.totalInvt); continue }
    const c = cats[s.category || 'Others'] || (cats[s.category || 'Others'] = { category: s.category || 'Others', need: 0, have: 0 })
    c.need += num(s.avgSale) * scale * days; c.have += have
  }
  const rows = Object.values(cats).filter(c => c.need > 0).map(c => ({ ...c, short: Math.max(0, c.need - c.have), excess: Math.max(0, c.have - c.need), cover: c.need > 0 ? c.have / c.need : null }))
  return { rows: rows.sort((a, b) => b.short - a.short), notForSaleUnits: notForSale, days }
}

// The 2027 plan bars: each month's target (admin / Targets only: the page itself needs the key).
export const yearPlan = targets => Object.entries(targets?.months || {}).sort().map(([ym, v]) => ({ ym, value: v, label: MONTH_NAMES[Number(ym.slice(5)) - 1].slice(0, 3) }))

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
  const scale = proj.projected > 0 ? Math.max(1, target / proj.projected) : 1
  const stock = access.inventory ? stockToPlan({ invSkus, scale }) : null
  const myBiggest = biggestGap(channels)
  return {
    ym, ...mb, closed: proj.closed, daily: rows.filter(r => r.date >= mb.start && r.date <= mb.end && r.date < today).map(r => ({ date: r.date, net: r.netRevenue })),
     status: statusOf(proj.pct), proj, channels, biggestGap: myBiggest,
    levers: visible, otherValue, hiddenCount, bridge: br, covered: br ? br.covered : 0, open: br ? br.open : 0,
    products: down, stock, year: yearPlan(targets), prev: prevYm(ym), next: nextYm(ym),
    nextTarget: targetFor(targets, nextYm(ym)), shares, // shares: how the channel targets were split ("split by 90-day share")
    heldBack: proj.closed ? { channels: channels.filter(c => c.gap > 0), products: down } : null,
    groupLabels: Object.fromEntries(TARGET_GROUPS.map(g => [g.id, g.label])),
  }
}
