import { PERF_RULES as R, rtoGroupOf } from './perfInsightRules.js'

// Fixed-rule insight lines for Logistics › Performance. Each function takes data already on the page and returns [{ tone, text }]
// (tone: good | bad | watch). Same numbers the page shows; thresholds live in perfInsightRules.js.
const pct = (a, b) => (b ? (a / b) * 100 : null)
const f1 = v => (v == null ? '—' : (+v).toFixed(1))
const L = (tone, text) => ({ tone, text })
const top = (rows, key) => [...rows].sort((a, b) => (b[key] || 0) - (a[key] || 0))
const cap = lines => lines.filter(Boolean).slice(0, R.maxLines)

export function headlineInsights(k, pk, byCourier, reasons) {
  const out = []
  if (k.total_shipments && pk?.total_shipments) {
    const c = (k.total_shipments - pk.total_shipments) / pk.total_shipments * 100
    out.push(L('watch', `Volume is ${c >= 0 ? 'up' : 'down'} ${f1(Math.abs(c))}% (${k.total_shipments.toLocaleString('en-IN')} shipments vs ${pk.total_shipments.toLocaleString('en-IN')}).`))
  }
  const fa = pct(k.delivered_1attempt, k.total_ofd_attempts), fp = pct(pk?.delivered_1attempt, pk?.total_ofd_attempts)
  if (fa != null) {
    const d = fp != null ? fa - fp : null
    out.push(L(d != null && d <= -R.ptsWatch ? 'bad' : d != null && d >= R.ptsWatch ? 'good' : 'watch', `First-attempt success is ${f1(fa)}%${d != null ? ` (${d >= 0 ? '▲' : '▼'}${f1(Math.abs(d))} pts)` : ''}.`))
  }
  const blended = pct(k.rto, k.total_shipments)
  const big = top(byCourier || [], 'total')[0]
  if (big && k.total_shipments && big.total / k.total_shipments >= R.minShare) {
    const r = pct(big.rto, big.total)
    out.push(L(r != null && blended != null && r - blended >= R.rtoGapPts ? 'bad' : 'watch', `${big.courier_group} carries ${f1(big.total / k.total_shipments * 100)}% of volume; its RTO is ${f1(r)}% against ${f1(blended)}% overall.`))
  }
  const rs = (reasons || []).filter(r => r.reason && r.total > 0)
  const tot = rs.reduce((t, r) => t + r.total, 0)
  if (tot) {
    const t = top(rs, 'total')[0]
    out.push(L('watch', `RTO is ${f1(blended)}%; the top reason is ${t.reason} (${f1(t.total / tot * 100)}% of RTO).`))
  }
  return cap(out)
}

export function courierInsights(rows0, blendedRto) {
  const rows = rows0.map(r => ({ ...r, rto_pct: pct(r.rto, r.total) }))
  const tot = rows.reduce((t, r) => t + (r.total || 0), 0)
  const big = rows.filter(r => tot && r.total / tot >= R.minShare)
  if (!big.length) return []
  const out = []
  const worstRto = top(big, 'rto_pct')[0], bestRto = [...big].sort((a, b) => (a.rto_pct ?? 1e9) - (b.rto_pct ?? 1e9))[0]
  if (worstRto && blendedRto != null && worstRto.rto_pct - blendedRto >= R.rtoGapPts) out.push(L('bad', `${worstRto.courier_group} has the highest RTO (${f1(worstRto.rto_pct)}%) against ${f1(blendedRto)}% overall.`))
  const slow = top(big.filter(r => r.avg_intransit_days != null), 'avg_intransit_days')[0], fast = [...big.filter(r => r.avg_intransit_days != null)].sort((a, b) => a.avg_intransit_days - b.avg_intransit_days)[0]
  if (slow && fast && slow !== fast) out.push(L('watch', `${slow.courier_group} is the slowest in transit (${f1(slow.avg_intransit_days)} days); ${fast.courier_group} the fastest (${f1(fast.avg_intransit_days)} days).`))
  const edd = top(big.filter(r => r.delivered > 0 && r.edd_breached != null), 'edd_breached').map(r => ({ r, s: r.edd_breached / r.delivered })).sort((a, b) => b.s - a.s)[0]
  if (edd && edd.s >= R.eddWatch) out.push(L('bad', `${edd.r.courier_group} breaches the promised date on ${f1(edd.s * 100)}% of delivered parcels.`))
  if (bestRto && bestRto !== worstRto) out.push(L('good', `${bestRto.courier_group} has the lowest RTO (${f1(bestRto.rto_pct)}%).`))
  return cap(out)
}

// Bucket tables (TAT): rows = [{ name, total, b: [n0, n1, n2, n3] }] fastest → slowest.
export function bucketInsights(rows, what, slowLabel) {
  const live = rows.filter(r => r.total > 0)
  if (!live.length) return []
  const share = r => r.b.map(x => (r.total ? x / r.total : 0))
  const tot = live.reduce((t, r) => t + r.total, 0)
  const big = live.filter(r => r.total / tot >= R.minShare)
  const worst = top(big.map(r => ({ ...r, s: share(r)[3] })), 's')[0]
  const best = [...big.map(r => ({ ...r, s: share(r)[0] }))].sort((a, b) => b.s - a.s)[0]
  const out = []
  if (worst) out.push(L('bad', `${worst.name} has the slowest ${what}: ${f1(worst.s * 100)}% of its parcels fall in the ${slowLabel} bucket.`))
  if (best && best !== worst) out.push(L('good', `${best.name} is the fastest: ${f1(best.s * 100)}% in the first bucket.`))
  return cap(out)
}

export function weightInsights(rows, blendedRto) {
  const tot = rows.reduce((t, r) => t + (r.total || 0), 0)
  const big = rows.filter(r => tot && r.total / tot >= R.weight.minShare)
  if (!big.length) return []
  const out = []
  const lead = top(big, 'total')[0]
  out.push(L('watch', `${lead.slab} is the largest slab: ${f1(lead.total / tot * 100)}% of shipments, ${f1(lead.avg_tat)} days in transit.`))
  const worst = top(big, 'rto_pct')[0]
  if (worst && blendedRto != null && worst.rto_pct > blendedRto * R.weight.rtoWatchMult) out.push(L('bad', `RTO is highest in ${worst.slab} (${f1(worst.rto_pct)}%) against ${f1(blendedRto)}% overall.`))
  return cap(out)
}

export function rtoGroupSplit(reasons) {
  const rs = (reasons || []).filter(r => r.reason && r.total > 0)
  const g = { customer: 0, order: 0, courier: 0 }
  rs.forEach(r => { g[rtoGroupOf(r.reason)] += r.total })
  const total = g.customer + g.order + g.courier
  return { ...g, total, rows: top(rs, 'total').map(r => ({ ...r, group: rtoGroupOf(r.reason), share: total ? r.total / total * 100 : 0 })) }
}

export function reasonInsights(split) {
  if (!split.total) return []
  const out = []
  const t = split.rows[0]
  out.push(L('watch', `${t.reason} alone is ${f1(t.share)}% of RTO (${t.total.toLocaleString('en-IN')} shipments).`))
  const cust = split.customer / split.total
  out.push(L(cust >= R.rto.customerSideWatch ? 'bad' : 'watch', `${f1(cust * 100)}% of RTO is customer-side; ${f1(split.courier / split.total * 100)}% is the courier's.`))
  return cap(out)
}

export function ageingInsights(rows, label) {
  const tot = rows.reduce((t, r) => t + (r.total || 0), 0)
  const big = rows.filter(r => tot && r.total / tot >= R.minShare && r.total > 0)
  if (!big.length) return []
  const slow = top(big.map(r => ({ ...r, s: r.b[3] / r.total })), 's')[0]
  return cap([slow && L(slow.s >= R.rto.ageing5plusWatch ? 'bad' : 'watch', `${slow.name} has the oldest ${label}: ${f1(slow.s * 100)}% of its parcels are in the slowest bucket.`)])
}

export function ndrInsights(rows, total) {
  const live = rows.filter(r => r.ndr_count > 0)
  if (!live.length) return []
  const out = []
  const worst = top(live.map(r => ({ ...r, p: pct(r.ndr_count, r.attempted_shipments) })), 'p')[0]
  if (worst) out.push(L('bad', `${worst.courier} has the highest NDR rate (${f1(worst.p)}%).`))
  const rto = top(live.map(r => ({ ...r, p: pct(r.ndr_rto, r.ndr_count) })), 'p')[0]
  if (rto && rto.p >= R.ndr.rtoWatch * 100) out.push(L('bad', `${rto.courier} sends ${f1(rto.p)}% of its NDRs back as RTO.`))
  return cap(out)
}

// All section insight lines for the page, from the same arrays the sections read (data = the page's filtered data object).
export function sectionInsights(data) {
  const k = data.kpis || {}
  const blended = pct(k.rto, k.total_shipments)
  const sum = (rows, key, f) => { const m = new Map(); rows.forEach(r => { const o = m.get(r[key]) || { name: r[key], total: 0, b: f.map(() => 0) }; f.forEach((fk, i) => { o.b[i] += r[fk] || 0 }); o.total = o.b.reduce((t, x) => t + x, 0); m.set(r[key], o) }); return [...m.values()] }
  const tatRows = sum(data.tatByCourier || [], 'courier_group', ['bucket_0_1', 'bucket_2_3', 'bucket_4_5', 'bucket_5plus'])
  const ageRows = (data.rtoAgeing || []).map(r => ({ name: r.courier_group, total: r.total_rto, b: [r.rtodel_0_1, r.rtodel_2_4, r.rtodel_5_7, (r.rtodel_8_10 || 0) + (r.rtodel_10plus || 0)] }))
  const ndr = new Map()
  ;(data.ndrByCourier || []).forEach(r => { const o = ndr.get(r.courier) || { courier: r.courier, attempted_shipments: 0, ndr_count: 0, ndr_rto: 0 }; o.attempted_shipments += r.attempted_shipments || 0; o.ndr_count += r.ndr_count || 0; o.ndr_rto += r.ndr_rto || 0; ndr.set(r.courier, o) })
  const split = rtoGroupSplit(data.rtoReasons)
  return {
    courier: courierInsights(data.byCourier || [], blended),
    tat: bucketInsights(tatRows, 'delivery time', '5+ days'),
    weight: weightInsights((data.byWeightSlab || []).filter(r => r.slab !== 'Unknown'), blended),
    rto: [...reasonInsights(split), ...ageingInsights(ageRows, 'RTO delivery ageing')].slice(0, R.maxLines),
    ndr: ndrInsights([...ndr.values()]),
  }
}
