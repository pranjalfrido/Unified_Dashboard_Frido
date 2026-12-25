// Logistics answers lead with the single most useful action (item G1, 25 Dec 2026; item 5 of the 24 Dec batch). One plain
// line right under the headline, before the table: the courier that costs the most against the all-courier rate, by size
// of the gap × its shipments, with the best large courier to compare. Couriers under 3% of shipments are left out (a small
// courier's high rate is not the first thing to fix). Nothing worth naming → no line. Pure: reads the snapshot entries only.
import { indianInt } from './format.js';

// direction: 'high' = higher is worse. base 'ship' = the % is of shipments, so gap × shipments is a real count of shipments.
const RULES = {
  rto_pct: { bad: 'high', name: 'RTO', unit: '%', count: 'more RTOs', base: 'ship' },
  z_rto_pct: { bad: 'high', name: 'zero-attempt RTO', unit: '%', count: 'more zero-attempt RTOs', base: 'ship' },
  cancel_pct: { bad: 'high', name: 'cancelled', unit: '%', count: 'more cancelled shipments', base: 'ship' },
  edd_breach_pct: { bad: 'high', name: 'late against the promised date', unit: '%' },
  ndr_pct: { bad: 'high', name: 'NDR (first attempt failed)', unit: '%' },
  // delivered % is left out: month to date it counts parcels still in transit, so a courier with recent volume looks low
  fasr_pct: { bad: 'low', name: 'first-attempt success', unit: '%' },
  rasr_pct: { bad: 'low', name: 're-attempt success', unit: '%' },
  ndr_resolved_pct: { bad: 'low', name: 'NDR resolved', unit: '%' },
  s2d_days: { bad: 'high', name: 'shipped-to-delivered', unit: 'd' },
  o2d_days: { bad: 'high', name: 'order-to-delivered', unit: 'd' },
  processing_days: { bad: 'high', name: 'processing (order to AWB)', unit: 'd' },
  pickup_days: { bad: 'high', name: 'pickup (AWB to pickup)', unit: 'd' },
  rto_tat_days: { bad: 'high', name: 'RTO return time', unit: 'd' },
};
export const ACTION_METRICS = new Set(Object.keys(RULES));
const MIN_SHARE = 0.03;
// SDD / NDD are not a substitute for standard shipping: the courier to compare with is of the same service type
const service = name => (/\b(?:[SN]DD|same[- ]day|next[- ]day)\b/i.test(name) ? 'express' : 'standard');
const fmt = (v, unit) => (unit === '%' ? `${(+v).toFixed(2)}%` : `${(+v).toFixed(2)} days`);
const gapMin = unit => (unit === '%' ? 0.3 : 0.1);

// [courier, value, shipments] rows: the entry's own courier table, else the per-courier entries of the same range
export function courierRows(snap, metric, entry) {
  if (entry?.rowHead?.[0] === 'Courier' && entry.rows?.length) return entry.rows.filter(r => Number.isFinite(+r[1]) && +r[2] > 0).map(r => [r[0], +r[1], +r[2]]);
  const tail = `|${entry.start}..${entry.end}`, out = [];
  for (const [k, e] of Object.entries(snap?.entries || {})) {
    if (!k.startsWith(`${metric}|courier:`) || !k.endsWith(tail) || !Number.isFinite(+e?.v)) continue;
    const sc = k.split('|')[1], n = snap.entries[`shipments|${sc}${tail}`]?.v;
    if (+n > 0) out.push([e.label?.split(' · ')[0] || e.courier || sc.slice(8), +e.v, +n]);
  }
  return out;
}

// { line, courier, impact } or null. scope: 'forward' / 'all' (all couriers) or 'courier:<id>'.
export function logisticsAction({ snap, metric, scope, entry }) {
  const rule = RULES[metric];
  if (!rule || !entry?.start || !Number.isFinite(+entry.v)) return null;
  const worse = (v, ref) => (rule.bad === 'high' ? v - ref : ref - v);
  if (String(scope).startsWith('courier:')) {
    // one courier: only when it is clearly worse than all couriers together
    const all = snap?.entries?.[`${metric}|forward|${entry.start}..${entry.end}`];
    const n = snap?.entries?.[`shipments|${scope}|${entry.start}..${entry.end}`]?.v;
    if (!all || !Number.isFinite(+all.v)) return null;
    const gap = worse(+entry.v, +all.v);
    if (gap < gapMin(rule.unit) || gap < Math.abs(+all.v) * 0.1) return null;
    const cnt = rule.base === 'ship' && n ? `, about ${indianInt(Math.round(gap * n / 100))} ${rule.count} than at the all-courier rate` : '';
    // the answer already says "On N shipments." on its next line
    return { line: `Worse than all couriers: ${rule.name} ${fmt(entry.v, rule.unit)} vs ${fmt(all.v, rule.unit)}${cnt} — raise it with the courier or move volume.`, courier: scope };
  }
  const rows = courierRows(snap, metric, entry);
  const total = rows.reduce((s, r) => s + r[2], 0);
  if (rows.length < 2 || !total) return null;
  // a rate of exactly 0 is a courier with no data for this metric (no promise dates, no attempts), not the best one
  const big = rows.filter(r => r[2] / total >= MIN_SHARE && r[1] !== 0);
  const cand = big.map(r => ({ r, gap: worse(r[1], +entry.v), impact: worse(r[1], +entry.v) * r[2] }))
    .filter(x => x.gap >= gapMin(rule.unit) && x.gap >= Math.abs(+entry.v) * 0.1)
    .sort((a, b) => b.impact - a.impact);
  if (!cand.length) return null;
  const { r: [name, v, n], gap } = cand[0];
  const best = big.filter(r => r[0] !== name && service(r[0]) === service(name) && worse(r[1], +entry.v) < 0).sort((a, b) => worse(a[1], 0) - worse(b[1], 0))[0];
  const cnt = rule.base === 'ship' ? `, about ${indianInt(Math.round(gap * n / 100))} ${rule.count} than at the all-courier rate` : '';
  const alt = best ? ` Best large courier: ${best[0]} at ${fmt(best[1], rule.unit)}.` : '';
  return { line: `**Fix first: ${name}** — ${rule.name} ${fmt(v, rule.unit)} vs ${fmt(entry.v, rule.unit)} for all couriers on ${indianInt(n)} shipments${cnt}.${alt}`, courier: name, impact: cand[0].impact };
}
