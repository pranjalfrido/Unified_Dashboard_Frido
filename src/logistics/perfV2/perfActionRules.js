// Logistics › Performance: action cards (what to do), built from the data the page already loads (the same `data` object the page renders).
// Pure functions, no React. Thresholds: ACTION_LOGISTICS (src/config/metricTargets.js) and PERF_RULES (perfInsightRules.js).
// A rule fires only when its trigger is met on the loaded rows; each action names the couriers / zones it found.
import { ACTION_LOGISTICS as A, ACTION_RULES } from '../../config/metricTargets.js'
import { PERF_RULES as R } from './perfInsightRules.js'
import { makeAction, dataCheck, rankActions, exportButton, allocButton, nameList, inrShort } from '../../actions/actionModel.js'

const pc = (a, b) => (b ? (a / b) * 100 : null)
const f1 = v => (v == null || !Number.isFinite(v) ? '-' : (+v).toFixed(1))
const nIN = v => Math.round(v || 0).toLocaleString('en-IN')
const eddMiss = r => pc(r.sla_breach, (r.on_time || 0) + (r.sla_breach || 0))
const NAV = { page: 'logistics' }
const PERM = 'logistics'
const base = o => ({ page: 'logistics', owner: 'Logistics', perm: PERM, nav: NAV, ...o })

// Average order value from the headline GMV / shipments (kpis.total_value); null when not loaded.
const aovOf = k => (k.total_value > 0 && k.total_shipments > 0 ? k.total_value / k.total_shipments : null)

// RTO rate (0-1) of a courier from the loaded scorecard (byCourier.rto / total); falls back to the page's overall RTO %.
const rtoRate = (k, rows, courier) => {
  const r = (rows || []).find(x => x.courier_group === courier)
  if (r && r.total > 0 && r.rto != null) return r.rto / r.total
  return k.total_shipments > 0 ? (k.rto || 0) / k.total_shipments : 0
}

// Range total -> a month (days in the shown range; ACTION_RULES.daysPerMonth). Without a range the figure stays a snapshot ('once').
export const rangeDays = r => (r?.start && r?.end ? Math.max(1, Math.round((Date.parse(`${r.end}T00:00:00Z`) - Date.parse(`${r.start}T00:00:00Z`)) / 86400000) + 1) : 0)
const monthly = (v, days) => (days > 0 ? { impactInr: v / days * ACTION_RULES.daysPerMonth, impactPer: 'month' } : { impactInr: v, impactPer: 'once' })

// Reverse tab: same test the page headline uses.
export const isReverseData = k => !!k && (k.rvp_created || 0) > 0 && !(k.fwd_orders_delivered_total > 0) && (k.rto || 0) === 0

// 1. A courier's RTO above what its zone mix expects (RTO% of the zone x the courier's parcels in that zone).
export function rtoAboveMixAction(data, range) {
  const k = data.kpis || {}, rows = data.byCourierZone || []
  if (isReverseData(k) || !rows.length || !k.total_shipments) return null
  const zone = {}, by = {}
  rows.forEach(r => {
    const z = (zone[r.zone_group] ??= { t: 0, r: 0 }); z.t += r.total || 0; z.r += r.rto || 0
    const c = (by[r.courier_group] ??= { courier: r.courier_group, total: 0, rto: 0, parts: [] })
    c.total += r.total || 0; c.rto += r.rto || 0; c.parts.push(r)
  })
  const list = Object.values(by).filter(c => c.total / k.total_shipments >= A.rtoMix.minShare).map(c => {
    const exp = c.parts.reduce((t, r) => t + (r.total || 0) * (zone[r.zone_group].t ? zone[r.zone_group].r / zone[r.zone_group].t : 0), 0)
    const worst = c.parts.map(r => ({ z: r.zone_group, ex: (r.rto || 0) - (r.total || 0) * (zone[r.zone_group].t ? zone[r.zone_group].r / zone[r.zone_group].t : 0), t: r.total || 0, rto: r.rto || 0 })).sort((a, b) => b.ex - a.ex)[0]
    return { ...c, expected: exp, excess: c.rto - exp, gap: pc(c.rto - exp, c.total), worst }
  }).filter(c => c.gap >= R.rtoGapPts && c.excess >= A.rtoMix.minExcess).sort((a, b) => b.excess - a.excess).slice(0, R.maxNames)
  if (!list.length) return null
  const excess = list.reduce((t, c) => t + c.excess, 0), impact = excess * A.roundTripInr
  if (impact < ACTION_RULES.minImpactInr) return null
  const top = list[0]
  return makeAction(base({
    id: 'logi-rto-mix', severity: 'warn',
    problem: `${list.map(c => `${c.courier}: ${nIN(c.excess)} extra RTOs. RTO is ${f1(pc(c.rto, c.total))}% against ${f1(pc(c.expected, c.total))}% expected for its zone mix`).join('; ')}.`,
    why: `The gap is largest in zone ${top.worst.z}: ${nIN(top.worst.rto)} RTOs on ${nIN(top.worst.t)} parcels.`,
    action: `Move ${top.courier}'s zone ${top.worst.z} lanes${list.length > 1 ? ` (and ${nameList(list.slice(1).map(c => c.courier))}'s)` : ''} to a courier with lower RTO there (Courier allocation rules).`,
    ...monthly(impact, rangeDays(range)), impactKind: 'loss',   // excess RTOs in the range x ₹180, converted to a month (money already lost)
    button: allocButton('Open Courier allocation'),
  }))
}

// 2. Shipments stuck in transit more than 5 days past EDD (kpis / byCourier.critical_stuck): escalate to the couriers holding them.
export function stuckAction(data) {
  const k = data.kpis || {}, rows = (data.byCourier || []).filter(r => (r.critical_stuck || 0) > 0)
  const tot = rows.reduce((t, r) => t + (r.critical_stuck || 0), 0)
  if (tot < A.stuck.minCount) return null
  const named = rows.filter(r => r.critical_stuck >= A.stuck.minCount || r.critical_stuck / tot >= A.stuck.minShare).sort((a, b) => b.critical_stuck - a.critical_stuck).slice(0, A.stuck.maxNames)
  if (!named.length) return null
  const rev = isReverseData(k), noun = rev ? 'return shipments' : 'shipments'
  const lead = named[0], aov = rev ? null : aovOf(k)
  const heldRows = named.map(r => ({ r, rate: rtoRate(k, data.byCourier, r.courier_group) }))
  const held = aov ? heldRows.reduce((t, x) => t + x.r.critical_stuck * aov * x.rate, 0) : null
  return makeAction(base({
    id: 'logi-stuck', severity: 'bad',
    problem: `${lead.courier_group}: ${nIN(lead.critical_stuck)} stuck. Escalate. ${nIN(tot)} ${noun} in all are in transit more than 5 days past their EDD${k.in_transit ? ` (${f1(pc(tot, k.in_transit))}% of those in transit)` : ''}${named.length > 1 ? `: ${named.map(r => `${r.courier_group} ${nIN(r.critical_stuck)}`).join(', ')}` : ''}.`,
    why: `${lead.courier_group} holds ${f1(pc(lead.critical_stuck, tot))}% of them.${aov ? ` ₹ = ${nIN(lead.critical_stuck)} parcels x AOV ₹${nIN(aov)} x RTO ${f1(heldRows[0].rate * 100)}%${named.length > 1 ? ', summed over the couriers named' : ''}.` : ''}`,
    action: `Escalate to ${nameList(named.map(r => `${r.courier_group} (${nIN(r.critical_stuck)})`))} for status on the ${noun} past EDD; the courier table below has the counts to quote.`,
    impactInr: held, impactKind: 'held', impactPer: 'once',   // order value likely to come back: sum over the named couriers of stuck parcels x AOV x that courier's RTO %
    button: exportButton('Export by courier', () => rows.sort((a, b) => b.critical_stuck - a.critical_stuck).map(r => ({ courier: r.courier_group, stuck_past_edd_5d: r.critical_stuck, in_transit: r.in_transit, pickup_pending: r.pickup_pending, rto_10plus_days: r.rto_10plus || 0, total: r.total })), 'logistics_stuck_by_courier.csv'),
  }))
}

// 3. EDD miss by courier x zone above the blended miss.
export function eddZoneAction(data) {
  const k = data.kpis || {}, rows = data.byCourierZone || []
  if (isReverseData(k) || !rows.length) return null
  const blended = eddMiss(k)
  if (blended == null) return null
  const hits = rows.map(r => ({ ...r, vol: (r.on_time || 0) + (r.sla_breach || 0), miss: eddMiss(r) }))
    .filter(r => r.vol >= A.edd.minVolume && r.miss != null && r.miss - blended >= R.eddGapPts)
  if (!hits.length) return null
  const by = {}
  hits.forEach(r => { (by[r.courier_group] ??= { courier: r.courier_group, late: 0, zones: [] }); by[r.courier_group].late += r.sla_breach || 0; by[r.courier_group].zones.push(r) })
  const list = Object.values(by).sort((a, b) => b.late - a.late).slice(0, A.edd.maxNames)
  const part = c => c.zones.map(z => `zone ${z.zone_group} ${f1(z.miss)}% (${nIN(z.sla_breach)} late of ${nIN(z.vol)})`).join(', ')
  list.forEach(c => { c.zones = c.zones.sort((a, b) => b.sla_breach - a.sla_breach).slice(0, 2) })
  const lead = list[0], aov = aovOf(k)
  const rate = z => (z.total > 0 ? (z.rto || 0) / z.total : 0)
  const held = aov ? Object.values(by).reduce((t, c) => t + c.zones.reduce((u, z) => u + (z.sla_breach || 0) * aov * rate(z), 0), 0) : null
  return makeAction(base({
    id: 'logi-edd-zone', severity: 'bad',
    problem: `${lead.courier}: ${nIN(lead.late)} late parcels. ${list.map(c => `${c.courier} ${part(c)}`).join('; ')} against ${f1(blended)}% blended EDD miss.`,
    why: `${lead.courier} alone has ${nIN(lead.late)} late parcels in these lanes.${aov ? ` ₹ = late parcels x AOV ₹${nIN(aov)} x each lane's own RTO %.` : ''}`,
    action: `Raise the late lanes with ${nameList(list.map(c => c.courier))} (${list.map(c => `${c.courier}: zone ${c.zones.map(z => z.zone_group).join(' and ')}`).join('; ')}) and ask for a recovery plan before the next allocation review.`,
    impactInr: held, impactKind: 'held', impactPer: 'once',   // late parcels x AOV x the lane's RTO %
    button: exportButton('Export courier x zone', () => rows.map(r => ({ courier: r.courier_group, zone: r.zone_group, shipments: r.total, on_time: r.on_time, late: r.sla_breach, edd_miss_pct: eddMiss(r) == null ? '' : +eddMiss(r).toFixed(1), rto: r.rto })), 'logistics_courier_zone_edd.csv'),
  }))
}

// 4. COD RTO far above prepaid, and COD is most of all RTOs.
export function codRtoAction(data, range) {
  const k = data.kpis || {}, rows = data.byPaymentDetail || []
  if (isReverseData(k) || !rows.length) return null
  const cod = rows.filter(r => /^cod$/i.test(r.payment_mode)).reduce((a, r) => ({ total: a.total + (r.total || 0), rto: a.rto + (r.rto || 0) }), { total: 0, rto: 0 })
  const pre = rows.filter(r => !/^cod$/i.test(r.payment_mode)).reduce((a, r) => ({ total: a.total + (r.total || 0), rto: a.rto + (r.rto || 0) }), { total: 0, rto: 0 })
  if (!cod.total || !pre.total || !pre.rto) return null
  const cp = pc(cod.rto, cod.total), pp = pc(pre.rto, pre.total), share = pc(cod.rto, cod.rto + pre.rto)
  if (cp < pp * A.cod.rtoMult || share < A.cod.minCodShareOfRto) return null
  const excess = Math.max(0, cod.total * (cp - A.cod.targetRtoPct) / 100), impact = excess * A.roundTripInr
  if (impact < ACTION_RULES.minImpactInr) return null
  return makeAction(base({
    id: 'logi-cod-rto', severity: 'bad', owner: 'Ops',
    problem: `COD RTO is ${f1(cp)}% (${nIN(cod.rto)} of ${nIN(cod.total)}) against ${f1(pp)}% on prepaid.`,
    why: `COD is ${f1(share)}% of all RTOs on ${f1(pc(cod.total, cod.total + pre.total))}% of the parcels.`,
    action: `Tighten COD: confirm COD orders by OTP or call before dispatch and offer a prepaid discount; bringing COD RTO down to ${A.cod.targetRtoPct}% avoids about ${nIN(excess)} RTOs.`,
    ...monthly(impact, rangeDays(range)), impactKind: 'loss',   // avoidable COD RTOs in the range x ₹180, converted to a month
    button: exportButton('Export payment split', () => rows.map(r => ({ payment_mode: r.payment_mode, shipments: r.total, delivered: r.delivered, rto: r.rto, rto_pct: r.total ? +((r.rto / r.total) * 100).toFixed(1) : '' })), 'logistics_cod_vs_prepaid.csv'),
  }))
}

// 5. Reverse: pickups cancelled before pickup.
export function reverseCancelledAction(data) {
  const k = data.kpis || {}
  if (!isReverseData(k) || !k.total_shipments) return null
  const rows = (data.byCourier || []).filter(r => r.total / k.total_shipments >= A.reverse.minShare).map(r => ({ ...r, c: pc(r.cancelled, r.total) })).filter(r => r.c >= A.reverse.cancelledPct).sort((a, b) => b.cancelled - a.cancelled).slice(0, R.maxNames)
  const all = pc(k.cancelled, k.total_shipments)
  if (!rows.length || all == null || all < A.reverse.cancelledPct) return null
  const lead = rows[0]
  return makeAction(base({
    id: 'logi-reverse-cancelled', severity: 'bad',
    problem: `${lead.courier_group}: ${nIN(lead.cancelled)} pickups cancelled. ${f1(all)}% of return pickups (${nIN(k.cancelled)}) were cancelled before pickup: ${rows.map(r => `${r.courier_group} ${f1(r.c)}% (${nIN(r.cancelled)})`).join(', ')}.`,
    why: `${lead.courier_group} has ${f1(pc(lead.cancelled, k.cancelled))}% of the cancelled pickups.`,
    action: `Ask ${lead.courier_group}${rows.length > 1 ? ` and ${nameList(rows.slice(1).map(r => r.courier_group))}` : ''} why return pickups are cancelled, and review the reverse rules in Courier allocation.`,
    impactInr: null, button: allocButton('Open Courier allocation'),
  }))
}

// 6. Reverse: couriers whose return parcels sit 5+ days in transit.
export function reverseSlowAction(data) {
  const k = data.kpis || {}
  if (!isReverseData(k) || !k.total_shipments) return null
  const tat = data.tatByCourier || [], vol = {}
  ;(data.byCourier || []).forEach(r => { vol[r.courier_group] = r.total || 0 })
  const rows = tat.map(r => ({ courier: r.courier_group, share: pc(r.bucket_5plus, r.delivered), n: r.bucket_5plus || 0, delivered: r.delivered || 0 }))
    .filter(r => r.share != null && r.share >= A.reverse.slowShare5d && (vol[r.courier] || 0) / k.total_shipments >= A.reverse.minShare).sort((a, b) => b.n - a.n).slice(0, R.maxNames)
  if (!rows.length) return null
  return makeAction(base({
    id: 'logi-reverse-slow', severity: 'warn',
    problem: `${rows[0].courier}: ${nIN(rows[0].n)} slow returns. ${rows.map(r => `${r.courier} ${f1(r.share)}% of return parcels take 5+ days in transit (${nIN(r.n)} of ${nIN(r.delivered)})`).join('; ')}.`,
    why: `A return that sits in transit delays the refund and the restock.`,
    action: `Move return volume from ${nameList(rows.map(r => r.courier))} to a faster courier where its lanes allow (Courier allocation, reverse rules).`,
    impactInr: null, button: allocButton('Open Courier allocation'),
  }))
}

// 7. NDRs still open on a courier x payment pair with an NDR rate above the blended one.
export function ndrOpenAction(data) {
  const k = data.kpis || {}, rows = data.ndrByCourier || []
  if (isReverseData(k) || !rows.length) return null
  const by = {}, tot = rows.reduce((t, r) => t + (r.total_shipments || 0), 0), ndrAll = rows.reduce((t, r) => t + (r.ndr_count || 0), 0)
  rows.forEach(r => { const key = `${r.courier}|${r.payment_mode}`; const e = (by[key] ??= { courier: r.courier, pay: r.payment_mode, total: 0, ndr: 0, del: 0, rto: 0 }); e.total += r.total_shipments || 0; e.ndr += r.ndr_count || 0; e.del += r.ndr_del || 0; e.rto += r.ndr_rto || 0 })
  const blended = pc(ndrAll, tot)
  const list = Object.values(by).map(e => ({ ...e, open: Math.max(0, e.ndr - e.del - e.rto), p: pc(e.ndr, e.total) }))
    .filter(e => e.open >= A.ndr.minOpen && e.total / (tot || 1) >= A.ndr.minShare && blended != null && e.p > blended).sort((a, b) => b.open - a.open).slice(0, R.maxNames)
  if (!list.length) return null
  const lead = list[0], aov = aovOf(k)
  return makeAction(base({
    id: 'logi-ndr-open', severity: 'warn',
    problem: `${lead.courier}: ${nIN(lead.open)} NDRs open. ${list.map(e => `${e.courier} ${e.pay} has ${nIN(e.open)} NDRs still open (NDR rate ${f1(e.p)}%, only ${f1(pc(e.del, e.ndr))}% delivered later)`).join('; ')}; blended NDR rate is ${f1(blended)}%.`,
    why: `${f1(pc(lead.rto, lead.ndr))}% of ${lead.courier} ${lead.pay} NDRs already went RTO.${aov ? ` ₹ = ${nIN(lead.open)} open x AOV ₹${nIN(aov)} x ${lead.courier} RTO ${f1(rtoRate(k, data.byCourier, lead.courier) * 100)}%.` : ''}`,
    action: `Ask ${nameList(list.map(e => `${e.courier} ${e.pay}`))} to re-attempt or close the open NDRs first; the NDR table below shows the split.`,
    impactInr: aov ? list.reduce((t, e) => t + e.open * aov * rtoRate(k, data.byCourier, e.courier), 0) : null, impactKind: 'held', impactPer: 'once',   // open NDRs x AOV x the courier's RTO %
    button: exportButton('Export NDR by courier', () => Object.values(by).map(e => ({ courier: e.courier, payment_mode: e.pay, shipments: e.total, ndr: e.ndr, delivered_later: e.del, went_rto: e.rto, still_open: Math.max(0, e.ndr - e.del - e.rto) })), 'logistics_ndr_open.csv'),
  }))
}

// Data check: RTO reasons recorded for too few RTOs, so the reason shares are not reliable.
export function reasonCoverageCheck(data) {
  const k = data.kpis || {}
  if (isReverseData(k) || !(k.rto >= 100)) return null
  const got = (data.rtoReasons || []).reduce((t, r) => t + (r.total || 0), 0), cov = pc(got, k.rto)
  if (cov == null || cov >= A.dataCheck.reasonCoveragePct) return null
  return dataCheck({ id: 'logi-reason-coverage', page: 'logistics', perm: PERM, nav: NAV, problem: `RTO reasons are recorded for only ${f1(cov)}% of RTOs (${nIN(got)} of ${nIN(k.rto)}), so the reason shares below are not reliable.` })
}

export function buildPerfActions(data, range) {
  if (!data?.kpis?.total_shipments) return []
  const list = [rtoAboveMixAction, stuckAction, eddZoneAction, codRtoAction, reverseCancelledAction, reverseSlowAction, ndrOpenAction, reasonCoverageCheck].map(f => f(data, range)).filter(Boolean)
  return rankActions(list)
}
export { inrShort }
