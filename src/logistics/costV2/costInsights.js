import { COST_RULES as R } from './costInsightRules.js'
import { fmt } from '../../utils.js'

const pct = (v, d = 1) => `${Number(v).toFixed(d)}%`
const rs = (v, d = 0) => '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
const cut = list => list.slice(0, R.maxLines)
// kind: good = green dot, bad = red dot, watch = gold dot. Lines are { kind, text }.
const L = (kind, text) => ({ kind, text })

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
  if (rev) out.push(L('watch', `On the ${rev.slab} kg slab a return leg costs ${rs(rev.revAvg)} against ${rs(rev.fwdAvg)} forward.`))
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
  if (up) out.push(L('bad', `${up.courier} cost per kg is up ${pct(up.drift)} since its first month (${rs(up.first, 2)} to ${rs(up.last, 2)}).`))
  if (dn) out.push(L('good', `${dn.courier} cost per kg is down ${pct(Math.abs(dn.drift))} since its first month.`))
  if (!up && !dn) out.push(L('good', `No courier's cost per kg has moved ${R.drift.watchPct}% or more since its first month.`))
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
  if (gap >= R.lfl.gapPct) return [L('watch', `On the same cell ${lo.courier} costs ${rs(lo.avgCost, 2)} per parcel and ${hi.courier} ${rs(hi.avgCost, 2)}: ${pct(gap)} apart.`)]
  return [L('good', `Couriers are within ${R.lfl.gapPct}% of each other on the same cell (${pct(gap)} apart).`)]
}

export function overviewLines(o, change) {
  if (!o || !o.total) return []
  const out = [], parts = [['B2C courier', o.b2cCost], ['FTL/PTL freight', o.b2bCost], ['3PL warehousing', o.tplCost]].sort((a, b) => b[1] - a[1])
  out.push(L('watch', `${parts[0][0]} is ${pct(parts[0][1] / o.total * 100)} of total logistics cost (${fmt(parts[0][1])}).`))
  // change = { pct, prev } is the same figure the headline shows, so the two can never disagree.
  if (change && change.pct != null) out.push(L(change.pct <= 0 ? 'good' : 'bad', `Total cost is ${change.pct <= 0 ? 'down' : 'up'} ${pct(Math.abs(change.pct))} on ${change.prev}.`))
  if (o.logisticsPct != null) out.push(L('watch', `Logistics cost is ${pct(o.logisticsPct, 2)} of shipment value.`))
  return cut(out)
}

export function freightLines(head, transRows, sole) {
  const out = [], top = transRows?.[0]
  if (top && top.share >= R.freight.topShareWatch * 100) out.push(L('bad', `${top.key} carries ${pct(top.share)} of freight spend.`))
  if (head && head.top3Pct >= R.freight.top3LaneWatch * 100) out.push(L('watch', `Three lanes carry ${pct(head.top3Pct)} of freight spend.`))
  if (sole && sole.pct > 0) out.push(L('watch', `${pct(sole.pct)} of spend sits on lanes with a single carrier.`))
  if (head && head.momPct != null) out.push(L(head.momPct <= 0 ? 'good' : 'bad', `Freight spend is ${head.momPct <= 0 ? 'down' : 'up'} ${pct(Math.abs(head.momPct))} on the previous month.`))
  return cut(out)
}

export function tplLines(t, partners) {
  if (!t || !(t.cost > 0)) return []
  const out = []
  if (t.rental_fee / t.cost >= R.tpl.rentalShareWatch) out.push(L('watch', `Fixed rental is ${pct(t.rental_fee / t.cost * 100)} of the bill; it does not move with volume.`))
  const rated = (partners || []).filter(p => p.shipments > 0)
  if (rated.length > 1) {
    const r = rated.map(p => ({ k: p.key, v: p.cost / p.shipments })).sort((a, b) => a.v - b.v)
    out.push(L('good', `${r[0].k} is the cheapest per unit at ${rs(r[0].v, 1)}; ${r[r.length - 1].k} the dearest at ${rs(r[r.length - 1].v, 1)}.`))
  }
  return cut(out)
}
