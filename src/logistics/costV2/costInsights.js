import { COST_RULES as R } from './costInsightRules.js'
import { fmt } from '../../utils.js'

const pct = (v, d = 1) => `${Number(v).toFixed(d)}%`
const rs = (v, d = 0) => '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
const cut = list => list.slice(0, R.maxLines)

// A % change above the cap is a data problem, not an insight: say so without quoting the number.
const tooBig = p => Math.abs(p) > R.data.maxPct
const check = subject => L('watch', `Data check: ${subject} moved by more than ${R.data.maxPct}% between those months; confirm the source figures before reading it as a trend.`)

// Rows up to and including the selected month (key = the raw month field), then the last n of them: the trend
// callouts describe the SELECTED month against the one before it, and "peak" is within the chart window ending there.
export function upTo(rows, key, sel, n) {
  const r = rows || []
  const i = sel ? r.findIndex(x => x[key] === sel) : -1
  const cut0 = i >= 0 ? r.slice(0, i + 1) : r
  return n ? cut0.slice(-n) : cut0
}

// Overview: the single source of the total-cost change. The headline badge and the callout both read this.
export function ovChange(curTotal, prevRow) {
  if (!prevRow || !(prevRow.total > 0) || !(curTotal >= 0)) return null
  return { pct: ((curTotal - prevRow.total) / prevRow.total) * 100, prev: prevRow.month, prevTotal: prevRow.total }
}

// Cost per kg drift for one courier: pts = [{ m, n, cpk }] up to the month being read. Starts at the first month with enough
// shipments; null when there is no such month or nothing after it.
export function driftOf(courier, pts) {
  const a = [...pts].sort((x, y) => String(x.m).localeCompare(String(y.m)))
  const i0 = a.findIndex(p => p.n >= R.data.minFirstShipments && p.cpk > 0)
  if (i0 < 0 || i0 >= a.length - 1) return null
  const first = a[i0].cpk, last = a[a.length - 1].cpk
  return { courier, first, last, months: a.length - i0, drift: first ? ((last - first) / first) * 100 : 0 }
}

// One dedupe per tab render: a callout never repeats a line (same wording, or the same fact via
// `topic`) already shown in an earlier card on that tab. Call in the order the cards render.
export function makeDedupe() {
  const seen = new Set()
  return lines => (lines || []).filter(l => {
    const k = String(l.text).toLowerCase().replace(/\s+/g, ' ').trim()
    const tp = l.topic ? [].concat(l.topic) : []
    if (seen.has(k) || tp.some(x => seen.has(x))) return false
    seen.add(k); tp.forEach(x => seen.add(x))
    return true
  })
}

// Linear-interpolated percentile (q in 0..1) of a numeric list.
export function percentile(vals, q) {
  const a = [...vals].sort((x, y) => x - y)
  if (!a.length) return null
  const i = (a.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i)
  return a[lo] + (a[hi] - a[lo]) * (i - lo)
}

// Same vehicle type only: the one fair comparison between two transporters.
// rows: [{ vehicle, transporter, trips, cost }]. Returns the pair on the biggest-spend vehicle that has one.
function sameVehiclePair(rows) {
  const by = new Map()
  for (const r of rows || []) {
    if (!r.vehicle || /^(—|-|not specified)$/i.test(r.vehicle) || !(r.trips >= R.ftlRate.minTrips) || !(r.cost > 0)) continue
    if (!by.has(r.vehicle)) by.set(r.vehicle, [])
    by.get(r.vehicle).push({ ...r, avg: r.cost / r.trips })
  }
  let best = null
  for (const [vehicle, list] of by) {
    if (list.length < 2) continue
    const lo = list.reduce((a, b) => (b.avg < a.avg ? b : a)), hi = list.reduce((a, b) => (b.avg > a.avg ? b : a))
    const spend = list.reduce((s, x) => s + x.cost, 0)
    if (!best || spend > best.spend) best = { vehicle, lo, hi, spend }
  }
  return best
}
function sameVehicleLine(rows) {
  const b = sameVehiclePair(rows)
  if (!b) return null
  const x = b.hi.avg / b.lo.avg
  return L(x >= 1 + R.ftlRate.gapPct / 100 ? 'bad' : 'good', `On ${b.vehicle} trips, ${b.hi.transporter} costs ${rs(b.hi.avg)} per trip against ${rs(b.lo.avg)} for ${b.lo.transporter} (${x.toFixed(1)}x).`, `rate:${b.vehicle}`)
}
// kind: good = green dot, bad = red dot, watch = gold dot. Lines are { kind, text }.
const L = (kind, text, topic) => (topic ? { kind, text, topic } : { kind, text })   // topic: string or array of strings naming the fact

export function courierLines(rows) {
  if (!rows?.length) return []
  const tot = rows.reduce((s, r) => s + r.shipments, 0)
  if (!tot) return []
  const overAll = rows.reduce((s, r) => s + (r.overN || 0), 0) / tot * 100
  const out = []
  const big = rows.filter(r => r.shipments / tot >= R.minShare)
  const bad = big.filter(r => r.overPct > R.courier.overWeightWatch).sort((a, b) => b.overPct - a.overPct)
  for (const r of bad.slice(0, 2)) out.push(L('bad', `${r.courier} bills ${pct(r.overPct)} of parcels in a heavier slab than declared (limit ${R.courier.overWeightWatch}%).`))
  const gap = big.filter(r => !bad.includes(r) && r.overPct - overAll >= R.courier.overWeightGapPts).sort((a, b) => b.overPct - a.overPct)[0]
  if (gap) out.push(L('watch', `${gap.courier} over-weight is ${pct(gap.overPct)}, ${(gap.overPct - overAll).toFixed(1)} pts above the blended ${pct(overAll)}.`))
  const cpkRows = big.filter(r => r.cpk > 0)
  if (cpkRows.length > 1) {
    const lo = cpkRows.reduce((a, b) => (b.cpk < a.cpk ? b : a)), hi = cpkRows.reduce((a, b) => (b.cpk > a.cpk ? b : a))
    out.push(L('good', `${lo.courier} is the cheapest per kg at ${rs(lo.cpk, 2)}; ${hi.courier} is the dearest at ${rs(hi.cpk, 2)}.`))
  }
  if (!bad.length && !gap) out.push(L('good', `No courier is above the ${R.courier.overWeightWatch}% over-weight limit.`))
  return cut(out)
}

export function slabLines(rows, blendedCpk) {
  if (!rows?.length) return []
  const tot = rows.reduce((s, r) => s + r.n, 0)
  const out = []
  const big = rows.filter(r => tot && r.n / tot >= R.minShare && r.cpk > 0)
  if (blendedCpk > 0) {
    const hi = big.filter(r => r.cpk >= blendedCpk * R.slab.rateGapMult).sort((a, b) => b.cpk - a.cpk)[0]
    if (hi) out.push(L('bad', `The ${hi.slab} kg slab costs ${rs(hi.cpk, 2)} per kg, ${(hi.cpk / blendedCpk).toFixed(1)}x the blended ${rs(blendedCpk, 2)}.`))
  }
  const top = [...rows].sort((a, b) => b.cost - a.cost)[0]
  if (top) out.push(L('watch', `The ${top.slab} kg slab is the biggest spend: ${fmt(top.cost)} (${pct(top.share)} of the table).`))
  const rev = rows.filter(r => r.revAvg > 0 && r.fwdAvg > 0 && r.n / (tot || 1) >= R.minShare).sort((a, b) => b.revAvg / b.fwdAvg - a.revAvg / a.fwdAvg)[0]
  if (rev) out.push(L('watch', `On the ${rev.slab} kg slab a return leg costs ${rs(rev.revAvg)} against ${rs(rev.fwdAvg)} forward.`, `slabrev:${rev.slab}`))
  return cut(out)
}

export function zoneLines(rows) {
  if (!rows?.length) return []
  const tot = rows.reduce((s, r) => s + r.cost, 0), n = rows.reduce((s, r) => s + r.shipments, 0)
  if (!tot || !n) return []
  const avg = tot / n, out = []
  const top = [...rows].sort((a, b) => b.cost - a.cost)[0]
  if (top.cost / tot >= R.zone.shareWatch) out.push(L('watch', `Zone ${top.zone} takes ${pct(top.cost / tot * 100)} of the spend.`))
  const hi = rows.filter(r => r.shipments / n >= R.minShare && r.avgCost >= avg * R.zone.gapMult).sort((a, b) => b.avgCost - a.avgCost)[0]
  if (hi) out.push(L('bad', `Zone ${hi.zone} costs ${rs(hi.avgCost, 2)} per parcel, ${(hi.avgCost / avg).toFixed(1)}x the blended ${rs(avg, 2)}.`))
  const lo = rows.filter(r => r.shipments / n >= R.minShare).sort((a, b) => a.avgCost - b.avgCost)[0]
  if (lo) out.push(L('good', `Zone ${lo.zone} is the cheapest at ${rs(lo.avgCost, 2)} per parcel.`))
  return cut(out)
}

export function legLines(rows, totalCost) {
  if (!rows?.length || !totalCost) return []
  const out = [], rev = rows.filter(r => r.mode !== 'Forward')
  const revCost = rev.reduce((s, r) => s + r.cost, 0), share = revCost / totalCost
  if (share >= R.legs.reverseShareWatch) out.push(L('bad', `Reverse and RTO legs are ${pct(share * 100)} of freight (${fmt(revCost)}).`))
  else out.push(L('good', `Reverse and RTO legs are ${pct(share * 100)} of freight, under the ${pct(R.legs.reverseShareWatch * 100, 0)} watch line.`))
  const fwd = rows.find(r => r.mode === 'Forward')
  const worst = [...rev].sort((a, b) => b.avgCost - a.avgCost)[0]
  if (fwd && worst && worst.avgCost > fwd.avgCost) out.push(L('watch', `A ${worst.mode} leg costs ${rs(worst.avgCost, 2)}, ${(worst.avgCost / fwd.avgCost).toFixed(1)}x a forward leg.`))
  return cut(out)
}

export function driftLines(rows) {
  const r = (rows || []).filter(x => x.months > 1)
  if (!r.length) return []
  const out = []
  const up = r.filter(x => x.drift >= R.drift.watchPct).sort((a, b) => b.drift - a.drift)[0]
  const dn = r.filter(x => x.drift <= -R.drift.watchPct).sort((a, b) => a.drift - b.drift)[0]
  const flag = [up, dn].filter(x => x && tooBig(x.drift))
  if (up && tooBig(up.drift)) out.push(check(`${up.courier} cost per kg`))
  else if (up) out.push(L('bad', `${up.courier} cost per kg is up ${pct(up.drift)} since its first month (${rs(up.first, 2)} to ${rs(up.last, 2)}).`))
  if (dn && tooBig(dn.drift)) out.push(check(`${dn.courier} cost per kg`))
  else if (dn) out.push(L('good', `${dn.courier} cost per kg is down ${pct(Math.abs(dn.drift))} since its first month.`))
  if (!up && !dn && !flag.length) out.push(L('good', `No courier's cost per kg has moved ${R.drift.watchPct}% or more since its first month.`))
  return cut(out)
}

export function categoryLines(rows) {
  const cats = (rows || []).filter(r => !r.isSub && r.n > 0 && r.fwd > 0)
  if (!cats.length) return []
  const n = cats.reduce((s, r) => s + r.n, 0), avg = cats.reduce((s, r) => s + r.fwd * r.n, 0) / n
  const out = []
  const hi = cats.filter(r => r.n / n >= R.category.minShare && r.fwd >= avg * R.category.rateGapMult).sort((a, b) => b.fwd - a.fwd)[0]
  if (hi) out.push(L('bad', `${hi.label} costs ${rs(hi.fwd, 2)} per forward parcel, ${(hi.fwd / avg).toFixed(1)}x the blended ${rs(avg, 2)}.`))
  const top = [...cats].sort((a, b) => b.cost - a.cost)[0]
  if (top) out.push(L('watch', `${top.label} is the biggest spend at ${fmt(top.cost)}.`))
  const over = cats.filter(r => r.cmpN > 0 && r.n / n >= R.category.minShare).map(r => ({ ...r, op: r.overSlabN / r.cmpN * 100 })).sort((a, b) => b.op - a.op)[0]
  if (over && over.op > R.courier.overWeightWatch) out.push(L('bad', `${over.label} parcels are billed in a heavier slab than the product weight earns on ${pct(over.op)} of checked parcels.`))
  return cut(out)
}

export function lflLines(cell) {
  if (!cell?.comparable) return []
  const lo = cell.rows[0], hi = cell.rows[cell.rows.length - 1]
  if (!lo || !hi || !(lo.avgCost > 0)) return []
  const gap = (hi.avgCost - lo.avgCost) / lo.avgCost * 100
  if (gap >= R.lfl.gapPct) return [L('bad', `${hi.courier} costs ${rs(hi.avgCost - lo.avgCost)} more per parcel than ${lo.courier}, the cheapest on the same lanes (${rs(hi.avgCost, 2)} against ${rs(lo.avgCost, 2)}).`)]
  return [L('good', `Couriers are within ${R.lfl.gapPct}% of each other on the same cell (${pct(gap)} apart).`)]
}

export function overviewLines(o, change) {
  if (!o || !o.total) return []
  const out = [], parts = [['B2C courier', o.b2cCost], ['FTL/PTL freight', o.b2bCost], ['3PL warehousing', o.tplCost]].sort((a, b) => b[1] - a[1])
  out.push(L('watch', `${parts[0][0]} is ${pct(parts[0][1] / o.total * 100)} of total logistics cost (${fmt(parts[0][1])}).`))
  // change = { pct, prev } is the same figure the headline shows, so the two can never disagree.
  if (change && change.pct != null) out.push(tooBig(change.pct) ? check('Total cost') : L(change.pct <= 0 ? 'good' : 'bad', `Total cost is ${change.pct <= 0 ? 'down' : 'up'} ${pct(Math.abs(change.pct))} on ${change.prev}.`))
  if (o.logisticsPct != null) out.push(L('watch', `Logistics cost is ${pct(o.logisticsPct, 2)} of shipment value.`))
  // The card always shows an even number of points: when the rules above leave an odd count, the next-largest cost segment
  // (same figures as the headline split) is added.
  for (const [name, v] of parts.slice(1)) {
    if (out.length % 2 === 0 || out.length >= R.maxLines) break
    if (v > 0) out.push(L('watch', `${name} is ${pct(v / o.total * 100)} of total logistics cost (${fmt(v)}).`))
  }
  return cut(out)
}

export function freightLines(head, transRows, sole, total) {
  const out = [], top = transRows?.[0]
  const topShare = top && total > 0 ? top.cost / total * 100 : top?.share   // share of the full ledger total, the same figure the table shows
  if (top && topShare >= R.freight.topShareWatch * 100) out.push(L('bad', `${top.key} carries ${pct(topShare)} of freight spend.`))
  if (head && head.top3Pct >= R.freight.top3LaneWatch * 100) out.push(L('watch', `Three lanes carry ${pct(head.top3Pct)} of freight spend.`))
  if (sole && sole.pct > 0) out.push(L('watch', `${pct(sole.pct)} of spend sits on lanes with a single carrier.`))
  return cut(out)
}

export function tplLines(t, partners, unitChange) {
  if (!t || !(t.cost > 0)) return []
  const out = []
  if (unitChange && unitChange.pct != null && tooBig(unitChange.pct)) out.push(check('Cost per unit'))
  else if (unitChange && unitChange.pct != null && Math.abs(unitChange.pct) >= 0.05) out.push(L(unitChange.pct <= 0 ? 'good' : 'bad', `Cost per unit is ${unitChange.pct <= 0 ? 'down' : 'up'} ${pct(Math.abs(unitChange.pct))} on ${unitChange.prev} (${rs(unitChange.from, 1)} to ${rs(unitChange.to, 1)}).`, `tplunit:${unitChange.prev}:${unitChange.from.toFixed(1)}:${unitChange.to.toFixed(1)}`))
  if (t.rental_fee / t.cost >= R.tpl.rentalShareWatch) out.push(L('watch', `Fixed rental is ${pct(t.rental_fee / t.cost * 100)} of the bill; it does not move with volume.`))
  const rated = (partners || []).filter(p => p.shipments >= R.data.minSiteUnits)
  if (rated.length > 1) {
    const r = rated.map(p => ({ k: p.key, v: p.cost / p.shipments })).sort((a, b) => a.v - b.v)
    out.push(L('good', `${r[0].k} is the cheapest per unit at ${rs(r[0].v, 1)}; ${r[r.length - 1].k} the dearest at ${rs(r[r.length - 1].v, 1)}.`, [`tplcheap:${r[0].k}`, `tpldear:${r[r.length - 1].k}`]))
  }
  return cut(out)
}

// ── B2C: monthly trend, weight-slab detail ──
export function trendLines(rows) {
  const r = (rows || []).filter(x => x.cost > 0 && x.avgCost > 0)
  if (r.length < 2) return []
  const out = [], peak = r.reduce((a, b) => (b.cost > a.cost ? b : a)), first = r[0], last = r[r.length - 1]
  if (peak !== last) out.push(L('watch', `${peak.month} was the peak at ${fmt(peak.cost)}; ${last.month} is ${pct((1 - last.cost / peak.cost) * 100)} below it.`))
  const ch = (last.avgCost - first.avgCost) / first.avgCost * 100
  if (tooBig(ch)) out.push(check('Cost per shipment'))
  else if (Math.abs(ch) >= R.trend.watchPct) out.push(L(ch > 0 ? 'bad' : 'good', `Cost per shipment ${ch > 0 ? 'rose' : 'fell'} ${pct(Math.abs(ch))} from ${first.month} (${rs(first.avgCost, 2)}) to ${last.month} (${rs(last.avgCost, 2)}).`))
  else out.push(L('good', `Cost per shipment is steady, within ${R.trend.watchPct}% since ${first.month}.`))
  return cut(out)
}

export function slabDetailLines(rows) {
  if (!rows?.length) return []
  const tot = rows.reduce((s, r) => s + r.cost, 0), n = rows.reduce((s, r) => s + r.n, 0)
  if (!tot || !n) return []
  const out = [], top = [...rows].sort((a, b) => b.cost - a.cost).slice(0, R.slabDetail.topN)
  out.push(L('watch', `The ${top.length} biggest slabs (${top.map(r => r.slab + ' kg').join(', ')}) are ${pct(top.reduce((s, r) => s + r.cost, 0) / tot * 100, 0)} of spend (${fmt(top.reduce((s, r) => s + r.cost, 0))}).`))
  const rev = rows.filter(r => r.revAvg > 0 && r.fwdAvg > 0 && r.n / n >= R.minShare).sort((a, b) => b.revAvg / b.fwdAvg - a.revAvg / a.fwdAvg)[0]
  if (rev && rev.revAvg > rev.fwdAvg) out.push(L('bad', `On the ${rev.slab} kg slab a return leg costs ${rs(rev.revAvg)} against ${rs(rev.fwdAvg)} forward (${(rev.revAvg / rev.fwdAvg).toFixed(1)}x).`, `slabrev:${rev.slab}`))
  return cut(out)
}

// ── 3PL ──
export function tplPartnerLines(t, partners) {
  const p = (partners || []).filter(x => x.shipments >= R.data.minSiteUnits && x.cost > 0)
  if (!t || !(t.cost > 0)) return []
  const out = [], top = [...(partners || [])].sort((a, b) => b.cost - a.cost)[0]
  if (top && top.cost / t.cost >= R.tplPartner.shareWatch) out.push(L('watch', `${top.key} carries ${pct(top.cost / t.cost * 100)} of the warehousing bill.`))
  if (p.length > 1) {
    const rate = p.map(x => ({ k: x.key, v: x.cost / x.shipments })).sort((a, b) => a.v - b.v)
    const tc = p.reduce((s, x) => s + x.cost, 0), tn = p.reduce((s, x) => s + x.shipments, 0), blend = tc / tn
    out.push(L('good', `${rate[0].k} is the cheapest per unit at ${rs(rate[0].v, 1)}.`, `tplcheap:${rate[0].k}`))
    const hi = rate[rate.length - 1]
    if (hi.v >= blend * R.tplPartner.gapMult) out.push(L('bad', `${hi.k} costs ${rs(hi.v, 1)} per unit, ${(hi.v / blend).toFixed(1)}x the blended ${rs(blend, 1)}.`, `tpldear:${hi.k}`))
  }
  return cut(out)
}

export function tplSiteLines(sites) {
  const w = (sites || []).filter(x => x.shipments >= R.data.minSiteUnits && x.cost > 0)
  const incomplete = (sites || []).filter(x => !(x.shipments >= R.data.minSiteUnits)).length
  if (w.length < 2) return incomplete ? [L('watch', `Data check: ${incomplete} site${incomplete === 1 ? ' has' : 's have'} incomplete unit counts (under ${R.data.minSiteUnits.toLocaleString('en-IN')} units), so no per-unit rate is shown.`)] : []
  const tc = w.reduce((s, x) => s + x.cost, 0), tn = w.reduce((s, x) => s + x.shipments, 0), blend = tc / tn
  const r = w.map(x => ({ k: x.key, v: x.cost / x.shipments })).sort((a, b) => a.v - b.v)
  const out = [L('good', `${r[0].k} is the cheapest site at ${rs(r[0].v, 1)} per unit.`)]
  const hi = r[r.length - 1]
  if (hi.v >= blend * R.tplSite.gapMult) out.push(L('bad', `${hi.k} costs ${rs(hi.v, 1)} per unit, ${(hi.v / blend).toFixed(1)}x the blended ${rs(blend, 1)}.`))
  if (incomplete) out.push(L('watch', `Data check: ${incomplete} site${incomplete === 1 ? ' has' : 's have'} incomplete unit counts (under ${R.data.minSiteUnits.toLocaleString('en-IN')} units), so no per-unit rate is shown.`))
  return cut(out)
}

export function tplTrendLines(rows) {
  const r = (rows || []).filter(x => x.cost > 0)
  if (r.length < 2) return []
  const out = [], a = r[r.length - 2], b = r[r.length - 1]
  const dc = (b.cost - a.cost) / a.cost * 100
  out.push(tooBig(dc) ? check('Warehousing spend') : L(Math.abs(dc) < R.tplTrend.watchPct ? 'watch' : dc > 0 ? 'bad' : 'good', `${b.month} spend is ${Math.abs(dc) < 0.05 ? 'flat' : (dc > 0 ? 'up ' : 'down ') + pct(Math.abs(dc))} on ${a.month} (${fmt(a.cost)} to ${fmt(b.cost)}).`))
  if (a.per_ship > 0 && b.per_ship > 0) {
    const du = (b.per_ship - a.per_ship) / a.per_ship * 100
    if (tooBig(du)) out.push(check('Cost per unit'))
    else if (Math.abs(du) >= R.tplTrend.watchPct) out.push(L(du > 0 ? 'bad' : 'good', `${b.month} cost per unit is ${du > 0 ? 'up' : 'down'} ${pct(Math.abs(du))} on ${a.month} (${rs(a.per_ship, 1)} to ${rs(b.per_ship, 1)}).`, `tplunit:${a.month}:${a.per_ship.toFixed(1)}:${b.per_ship.toFixed(1)}`))
  }
  if (b.rental_fee > 0 && b.cost > 0 && b.rental_fee / b.cost >= R.tpl.rentalShareWatch) out.push(L('watch', `Fixed rental is ${pct(b.rental_fee / b.cost * 100)} of ${b.month}'s bill.`))
  return cut(out)
}

export function tplRateLines(rows) {
  const r = (rows || []).filter(x => x.per_ship > 0)
  if (r.length < 2) return []
  const hi = r.reduce((a, b) => (b.per_ship > a.per_ship ? b : a)), lo = r.reduce((a, b) => (b.per_ship < a.per_ship ? b : a))
  const x = hi.per_ship / lo.per_ship
  return [L(x >= R.tplRate.spreadMult ? 'bad' : 'good', `${hi.key} charges ${rs(hi.per_ship, 1)} per unit, ${x.toFixed(1)}x ${lo.key} at ${rs(lo.per_ship, 1)}.`, [`tpldear:${hi.key}`, `tplcheap:${lo.key}`])]
}

export function tplVolumeLines(rows) {
  const r = (rows || []).filter(x => x.cost_pct != null && x.ship_pct != null)
  if (r.length < 2) return []
  const gap = [...r].sort((a, b) => (b.cost_pct - b.ship_pct) - (a.cost_pct - a.ship_pct))[0]
  const d = gap.cost_pct - gap.ship_pct
  if (d >= R.tplVolume.gapPts) return [L('bad', `${gap.key} takes ${pct(gap.cost_pct)} of spend for ${pct(gap.ship_pct)} of units.`)]
  return [L('good', `No partner takes ${R.tplVolume.gapPts}+ points more of spend than of units.`)]
}

export function tplWhTrendLines(rows, names) {
  if (!rows?.length || !names?.length) return []
  const mv = names.map(n => {
    const s = rows.filter(r => r[n] > 0)
    if (s.length < 2) return null
    const a = s[0][n], b = s[s.length - 1][n]
    return { n, a, b, p: (b - a) / a * 100, from: s[0].month, to: s[s.length - 1].month }
  }).filter(Boolean)
  const out = []
  const up = mv.filter(x => x.p >= R.tplWh.watchPct).sort((a, b) => b.p - a.p)[0]
  const dn = mv.filter(x => x.p <= -R.tplWh.watchPct).sort((a, b) => a.p - b.p)[0]
  if (up && tooBig(up.p)) out.push(check(`${up.n} cost per unit`))
  else if (up) out.push(L('bad', `${up.n} cost per unit is up ${pct(up.p)} from ${up.from} (${rs(up.a, 1)}) to ${up.to} (${rs(up.b, 1)}).`))
  if (dn && tooBig(dn.p)) out.push(check(`${dn.n} cost per unit`))
  else if (dn) out.push(L('good', `${dn.n} cost per unit is down ${pct(Math.abs(dn.p))} from ${dn.from} (${rs(dn.a, 1)}) to ${dn.to} (${rs(dn.b, 1)}).`))
  if (!up && !dn && mv.length) out.push(L('good', `No site's cost per unit has moved ${R.tplWh.watchPct}% or more.`))
  return cut(out)
}

export function recoverLines(rows, totals) {
  const r = (rows || []).filter(x => x.recInfl > 0)
  if (!r.length || !totals || !(totals.infl > 0)) return []
  const out = [], top = r[0]
  out.push(L('bad', `${top.courier} accounts for ${pct(top.recInfl / totals.infl * 100, 0)} of the ${fmt(totals.infl)} claimable on weight (${fmt(top.recInfl)}).`))
  const hi = [...r].sort((a, b) => b.recPctFreight - a.recPctFreight)[0]
  if (hi && hi !== top) out.push(L('watch', `${hi.courier} has the highest claim rate: ${pct(hi.recPctFreight)} of its freight.`))
  if (totals.unexp > 0) out.push(L('watch', `${fmt(totals.unexp)} of rate variance is shown separately; it is not invoiceable.`))
  return cut(out)
}

// ── Overview partner tables ──
export function ovB2cLines(rows) {
  const r = (rows || []).filter(x => x.cost > 0 && x.shipments > 0)
  if (!r.length) return []
  const tc = r.reduce((s, x) => s + x.cost, 0), tn = r.reduce((s, x) => s + x.shipments, 0), blend = tc / tn
  const out = [], top = [...r].sort((a, b) => b.cost - a.cost)[0]
  out.push(L('watch', `${top.key} takes ${pct(top.cost / tc * 100)} of B2C spend at ${rs(top.avgCost)} per shipment${top.cpk ? ` and ${rs(top.cpk, 2)} per kg` : ''}.`))
  const heavy = r.filter(x => x.avgCost >= blend * R.ovB2c.heavyMult).sort((a, b) => b.cost - a.cost)[0]
  if (heavy) out.push(L('bad', `${heavy.key} costs ${rs(heavy.avgCost)} per shipment (heavy parcels): ${pct(heavy.cost / tc * 100, 0)} of spend for ${pct(heavy.shipments / tn * 100, 0)} of shipments.`))
  const big = r.filter(x => x.cost / tc >= R.minShare && x.cpk > 0 && x.avgCost < blend * R.ovB2c.heavyMult)   // heavy / B2B-style parcels are not comparable per kg
  if (big.length > 1) {
    const lo = big.reduce((a, b) => (b.cpk < a.cpk ? b : a)), hi = big.reduce((a, b) => (b.cpk > a.cpk ? b : a))
    out.push(L('good', `${lo.key} is the cheapest per kg at ${rs(lo.cpk, 2)}; ${hi.key} the dearest at ${rs(hi.cpk, 2)}.`))
  }
  return cut(out)
}

export function ovFtlLines(rows, vcRows) {
  const priced = (rows || []).filter(x => !x.unpriced && x.cost > 0)
  if (!priced.length) return []
  const out = [], top = [...priced].sort((a, b) => b.cost - a.cost)[0]
  out.push(L(top.share >= R.freight.topShareWatch * 100 ? 'bad' : 'watch', `${top.key} carries ${pct(top.share)} of freight spend over ${top.trips} trips (${rs(top.avgCost)} per trip).`))
  const pair = sameVehicleLine(vcRows)
  if (pair) out.push(pair)
  const un = (rows || []).find(x => x.unpriced)
  if (un && un.cost > 0) out.push(L('watch', `${un.trips} trips (${fmt(un.cost)}) are invoiced but not yet priced.`))
  return cut(out)
}

// ── FTL/PTL tab sections ──
export function ftlTrendLines(rows) {
  const r = (rows || []).filter(x => x.billed > 0)
  if (r.length < 2) return []
  const a = r[r.length - 2], b = r[r.length - 1], out = []
  const dc = (b.billed - a.billed) / a.billed * 100
  out.push(tooBig(dc) ? check('Freight spend') : L(Math.abs(dc) < R.ftlTrend.watchPct ? 'watch' : dc > 0 ? 'bad' : 'good', `${b.month} spend is ${Math.abs(dc) < 0.05 ? 'flat' : (dc > 0 ? 'up ' : 'down ') + pct(Math.abs(dc))} on ${a.month} (${fmt(a.billed)} to ${fmt(b.billed)}).`))
  if (a.perTrip > 0 && b.perTrip > 0) {
    const dt = (b.perTrip - a.perTrip) / a.perTrip * 100
    if (tooBig(dt)) out.push(check('Cost per trip'))
    else if (Math.abs(dt) >= R.ftlTrend.watchPct) out.push(L(dt > 0 ? 'bad' : 'good', `${b.month} cost per trip is ${dt > 0 ? 'up' : 'down'} ${pct(Math.abs(dt))} on ${a.month} (${rs(a.perTrip)} to ${rs(b.perTrip)}).`))
  }
  const peak = r.reduce((x, y) => (y.billed > x.billed ? y : x))
  if (peak !== b) out.push(L('watch', `${peak.month} was the peak at ${fmt(peak.billed)}.`))
  return cut(out)
}

export function ftlTransTrendLines(rows, keys) {
  if (!rows || rows.length < 2 || !keys?.length) return []
  const a = rows[rows.length - 2], b = rows[rows.length - 1]
  const d = keys.map(k => ({ k, v: (b[k] || 0) - (a[k] || 0), now: b[k] || 0, was: a[k] || 0 })).filter(x => x.now > 0 || x.was > 0)
  const out = [], up = [...d].sort((x, y) => y.v - x.v)[0], dn = [...d].sort((x, y) => x.v - y.v)[0]
  if (up && up.v > 0) out.push(L('watch', `${up.k} spend is up ${fmt(up.v)} in ${b.month} on ${a.month} (${fmt(up.was)} to ${fmt(up.now)}).`))
  if (dn && dn.v < 0 && dn.now > 0) out.push(L('good', `${dn.k} spend is down ${fmt(-dn.v)} in ${b.month} on ${a.month} (${fmt(dn.was)} to ${fmt(dn.now)}).`))
  const gone = d.filter(x => x.was > 0 && x.now === 0)
  if (gone.length) out.push(L('watch', `${gone.map(x => x.k).join(', ')} raised no invoice in ${b.month}.`, `noinv:${gone.map(x => x.k).join(',')}`))
  return cut(out)
}

export function ftlRateLines(vcRows) {
  const l = sameVehicleLine(vcRows)
  return l ? [l] : []
}

export function ftlVehicleLines(rows, mode) {
  const r = (rows || []).filter(x => x.cost > 0)
  if (!r.length) return []
  const tc = r.reduce((s, x) => s + x.cost, 0), tn = r.reduce((s, x) => s + x.trips, 0)
  const out = [], top = [...r].sort((a, b) => b.cost - a.cost)[0]
  if (mode === 'spend') out.push(L('watch', `${top.vehicle} is the biggest spend: ${fmt(top.cost)} (${pct(top.cost / tc * 100)} of freight) over ${top.trips} trips.`, `vspend:${top.vehicle}`))
  const blend = tn ? tc / tn : 0
  if (mode === 'rate') {
    const hi = r.filter(x => x.trips >= R.ftlVehicle.minTrips && blend > 0 && x.avgCost >= blend * R.ftlVehicle.gapMult).sort((a, b) => b.avgCost - a.avgCost)[0]
    if (hi) out.push(L('bad', `${hi.vehicle} costs ${rs(hi.avgCost)} per trip, ${(hi.avgCost / blend).toFixed(1)}x the blended ${rs(blend)}.`))
    const lo = r.filter(x => x.trips >= R.ftlVehicle.minTrips).sort((a, b) => a.avgCost - b.avgCost)[0]
    if (lo) out.push(L('good', `${lo.vehicle} runs the cheapest trips at ${rs(lo.avgCost)}.`))
  }
  if (!mode) {
    // Table card: what the two charts above do not say.
    const top3 = [...r].sort((a, b) => b.cost - a.cost).slice(0, 3)
    if (r.length > 3) out.push(L('watch', `The 3 biggest vehicle types carry ${pct(top3.reduce((s, x) => s + x.cost, 0) / tc * 100, 0)} of freight spend (${top3.map(x => x.vehicle).join(', ')}).`))
    const sole = r.filter(x => x.transporters === 1 && x.vehicle !== 'Not specified')
    if (sole.length) out.push(L('watch', `${sole.length} of ${r.length} vehicle types are run by a single transporter, so no like-for-like rate check is possible.`))
    const ns = r.find(x => x.vehicle === 'Not specified')
    if (ns) out.push(L('watch', `${ns.trips} trips (${fmt(ns.cost)}) have no vehicle type on the bill.`))
  }
  return cut(out)
}

export function ftlLaneLines(rows) {
  const r = (rows || []).filter(x => x.cost > 0)
  if (!r.length) return []
  const tc = r.reduce((s, x) => s + x.cost, 0), top = [...r].sort((a, b) => b.cost - a.cost).slice(0, R.ftlLane.top)
  const nm = x => `${x.lane} ${x.vehicle === 'Not specified' ? '(vehicle not specified)' : x.vehicle}`
  const out = [L('watch', `The ${top.length} biggest lane and vehicle rows carry ${pct(top.reduce((s, x) => s + x.cost, 0) / tc * 100, 0)} of spend (${top.map(nm).join(', ')}).`)]
  // Rate spread per lane lives in "Rate consistency by lane" (P10 to P90); single-carrier share in the headline box.
  return cut(out)
}

export function ftlTypeLines(rows) {
  const r = (rows || []).filter(x => x.cost > 0)
  if (!r.length) return []
  const tc = r.reduce((s, x) => s + x.cost, 0), ftl = r.find(x => x.key === 'FTL'), ptl = r.find(x => x.key !== 'FTL' && x.trips > 0)
  const out = []
  if (ftl) out.push(L('watch', `Full-truck trips are ${pct(ftl.cost / tc * 100)} of freight spend (${ftl.trips} trips).`))
  if (ftl && ptl && ftl.avgCost > 0) {
    const x = ptl.avgCost / ftl.avgCost
    out.push(L(x >= R.ftlType.gapMult ? 'bad' : 'good', `${ptl.key} trips cost ${rs(ptl.avgCost)} each against ${rs(ftl.avgCost)} for FTL${x >= 1 ? ` (${x.toFixed(1)}x)` : ` (${pct(x * 100, 0)} of an FTL trip)`}.`))
  }
  return cut(out)
}

// rows: [{ lane, vehicle, trips, p10, p90 }] already limited to the selected period and lanes with 5+ trips.
export function ftlSpreadLines(rows) {
  const r = (rows || []).filter(x => x.trips >= R.ftlSpread.minTrips && x.p90 > x.p10 && x.p10 > 0)
  if (!r.length) return []
  const wide = r.filter(x => x.p90 >= x.p10 * R.ftlSpread.wideMult)
  const top = [...r].sort((a, b) => (b.p90 - b.p10) * b.trips - (a.p90 - a.p10) * a.trips)[0]
  const out = [L(top.p90 >= top.p10 * R.ftlSpread.wideMult ? 'bad' : 'watch', `${top.lane} ${top.vehicle === 'Not specified' ? '(vehicle not specified)' : top.vehicle}: ${rs(top.p10)} to ${rs(top.p90)} per trip across ${top.trips} trips (middle 80%).`)]
  out.push(wide.length
    ? L('bad', `${wide.length} of ${r.length} lanes with ${R.ftlSpread.minTrips}+ trips bill their dearer trips at ${R.ftlSpread.wideMult}x or more their cheaper trips: check the rate card.`)
    : L('good', `All ${r.length} lanes with ${R.ftlSpread.minTrips}+ trips are billed within ${R.ftlSpread.wideMult}x between their cheaper and dearer trips.`))
  return cut(out)
}

const titleCase = s => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
export function ftlInvoiceLines(rows) {
  const r = (rows || []).filter(x => Number(x.total_cost) > 0)
  if (!r.length) return []
  const sum = r.reduce((s, x) => s + Number(x.total_cost), 0), big = r.reduce((a, b) => (Number(b.total_cost) > Number(a.total_cost) ? b : a))
  const by = new Map(); for (const x of r) by.set(x.transporter_name, (by.get(x.transporter_name) || 0) + Number(x.total_cost))
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0]
  return cut([
    L('watch', `${r.length} bills listed, ${fmt(sum)} in all.`),
    L('watch', `The largest is ${fmt(Number(big.total_cost))} (${big.transporter_name}, ${big.lane || `${titleCase(big.origin_location)} to ${titleCase(big.destination_location)}`}).`),
    L('watch', `${top[0]} accounts for ${pct(top[1] / sum * 100, 0)} of the value of the bills listed.`),
  ])
}
