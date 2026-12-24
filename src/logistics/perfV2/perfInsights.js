import { PERF_RULES as R, RTO_ACTIONS, rtoGroupOf } from './perfInsightRules.js'
import { ACTION_LOGISTICS } from '../../config/metricTargets.js'

// Computes every highlight / "What stands out" bullet / callout line of Logistics › Performance (new layout) from the loaded data.
// Rules and thresholds: perfInsightRules.js. A function returns [] (the line hides) when the data cannot support it.
// Bullet = { tone: good|bad|watch, text } (text may hold **bold**). Callout = { label, tone: bad|good|watch, text }.
const pc = (a, b) => (b ? (a / b) * 100 : null)
const f1 = v => (v == null || !Number.isFinite(v) ? '—' : (+v).toFixed(1))
const f2 = v => (v == null || !Number.isFinite(v) ? '—' : (+v).toFixed(2))
const nIN = v => (v || 0).toLocaleString('en-IN')
const top = (rows, f, n = R.maxNames) => [...rows].sort((a, b) => f(b) - f(a)).slice(0, n)
const bot = (rows, f, n = R.maxNames) => [...rows].sort((a, b) => f(a) - f(b)).slice(0, n)
const join = a => a.join(' · ')
const chg = (a, b) => (a != null && b ? ((a - b) / b) * 100 : null)
const arrow = c => (c == null ? '' : `${c >= 0 ? '▲' : '▼'}${f1(Math.abs(c))}%`)
const mk = (label, tone, parts) => (parts.length ? { label, tone, text: join(parts) } : null)
const clean = a => a.filter(Boolean)

// EDD miss = SLA-breached ÷ (on time + breached): the courier table's "EDD breach %".
export const eddMiss = r => pc(r.sla_breach, (r.on_time || 0) + (r.sla_breach || 0))
const rtoPct = r => pc(r.rto, r.total)

export function headlineBullets(data, pk) {
  const k = data.kpis || {}, P = pk || {}, out = []
  if (!k.total_shipments) return out
  const rev = (k.rvp_created || 0) > 0 && !(k.fwd_orders_delivered_total > 0) && (k.rto || 0) === 0
  const vol = chg(k.total_shipments, P.total_shipments)
  const speedKeys = ['avg_processing', 'avg_pickup', 'avg_intransit', 'avg_fulfilment']
  const both = speedKeys.filter(s => k[s] != null && P[s] != null && P[s] > 0)
  const faster = both.filter(s => k[s] < P[s]).length, slower = both.filter(s => k[s] > P[s]).length
  if (vol != null) {
    let tail = ''
    if (both.length >= 2 && faster === both.length) tail = `, and every delivery stage is faster${k.avg_fulfilment != null && P.avg_fulfilment ? ` (fulfilment ${f1(k.avg_fulfilment)} days, ${arrow(chg(k.avg_fulfilment, P.avg_fulfilment))})` : ''}`
    else if (both.length >= 2 && slower === both.length) tail = ', and every delivery stage is slower'
    out.push({ tone: tail.includes('faster') || (vol >= 0 && !tail.includes('slower')) ? 'good' : 'watch', text: `Volume is ${vol >= 0 ? 'up' : 'down'} **${f1(Math.abs(vol))}%** to ${nIN(k.total_shipments)} shipments${tail}.` })
  } else out.push({ tone: 'watch', text: `**${nIN(k.total_shipments)}** shipments in the period.` })
  if (rev) {
    const done = pc(k.rvp_done, k.rvp_created), early = pc(k.rvp_done_within_2d_of_created, k.rvp_done), canc = pc(k.cancelled, k.total_shipments)
    if (done != null) out.push({ tone: done < 70 ? 'bad' : 'watch', text: `Pickup is done for **${f1(done)}%** of reverse requests${early != null ? `, ${f1(early)}% of those within 2 days` : ''}.` })
    if (canc != null && canc >= 5) out.push({ tone: 'bad', text: `**${f1(canc)}%** of reverse requests (${nIN(k.cancelled)}) were cancelled before pickup.` })
  } else {
    const fa = pc(k.delivered_1attempt, k.total_ofd_attempts), fp = pc(P.delivered_1attempt, P.total_ofd_attempts)
    const ra = pc(k.delivered_multi, k.total_ofd_attempts), rp = pc(P.delivered_multi, P.total_ofd_attempts)
    if (fa != null && fp != null) {
      const d = fa - fp
      if (Math.abs(d) >= R.ptsWatch) out.push({ tone: d < 0 ? 'bad' : 'good', text: `First-attempt success ${d < 0 ? 'fell' : 'rose'} to **${f1(fa)}%** (${arrow(chg(fa, fp))})${ra != null && rp != null && Math.abs(ra - rp) >= R.ptsWatch ? ` and later-attempt success to ${f1(ra)}% (${arrow(chg(ra, rp))})` : ''}.` })
    }
  }
  const byC = data.byCourier || [], tatC = data.tatByCourier || []
  const big = top(byC.filter(r => r.total / k.total_shipments >= R.minShare), r => r.total, 1)[0]
  if (big) {
    const t = tatC.find(r => r.courier_group === big.courier_group)
    const slow5 = t && t.delivered ? pc(t.bucket_5plus, t.delivered) : null
    const e = eddMiss(big)
    const bits = [e != null && !rev ? `a ${f1(e)}% EDD miss` : null, slow5 != null ? `${f1(slow5)}% of parcels 5+ days in transit` : null].filter(Boolean)
    if (bits.length) out.push({ tone: (e != null && e - eddMiss(k) >= R.eddGapPts) || (slow5 != null && slow5 >= 15) ? 'bad' : 'watch', text: `**${big.courier_group}** carries ${f1(pc(big.total, k.total_shipments))}% of volume with ${bits.join(' and ')}.` })
  }
  if (!rev) {
    const rs = (data.rtoReasons || []).filter(r => r.reason && r.total > 0), tot = rs.reduce((t, r) => t + r.total, 0)
    const rp = pc(k.rto, k.total_shipments), rpp = pc(P.rto, P.total_shipments)
    if (rp != null && tot) {
      const t = top(rs, r => r.total, 1)[0]
      out.push({ tone: rpp != null && rp > rpp ? 'bad' : 'good', text: `RTO is **${f2(rp)}%**${rpp != null ? ` (${rp > rpp ? 'up' : 'down'} from ${f2(rpp)}%)` : ''}; ${f1(pc(t.total, tot))}% of it is ${t.reason}.` })
    }
  }
  return out.slice(0, R.maxBullets)
}

// ── Courier-wise breakdown ──
export function courierCallouts(data) {
  const k = data.kpis || {}, rows = (data.byCourier || []).filter(r => r.total && k.total_shipments && r.total / k.total_shipments >= R.minShare)
  if (rows.length < R.minRows) return []
  const rev = (k.rvp_created || 0) > 0 && (k.rto || 0) === 0
  const blended = pc(k.rto, k.total_shipments)
  if (rev) {
    const slow = top(rows.filter(r => r.avg_intransit_days != null), r => r.avg_intransit_days)
    const fail = top(rows.map(r => ({ ...r, c: pc(r.cancelled, r.total) })).filter(r => r.c >= 5), r => r.c)
    const best = bot(rows.filter(r => r.avg_intransit_days != null), r => r.avg_intransit_days, 1)
    return clean([
      mk('Failed pickups', 'bad', fail.map(r => `${r.courier_group} ${f1(r.c)}% cancelled`)),
      mk('Slowest', 'bad', slow.length > 1 ? slow.map(r => `${r.courier_group} ${f1(r.avg_intransit_days)} days`) : []),
      mk('Best', 'good', best.map(r => `${r.courier_group}: ${f1(r.avg_intransit_days)} days in transit${r.delivered_1attempt && r.total_ofd_attempts ? `, FASR ${f1(pc(r.delivered_1attempt, r.total_ofd_attempts))}%` : ''}`)),
    ])
  }
  const kE = eddMiss(k)
  const watch = top(rows.filter(r => eddMiss(r) != null && kE != null && eddMiss(r) - kE >= R.eddGapPts), r => eddMiss(r), 1)
  const rtoAbove = rows.filter(r => blended != null && rtoPct(r) - blended >= R.rtoGapPts).sort((a, b) => rtoPct(b) - rtoPct(a)).slice(0, R.maxNames)
  const best = bot(rows.filter(r => r.avg_fulfilment_days != null), r => r.avg_fulfilment_days, 1)
  return clean([
    mk('Watch', 'bad', [...watch.map(r => `${r.courier_group}: EDD miss ${f1(eddMiss(r))}%, ${f1(r.avg_fulfilment_days)} days O2D`), rtoAbove.length ? `RTO above average: ${rtoAbove.map(r => r.courier_group).join(', ')}` : null].filter(Boolean)),
    mk('Best', 'good', best.map(r => `${r.courier_group}: ${f1(r.avg_fulfilment_days)} days O2D${r.total_ofd_attempts ? `, FASR ${f1(pc(r.delivered_1attempt, r.total_ofd_attempts))}%` : ''}`)),
  ])
}

// ── TAT bucket cards ──  rows: [{ name, v: [4], tot }]
const redCell = (p, [dir, w]) => (dir === 'higher' ? p < w : p > w)
export const tatRed = (pctVal, bands, i) => redCell(pctVal, bands[i])
export function tatCallouts(rows, bands, slowBy, noun) {
  const live = rows.filter(r => r.tot > 0)
  const tot = live.reduce((t, r) => t + r.tot, 0)
  const big = live.filter(r => r.tot / tot >= R.minShare)
  if (big.length < R.minRows) return []
  const first = r => pc(r.v[0], r.tot), last = r => pc(r.v[3], r.tot)
  if (slowBy === 'first') {
    const slow = bot(big.filter(r => redCell(first(r), bands[0])), first)
    const fast = top(big, first)
    return clean([mk('Slowest', 'bad', slow.map(r => `${r.name} ${f1(first(r))}%`)), mk('Fastest', 'good', fast.map(r => `${r.name} ${f1(first(r))}%`))])
  }
  const slow = top(big.filter(r => redCell(last(r), bands[3])), last)
  const fast = top(big, first, 1)
  return clean([mk(`Most ${noun}`, 'bad', slow.map(r => `${r.name} ${f1(last(r))}%`)), mk('Fastest', 'good', fast.map(r => `${r.name} ${f1(first(r))}% in the first bucket`))])
}

// ── Weight slabs ──  rows = byWeightSlab (ordered, no Unknown); k = headline kpis
export function weightCallouts(rows, k) {
  const tot = rows.reduce((t, r) => t + (r.total || 0), 0)
  if (!tot || rows.length < R.minRows) return []
  const lead = top(rows, r => r.total, 1)[0]
  const avgT = k.avg_intransit, avgR = pc(k.rto, k.total_shipments)
  const slow = rows.filter(r => r.total / tot >= 0 && r.avg_tat != null && avgT && r.avg_tat > avgT * R.weight.slowMult)
  const rtoHi = rows.filter(r => r.total / tot >= R.weight.minShare && avgR != null && r.rto_pct > avgR * R.weight.rtoMult).sort((a, b) => b.rto_pct - a.rto_pct).slice(0, R.maxNames)
  return clean([
    mk('Volume', 'watch', [`${f1(pc(lead.total, tot))}% in ${lead.slab}`]),
    mk('Slow', 'bad', slow.length ? [`${slow.slice(0, 3).map(r => r.slab).join(', ')}${slow.length > 3 ? ' and more' : ''} take ${f1(Math.min(...slow.map(r => r.avg_tat)))}–${f1(Math.max(...slow.map(r => r.avg_tat)))} days in transit`] : []),
    mk('RTO', 'bad', rtoHi.length ? [`highest in ${rtoHi.map(r => `${r.slab} (${f1(r.rto_pct)}%)`).join(', ')}`] : []),
  ])
}

// ── RTO ageing / delivery ageing ──  rows: [{ name, tot, v: [0-1, 2-4, 5-7, 8+] }]
export function ageingCallouts(rows, kind) {
  const live = rows.filter(r => r.tot >= R.ageing.minCount)
  if (!live.length) return []
  const sh = r => r.v.map(x => pc(x, r.tot))
  if (kind === 'rto') {
    const slow = top(live.filter(r => sh(r)[2] + sh(r)[3] >= R.ageing.slowShare), r => sh(r)[2] + sh(r)[3])
    const fast = top(live, r => sh(r)[0] + sh(r)[1], 1)
    return clean([
      mk('Slow to mark', 'bad', slow.map(r => `${r.name} ${f1(sh(r)[2] + sh(r)[3])}% at 5+ days`)),
      mk('Fast', 'good', fast.map(r => `${r.name} ${f1(sh(r)[0] + sh(r)[1])}% within 4 days`)),
    ])
  }
  const all = live.reduce((t, r) => t + r.tot, 0), mid = live.reduce((t, r) => t + r.v[1], 0)
  const slow = top(live.filter(r => sh(r)[2] + sh(r)[3] >= R.ageing.slowShare), r => sh(r)[2] + sh(r)[3])
  return clean([
    mk('Typical', 'watch', all ? [`${f1(pc(mid, all))}% back in 2–4 days`] : []),
    mk('Slow', 'bad', slow.map(r => `${r.name} ${f1(sh(r)[2] + sh(r)[3])}% take 5+ days`)),
  ])
}

// ── RTO reasons ──
export function reasonSplit(reasons) {
  // One row per reason: the page's rows may still be per courier x reason (the raw API shape), and a share read from the first row alone understates it.
  const merged = new Map()
  ;(reasons || []).forEach(r => {
    if (!r.reason || !(r.total > 0)) return
    const k = String(r.reason).trim().toLowerCase(), e = merged.get(k)
    if (e) e.total += r.total
    else merged.set(k, { ...r })
  })
  const rs = [...merged.values()]
  const g = { customer: 0, order: 0, courier: 0 }
  rs.forEach(r => { g[rtoGroupOf(r.reason)] += r.total })
  const total = g.customer + g.order + g.courier
  return { ...g, total, rows: [...rs].sort((a, b) => b.total - a.total).map(r => ({ ...r, group: rtoGroupOf(r.reason), share: total ? (r.total / total) * 100 : 0 })) }
}
export function reasonActions(split) {
  const out = []
  RTO_ACTIONS.forEach(a => {
    const r = split.rows.find(x => x.reason.toLowerCase().includes(a.match))
    if (r && r.share >= a.min) out.push({ tone: r.share >= R.reasons.topShareWatch * 100 ? 'bad' : 'watch', text: a.text.replace('{reason}', r.reason).replace('{share}', f1(r.share)) })
  })
  return out.slice(0, ACTION_LOGISTICS.reasons.maxLines)
}

// ── NDR ──  rows = the page's per-courier aggregate, totals = its total row
export function ndrCallouts(rows, totals) {
  const live = rows.filter(r => r.ndr_count > 0 && r.total_shipments / (totals.total_shipments || 1) >= R.ndr.minShare)
  if (live.length < R.minRows) return []
  const ndrP = r => pc(r.ndr_count, r.total_shipments), rec = r => pc(r.ndr_del, r.ndr_count), rto = r => pc(r.ndr_rto, r.ndr_count)
  const worst = top(live, ndrP, 1)[0], badRto = top(live.filter(r => rto(r) >= R.ndr.rtoShareWatch), rto, 1)[0]
  const best = top(live, rec, 2)
  return clean([
    mk('Worst', 'bad', clean([worst && ndrP(worst) > ndrP(totals) ? `${worst.courier}: NDR ${f1(ndrP(worst))}%, only ${f1(rec(worst))}% recovered` : null, badRto ? `${badRto.courier}: ${f1(rto(badRto))}% of NDRs go RTO` : null])),
    mk('Best', 'good', best.map((r, i) => (i === 0 ? `${r.courier} ${f1(rec(r))}% recovered` : `${r.courier} ${f1(rec(r))}%`))),
  ])
}
