// Logistics › Cost analytics: action cards, built from the aggregates the Cost page already loads (no AWB rows, no new query).
// Pure functions, no React. Thresholds: ACTION_LOGISTICS_COST (src/config/metricTargets.js) and COST_RULES (costInsightRules.js).
// Part-invoiced months (costPartial.js) are never used for a trend, and when EVERY month in view is part-invoiced the business cards are held back.
import { ACTION_LOGISTICS_COST as A, ACTION_RULES } from '../../config/metricTargets.js'
import { COST_RULES as R } from './costInsightRules.js'
import { driftOf } from './costInsights.js'
import { isPartialMonth } from './costPartial.js'
import { makeAction, dataCheck, rankActions, exportButton, allocButton, nameList, inrShort } from '../../actions/actionModel.js'

const f1 = v => (v == null || !Number.isFinite(v) ? '-' : (+v).toFixed(1))
const nIN = v => Math.round(v || 0).toLocaleString('en-IN')
const rs = (v, d = 0) => '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
const num = v => Number(v) || 0
const perm = scope => `logistics:cost:${scope}`
const nav = { page: 'logistics-cost' }
const mk = (scope, o) => makeAction({ page: 'logistics-cost', owner: 'Logistics', perm: perm(scope), nav, ...o })
const perMonth = (v, months) => v / Math.max(1, months || 1)
const material = v => v != null && v >= ACTION_RULES.minImpactInr

// B2C. Same zone, slab and leg, a cheaper courier exists: ₹ = (dearest - cheapest) x the dearest courier's parcels, per month in view.
export function sameLaneAction(lfl, months) {
  const cells = new Map()
  for (const r of lfl || []) {
    if (r.leg !== 'Forward' || num(r.n) < A.lfl.minN || !(num(r.avg_cost) > 0)) continue
    const key = `${r.zone}|${r.slab}`
    if (!cells.has(key)) cells.set(key, { zone: r.zone, slab: r.slab, band: r.band, rows: [] })
    cells.get(key).rows.push(r)
  }
  const hits = []
  for (const c of cells.values()) {
    if (c.rows.length < 2) continue
    const sorted = [...c.rows].sort((a, b) => a.avg_cost - b.avg_cost), lo = sorted[0], hi = sorted[sorted.length - 1]
    const gap = ((hi.avg_cost - lo.avg_cost) / lo.avg_cost) * 100
    if (gap >= A.lfl.gapPct) hits.push({ zone: c.zone, slab: c.slab, dear: hi.courier_name, cheap: lo.courier_name, dearAvg: hi.avg_cost, cheapAvg: lo.avg_cost, n: num(hi.n), save: (hi.avg_cost - lo.avg_cost) * num(hi.n) })
  }
  if (!hits.length) return null
  hits.sort((a, b) => b.save - a.save)
  const total = hits.reduce((t, h) => t + h.save, 0), impact = perMonth(total, months)
  if (!material(impact)) return null
  const top = hits.slice(0, A.lfl.maxNames), lead = top[0]
  const byDear = {}
  hits.forEach(h => { byDear[h.dear] = (byDear[h.dear] || 0) + h.save })
  const dearest = Object.entries(byDear).sort((a, b) => b[1] - a[1])[0]
  return mk('b2c', {
    id: 'cost-same-lane', severity: 'warn',
    problem: `${lead.dear}: ${inrShort(impact)} a month above the cheaper courier. On the same zone and weight slab a cheaper courier exists: ${top.map(h => `${h.dear} ${rs(h.dearAvg, 1)} vs ${h.cheap} ${rs(h.cheapAvg, 1)} per parcel (zone ${h.zone}, ${h.slab} kg slab, ${nIN(h.n)} parcels)`).join('; ')}.`,
    why: `${dearest[0]} accounts for ${f1((dearest[1] / total) * 100)}% of the gap across ${hits.length} lane${hits.length === 1 ? '' : 's'}. Cost only: check delivery speed and RTO before moving.`,
    action: `Move ${lead.dear}'s ${lead.zone} zone ${lead.slab} kg volume towards ${nameList([...new Set(top.map(h => h.cheap))])} where its EDD miss and RTO allow (Courier allocation).`,
    impactInr: impact, impactKind: 'loss', impactPer: 'month', button: allocButton('Open Courier allocation'),
  })
}

// B2C. Parcels billed in a heavier slab than declared.
export function overWeightAction(couriers, months) {
  const rows = (couriers || []).filter(c => num(c.n) > 0)
  const tot = rows.reduce((t, c) => t + num(c.n), 0)
  if (!tot) return null
  const overAll = (rows.reduce((t, c) => t + num(c.overN), 0) / tot) * 100
  const hits = rows.map(c => ({ ...c, pct: (num(c.overN) / num(c.n)) * 100, cpk: num(c.wt) > 0 ? num(c.cost) / num(c.wt) : 0, extra: num(c.overKg) * (num(c.wt) > 0 ? num(c.cost) / num(c.wt) : 0) }))
    .filter(c => c.n / tot >= R.minShare && (c.pct > A.overWeight.watchPct || c.pct - overAll >= A.overWeight.gapPts)).sort((a, b) => b.extra - a.extra)
  if (!hits.length) return null
  const impact = perMonth(hits.reduce((t, c) => t + c.extra, 0), months)
  if (impact < A.overWeight.minImpactInr) return null
  const top = hits.slice(0, 2), wt = rows.reduce((t, c) => t + num(c.wt), 0), dw = rows.reduce((t, c) => t + num(c.declWt), 0)
  const worst = top.some(c => c.pct > A.overWeight.watchPct)
  return mk('b2c', {
    id: 'cost-over-weight', severity: worst ? 'bad' : 'warn',
    problem: `${top[0].courier}: ${inrShort(top[0].extra / Math.max(1, months || 1))} a month billed over declared weight. ${top.map(c => `${c.courier} bills ${f1(c.pct)}% of parcels in a heavier slab than declared (${nIN(c.overKg)} kg over)`).join('; ')}; blended is ${f1(overAll)}%.`,
    why: dw > 0 ? `Billed weight is ${nIN(wt)} kg against ${nIN(dw)} kg declared (${wt >= dw ? '+' : ''}${f1(((wt - dw) / dw) * 100)}%).` : '',
    action: `Check ${nameList(top.map(c => c.courier))}'s billed weight on a sample of parcels (Export raw invoice rows) and fix the master weight of the SKUs that are packed heavier than declared.`,
    impactInr: impact, impactKind: 'loss', impactPer: 'month',
    button: exportButton('Export courier table', () => rows.map(c => ({ courier: c.courier, parcels: c.n, cost_inr: Math.round(num(c.cost)), billed_kg: Math.round(num(c.wt)), declared_kg: Math.round(num(c.declWt)), parcels_billed_heavier: c.overN, kg_over: Math.round(num(c.overKg)), over_pct: c.n ? +((num(c.overN) / num(c.n)) * 100).toFixed(1) : '' })), 'cost_over_weight_by_courier.csv'),
  })
}

// B2C. Cost per kg up since the courier's first month with enough parcels (part-invoiced months and months after the selected one are left out).
export function costPerKgDriftActions(trendAll, selMonth, today) {
  const by = {}
  for (const r of trendAll || []) {
    const courier = r.courier_name, m = r.month_year
    if (!courier || !m || (selMonth && m > selMonth) || isPartialMonth(m, today)) continue
    ;(by[courier] ??= []).push({ m, n: num(r.n), cost: num(r.cost), wt: num(r.wt), cpk: num(r.wt) ? num(r.cost) / num(r.wt) : 0 })
  }
  const out = [], checks = []
  for (const [courier, pts] of Object.entries(by)) {
    const d = driftOf(courier, pts)
    if (!d) continue
    pts.sort((a, b) => a.m.localeCompare(b.m))
    const last = pts[pts.length - 1], first = pts.find(p => p.n >= R.data.minFirstShipments && p.cpk > 0)
    if (Math.abs(d.drift) > R.data.maxPct) { checks.push({ courier, drift: d.drift }); continue }
    if (d.drift < A.drift.minPct || d.months < A.drift.minMonths || last.wt < A.drift.minKgBase) continue
    const cps0 = first.n ? first.cost / first.n : 0, cps1 = last.n ? last.cost / last.n : 0, cpsDrift = cps0 ? ((cps1 - cps0) / cps0) * 100 : 0
    if (cpsDrift < A.drift.minCpsPct) continue   // cost per kg up but cost per parcel not: lighter parcels in the mix, not a cost problem
    out.push({ courier, drift: d.drift, first: d.first, last: d.last, monthsN: d.months, extra: (cps1 - cps0) * last.n, cpsDrift, lastN: last.n, firstM: first.m, lastM: last.m })
  }
  return { hits: out.sort((a, b) => b.extra - a.extra), checks }
}
export function costPerKgAction(trendAll, selMonth, today) {
  const { hits, checks } = costPerKgDriftActions(trendAll, selMonth, today)
  const list = []
  const top = hits.filter(h => material(h.extra)).slice(0, 2)
  if (top.length) {
    const lead = top[0]
    list.push(mk('b2c', {
      id: 'cost-per-kg-drift', severity: 'warn',
      problem: `${lead.courier}: ${inrShort(lead.extra)} a month more than at its ${lead.firstM} cost per parcel. ${top.map(h => `${h.courier} cost per kg is up ${f1(h.drift)}% (${rs(h.first, 1)} to ${rs(h.last, 1)}) and cost per parcel ${f1(h.cpsDrift)}% since ${h.firstM}`).join('; ')}.`,
      why: `${lead.courier}'s cost per parcel also rose ${f1(lead.cpsDrift)}% since ${lead.firstM}, so it is a rate or zone-mix change, not just lighter parcels.`,
      action: `Compare ${nameList(top.map(h => h.courier))}'s rate card against the latest invoices and check the weight-slab and zone mix behind the rise before the next review.`,
      impactInr: top.reduce((t, h) => t + h.extra, 0), impactKind: 'loss', impactPer: 'month',
      button: exportButton('Export cost per kg by month', () => (trendAll || []).filter(r => r.courier_name && r.month_year).map(r => ({ courier: r.courier_name, month: r.month_year, parcels: num(r.n), cost_inr: Math.round(num(r.cost)), billed_kg: Math.round(num(r.wt)), cost_per_kg: num(r.wt) ? +(num(r.cost) / num(r.wt)).toFixed(2) : '' })), 'cost_per_kg_by_courier_month.csv'),
    }))
  }
  if (checks.length) list.push(dataCheck({ id: 'cost-drift-check', page: 'logistics-cost', perm: perm('b2c'), nav, problem: `${nameList(checks.map(c => c.courier))} cost per kg moved by more than ${R.data.maxPct}% between months; confirm the source figures before reading it as a trend.` }))
  return list
}

// FTL/PTL. A lane billed above its rate card on priced trips.
export function laneAboveCardAction(laneVeh, months) {
  const by = new Map()
  for (const r of laneVeh || []) {
    if (r.variance == null) continue
    const e = by.get(r.lane) || { lane: r.lane, trips: 0, cost: 0, card: 0, variance: 0 }
    e.trips += num(r.trips); e.cost += num(r.cost); e.card += num(r.card); e.variance += num(r.variance)
    by.set(r.lane, e)
  }
  const hits = [...by.values()].filter(l => l.trips >= A.lane.minTrips && l.variance >= A.lane.minVarianceInr).sort((a, b) => b.variance - a.variance)
  if (!hits.length) return null
  const top = hits.slice(0, 3), total = hits.reduce((t, l) => t + l.variance, 0), impact = perMonth(total, months)
  if (!material(impact)) return null
  return mk('b2b', {
    id: 'cost-lane-above-card', severity: 'warn', owner: 'Finance',
    problem: `${top[0].lane}: ${inrShort(top[0].variance)} over card. ${top.map(l => `${l.lane} is ${inrShort(l.variance)} above the rate card on ${nIN(l.trips)} trips`).join('; ')}.`,
    why: `${hits.length} lane${hits.length === 1 ? '' : 's'} are above card for ${inrShort(total)} in total on priced trips.`,
    action: `Check the ${nameList(top.map(l => l.lane))} bills against the rate card before payment and ask the transporter to explain or credit the excess.`,
    impactInr: impact, impactKind: 'loss', impactPer: 'month',
    button: exportButton('Export lane table', () => hits.map(l => ({ lane: l.lane, trips: l.trips, billed_inr: Math.round(l.cost), rate_card_inr: Math.round(l.card), above_card_inr: Math.round(l.variance) })), 'ftl_lanes_above_rate_card.csv'),
  })
}

// FTL/PTL. One transporter above 60% of the spend; same-vehicle rate gap is a benchmark, not a switch.
export function vendorConcentrationAction(transRows, vehCarrier, months) {
  const rows = (transRows || []).filter(r => num(r.cost) > 0)
  const total = rows.reduce((t, r) => t + num(r.cost), 0)
  if (!total || rows.length < 2) return null
  const top = [...rows].sort((a, b) => b.cost - a.cost)[0], share = top.cost / total
  if (share < A.vendor.shareWatch) return null
  let best = null
  const byVeh = new Map()
  for (const r of vehCarrier || []) {
    if (!r.vehicle || /^(—|-|not specified)$/i.test(r.vehicle) || r.trips < A.vendor.minTrips || !(r.cost > 0)) continue
    if (!byVeh.has(r.vehicle)) byVeh.set(r.vehicle, [])
    byVeh.get(r.vehicle).push({ ...r, avg: r.cost / r.trips })
  }
  for (const [vehicle, list] of byVeh) {
    const t = list.find(x => x.transporter === top.key)
    if (!t) continue
    const alt = list.filter(x => x.transporter !== top.key).sort((a, b) => a.avg - b.avg)[0]
    if (!alt || alt.avg >= t.avg) continue
    const save = (t.avg - alt.avg) * t.trips
    if (!best || save > best.save) best = { vehicle, t, alt, save }
  }
  const impact = best ? perMonth(best.save, months) : null
  if (impact != null && !material(impact)) return null
  return mk('b2b', {
    id: 'cost-vendor-concentration', severity: 'warn',
    problem: `${top.key}: ${f1(share * 100)}% of FTL/PTL spend${impact != null ? `, ${inrShort(impact)} a month above ${best.alt.transporter}'s rate` : ''}. ${top.key} carries ${f1(share * 100)}% of FTL/PTL spend (${inrShort(top.cost)} on ${nIN(top.trips)} trips); the watch line is ${Math.round(A.vendor.shareWatch * 100)}%.`,
    why: best ? `On ${best.vehicle} trips ${top.key} averages ${rs(best.t.avg)} against ${rs(best.alt.avg)} for ${best.alt.transporter}. Lanes differ, so treat it as a benchmark, not a like-for-like switch.` : 'No second transporter has enough trips on the same vehicle type to benchmark the rate.',
    action: best ? `Ask ${best.alt.transporter} for a quote on ${top.key}'s busiest ${best.vehicle} lanes as a benchmark before the next rate review.` : `Add a second transporter on ${top.key}'s busiest lanes so there is a fallback and a price reference.`,
    impactInr: impact, impactKind: 'loss', impactPer: 'month',
    button: exportButton('Export transporter table', () => rows.map(r => ({ transporter: r.key, trips: r.trips, cost_inr: Math.round(r.cost), share_pct: +((r.cost / total) * 100).toFixed(1), avg_cost_per_trip: Math.round(r.cost / Math.max(1, r.trips)) })), 'ftl_cost_by_transporter.csv'),
  })
}

// 3PL. A partner far above the blended cost per unit.
export function tplPartnerAction(partners, months) {
  const p = (partners || []).filter(x => num(x.shipments) >= A.tpl.minUnits && num(x.cost) > 0)
  if (p.length < 2) return null
  const tc = p.reduce((t, x) => t + x.cost, 0), tn = p.reduce((t, x) => t + x.shipments, 0), blend = tc / tn
  const rate = p.map(x => ({ ...x, u: x.cost / x.shipments })).sort((a, b) => b.u - a.u)
  const hi = rate[0], lo = rate[rate.length - 1]
  if (hi.u < blend * A.tpl.gapMult) return null
  const impact = perMonth((hi.u - blend) * hi.shipments, months)
  if (impact < A.tpl.minImpactInr) return null
  const opShare = num(hi.operation_fee) && hi.cost ? (hi.operation_fee / hi.cost) * 100 : null
  return mk('tpl', {
    id: 'cost-tpl-dear-partner', severity: 'warn', owner: 'Ops',
    problem: `${hi.key}: ${inrShort(impact)} a month above the blended rate. ${hi.key} costs ${rs(hi.u, 1)} per unit against ${rs(blend, 1)} blended (${(hi.u / blend).toFixed(1)}x) on ${nIN(hi.shipments)} units.`,
    why: opShare != null ? `Operation fee is ${f1(opShare)}% of ${hi.key}'s bill${num(hi.rental_fee) ? ` and rental ${f1((hi.rental_fee / hi.cost) * 100)}%` : ''}; ${lo.key} is the cheapest at ${rs(lo.u, 1)}.` : `${lo.key} is the cheapest at ${rs(lo.u, 1)}.`,
    action: `Ask ${hi.key} to justify the per-unit rate (compare pack sizes first) or move its volume to ${lo.key}; the ₹ is what the units would cost at the blended rate.`,
    impactInr: impact, impactKind: 'loss', impactPer: 'month',
    button: exportButton('Export 3PL partners', () => rate.map(x => ({ partner: x.key, units: x.shipments, cost_inr: Math.round(x.cost), operation_fee_inr: Math.round(num(x.operation_fee)), rental_fee_inr: Math.round(num(x.rental_fee)), cost_per_unit: +x.u.toFixed(2) })), 'tpl_cost_per_unit_by_partner.csv'),
  })
}

// Data checks (grey cards): invoice lines not priced yet, rows with an unknown zone.
export function costDataChecks({ health, b2bTotals, spend }) {
  const out = []
  const unN = num(health?.unpriced_rows), unC = num(health?.unpriced_cost), base = num(spend?.b2c) + unC
  if (unN > 0 && base > 0 && (unC / base) * 100 >= A.data.unpricedPct) out.push(dataCheck({ id: 'cost-unpriced-b2c', page: 'logistics-cost', perm: perm('b2c'), nav, problem: `${nIN(unN)} courier invoice lines (${inrShort(unC)}) are uploaded but not priced yet, ${f1((unC / base) * 100)}% of the B2C spend, so cost per parcel and cost per kg are understated.` }))
  if (num(health?.bad_zone) >= A.data.badZoneN) out.push(dataCheck({ id: 'cost-bad-zone', page: 'logistics-cost', perm: perm('b2c'), nav, problem: `${nIN(health.bad_zone)} invoice rows have a zone that does not match the pincode, so the zone split is approximate.` }))
  const bN = num(b2bTotals?.unpriced_rows), bC = num(b2bTotals?.unpriced_cost), bBase = num(spend?.b2b) + bC
  if (bN > 0 && bBase > 0 && (bC / bBase) * 100 >= A.data.unpricedPct) out.push(dataCheck({ id: 'cost-unpriced-b2b', page: 'logistics-cost', perm: perm('b2b'), nav, problem: `${nIN(bN)} FTL/PTL invoice lines (${inrShort(bC)}) are uploaded but not priced yet, so lane variance against the rate card is incomplete.` }))
  return out
}

// All the Cost cards, by tab. input: { couriers, lfl, trendAll, laneVeh, transRows, vehCarrier, tplPartners, health, b2bTotals, spend, monthsInView, tplMonths, selMonth, today }
// monthsInView = 'YYYY-MM' list (the months on screen); lflMonths = months behind the like-for-like rows; tplMonths = months of 3PL data in view. Returns { all, b2c, b2b, tpl }.
export function buildCostActions(input = {}) {
  const inView = input.monthsInView || []
  const n = Math.max(1, inView.length || 1)
  const partialAll = inView.length > 0 && inView.every(m => isPartialMonth(m, input.today))
  const empty = { all: [], b2c: [], b2b: [], tpl: [] }
  if (partialAll) {
    const hold = dataCheck({ id: 'cost-partial-months', page: 'logistics-cost', perm: 'logistics:cost', nav, problem: `${inView.join(', ')} ${inView.length === 1 ? 'is' : 'are'} still being invoiced, so cost actions are held back until the invoices are in.` })
    return { all: [hold], b2c: [hold], b2b: [hold], tpl: [hold] }
  }
  // like-for-like rows are not narrowed to the selected months (like the trend and the rate grid): their ₹ is spread over the months the ledger holds
  const b2c = [sameLaneAction(input.lfl, Math.max(1, input.lflMonths || n)), overWeightAction(input.couriers, n), ...costPerKgAction(input.trendAll, input.selMonth, input.today)].filter(Boolean)
  const b2b = [laneAboveCardAction(input.laneVeh, n), vendorConcentrationAction(input.transRows, input.vehCarrier, n)].filter(Boolean)
  const tpl = [tplPartnerAction(input.tplPartners, Math.max(1, input.tplMonths || n))].filter(Boolean)
  const checks = costDataChecks(input)
  const pick = (list, ...ids) => [...list, ...checks.filter(c => ids.some(i => c.id.includes(i)))]
  const out = { ...empty, b2c: rankActions(pick(b2c, 'b2c', 'bad-zone', 'drift')), b2b: rankActions(pick(b2b, 'b2b')), tpl: rankActions(tpl) }
  out.all = rankActions([...b2c, ...b2b, ...tpl, ...checks])
  return out
}
