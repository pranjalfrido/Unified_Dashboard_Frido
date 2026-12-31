// Escalation finder (NAVAI_ESCALATION=1): candidate facts + match score. Pure: rows in, candidates out.
//
// A candidate = one D2C order (the base order id; exchange orders "#MF…_EX…" are attached to it). Its facts come from:
//   ret    the ClickPost returns feed row(s): exchange or return (no refund mode requested = exchange: 27,461 of 27,461 checked
//          against Clickpost_Returns_Exchange_Report.Return_Type, 31 Dec 2026), reverse AWB, courier, reason, request day
//   lines  the Sales order lines (product, SKU, value, payment, forward status) + its exchange orders
//   track  every ClickPost pull of its AWBs: reverse pickup attempts + reasons (reason columns, else the scan remarks), forward
//          delivery attempts, latest status
//   tix    Freshdesk tickets by order id / phone / AWB
// Score (0–1) = weighted share over the clues the complaint gave (a clue the complaint does not mention is left out of both
// sides, so "Ashish Kumar" alone is judged on the name, dates and tickets): name .35, partial id .25, product .15, courier .15,
// date .15, issue .10, tickets .10, city .10, payment .05.
import { clean, num, ds, dt, tkey, daysBetween } from '../lookup/fmt.js';
import { familyOf, COURIERS } from './clues.js';

export const STRONG = 0.75;     // "strong match"
export const WEAK = 0.55;       // below: "no strong match"
export const baseId = id => { const s = String(id || '').trim().toUpperCase(); const m = /^#?((?:MF|FM)\d+)/.exec(s); return m ? `#${m[1]}` : null; };
export const bare = id => String(id || '').replace(/^#/, '');
export const phone10 = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : null; };
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const iso = v => tkey(v)?.slice(0, 10) || null;
// no refund mode requested = an exchange (31 Dec 2026: 27,461 of 27,461 such rows are Return_Type 'Exchange' in the report)
export const kindOf = r => (r ? (clean(r.exchange_order_id) || !clean(r.requested_refund_mode) ? 'Exchange' : 'Return') : null);

// ── reverse pickup from the ClickPost pulls of one reverse AWB ──
const PICKED_ST = /picked|intransit|in transit|origincity|destinationcity|outfordelivery|out for delivery|^delivered$|rto|shipped/i;
const FAIL_REMARK = /pick ?-?up.{0,40}(?:fail|cancel|reschedul|not done|attempt|unsuccess|denied|refus|postpon)|not (?:available|reachable|contactable|responding|at home)|unreachable|no response|customer (?:not|refused|denied|cancel|asked|wants|request)|refus|door ?lock|premises closed|address (?:not|incomplete|wrong|issue)|incomplete address|wrong address|otp|reschedul|denied|not ready|mismatch|item not|out of (?:area|pickup|delivery area)|contact(?:ed)? customer|cancelled by|future pickup|ndr|qc fail/i;
export function pullsOf(track, awb) {
  const A = String(awb || '').toUpperCase();
  return (track || []).filter(r => String(r.awb || '').toUpperCase() === A)
    .sort((a, b) => `${a.data_date}|${tkey(a.latest_timestamp) || ''}`.localeCompare(`${b.data_date}|${tkey(b.latest_timestamp) || ''}`));
}
export function reversePickup(pulls, ret = null) {
  const last = pulls.at(-1) || null;
  const att = [];
  for (const r of pulls) for (const k of ['out_for_pickup_1st_attempt', 'out_for_pickup_2nd_attempt', 'out_for_pickup_3rd_attempt']) { const v = clean(r[k]); if (v && !att.includes(v)) att.push(v); }
  att.sort((a, b) => String(tkey(a)).localeCompare(String(tkey(b))));
  const count = Math.max(att.length, ...pulls.map(r => num(r.out_for_pickup_attempts) || 0), 0);
  // 1. the courier's reason columns
  const reasons = [];
  const addR = (why, rem, at, src) => { const w = [clean(why), clean(rem)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' — '); if (w && !reasons.some(x => x.text === w)) reasons.push({ text: w, at: clean(at), src }); };
  for (const r of pulls) { addR(r.reason_for_first_failed_pickup, r.remark_of_first_failed_pickup, r.time_stamp_of_first_failed_pickup, 'reason'); addR(r.reason_for_last_failed_pickup, r.remark_of_last_pickup, r.time_stamp_of_last_failed_pickup, 'reason'); }
  // 2. empty (Shadowfax reverse, Dec 2026): the raw scan remarks of the pulls, as done for RTO reasons (lib/lookup/reasons.js)
  if (!reasons.length) {
    // the same remark on several days = one reason with its days ("Customer not reachable" 22 Dec, 23 Dec)
    for (const r of pulls) {
      const rem = clean(r.latest_remark);
      if (!rem || !FAIL_REMARK.test(rem)) continue;
      const day = ds(r.latest_timestamp);
      const hit = reasons.find(x => x.text.toLowerCase() === rem.toLowerCase());
      if (hit) { if (day && !hit.days.includes(day)) hit.days.push(day); continue; }
      reasons.push({ text: rem, at: clean(r.latest_timestamp), src: 'scan', days: day ? [day] : [] });
    }
  }
  const pickedAt = clean(last?.pickup_date) || clean(ret?.shipment_picked_up_on) || null;
  const picked = !!pickedAt || PICKED_ST.test(String(last?.st || '').replace(/\s+/g, '')) || /picked|received at|in transit|bagged/i.test(String(last?.latest_remark || '')) && !/item new/i.test(String(last?.latest_remark || ''));
  const backAtWh = /^delivered$/i.test(String(last?.st || '')) || /return to origin delivered|delivered at .*(?:dc|warehouse|fc)/i.test(String(last?.latest_remark || ''));
  return { count, attempts: att, reasons: reasons.slice(0, 4), picked, pickedAt, backAtWh, status: clean(last?.st), remark: clean(last?.latest_remark), at: clean(last?.latest_timestamp), courier: clean(last?.courier_partner) };
}
// forward delivery from the pulls of one forward AWB
export function forwardDelivery(pulls) {
  const last = pulls.at(-1) || null;
  if (!last) return null;
  const att = [];
  for (const r of pulls) for (const k of ['out_for_delivery_1st_attempt', 'out_for_delivery_2nd_attempt', 'out_for_delivery_3rd_attempt']) { const v = clean(r[k]); if (v && !att.includes(v)) att.push(v); }
  const failed = clean(last.reason_for_last_failed_delivery);
  return { status: clean(last.st), delivered: clean(last.delivery_date), attempts: Math.max(att.length, num(last.out_for_delivery_attempts) || 0), failed: failed ? [failed, clean(last.remark_of_last_failed_delivery)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' — ') : null, edd: clean(last.expected_date_of_delivery_max), remark: clean(last.latest_remark), rto: clean(last.rto_mark_date), courier: clean(last.courier_partner) };
}

// ── assemble one candidate's facts ──
const SHIPPED = /intransit|in transit|delivered|picked|outfordelivery|out for delivery|shipped|dispatched|origincity|destinationcity/i;
export function facts(c, { lines = [], track = [], tix = [], today = istToday() } = {}) {
  const base = c.id;
  const own = lines.filter(l => baseId(l.OrderId) === base && !/_EX/i.test(l.OrderId));
  const ex = lines.filter(l => baseId(l.OrderId) === base && /_EX/i.test(l.OrderId));
  const exIds = [...new Set([...ex.map(l => l.OrderId), ...c.ret.map(r => clean(r.exchange_order_id)).filter(Boolean)])];
  const exShipped = ex.some(l => clean(l.Dispatch_Date) || SHIPPED.test(String(l.Clickpost_Status || '').replace(/\s+/g, '')));
  const ret = c.ret.slice().sort((a, b) => String(b.request_created_on || b.day).localeCompare(String(a.request_created_on || a.day)))[0] || null;
  const kind = kindOf(ret);
  const rev = ret?.awb ? reversePickup(pullsOf(track, ret.awb), ret) : null;
  const fwdAwb = c.fwdAwbs[0]?.awb || clean(ret?.forward_awb) || null;
  const fwd = fwdAwb ? forwardDelivery(pullsOf(track, fwdAwb)) : null;
  const reqDay = ret ? iso(ret.request_created_on) || iso(ret.created_at) || ret.day : null;
  const orderDay = own[0]?.OrderDate ? String(own[0].OrderDate).slice(0, 10) : c.orderDay || null;
  const value = own.reduce((s, l) => s + (num(l.SellingPrice_Inc_GST) || 0), 0);
  const phones = [...c.phones, ...pullsForOrder(track, c).map(r => r.ph)].map(phone10).filter(Boolean);
  const city = clean(c.city) || clean(own[0]?.City) || clean(pullsForOrder(track, c).at(-1)?.city) || null;
  const oids = [bare(base), ...exIds.map(bare)];
  const awbs = [ret?.awb, fwdAwb, ...c.fwdAwbs.map(a => a.awb)].filter(Boolean).map(a => String(a).toUpperCase());
  const myTix = (tix || []).filter(t => oids.some(o => o && String(t.oid || '').includes(o)) || (t.p && phones.includes(t.p)) || (t.awb && awbs.includes(t.awb)))
    .filter((t, i, a) => a.findIndex(x => x.id === t.id) === i)
    .sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const start = reqDay || orderDay;
  // picked up: days from request to pickup (unknown pickup day → not shown); not picked: days so far
  const end = rev?.pickedAt ? iso(rev.pickedAt) : rev?.picked ? null : today;
  return {
    id: base, kind, ret, rev, fwd, own, exIds, exShipped, reqDay, orderDay, value, phones: [...new Set(phones)], city,
    payment: clean(own[0]?.payment_type) || clean(ret?.order_type) || clean(pullsForOrder(track, c).at(-1)?.payment_mode) || null,
    subChannel: clean(own[0]?.SubChannel) || (/^#FM/.test(base) ? 'Mobility' : 'MyFrido'),
    forwardStatus: clean(own[0]?.Clickpost_Status) || fwd?.status || null, delivered: clean(own[0]?.Delivered_Date) || fwd?.delivered || clean(ret?.forward_order_delivered_date) || null,
    orderStatus: clean(own[0]?.Order_Status), tix: myTix, pendingDays: start && end ? Math.max(0, daysBetween(start, end)) : null,
    nameSim: c.nameSim, nameHow: c.nameHow, sources: [...c.sources],
  };
}
function pullsForOrder(track, c) { return (track || []).filter(r => baseId(r.order_id) === c.id); }

// ── score ──
export function score(f, clues, today = istToday()) {
  const parts = [];   // [weight, value, why, key]
  const add = (w, v, why, key) => parts.push([w, Math.max(0, Math.min(1, v)), why, key]);
  add(0.35, f.nameSim || 0, f.nameHow || 'name');
  if (clues.partialId) { const p = String(clues.partialId).toUpperCase(); add(0.25, f.id.includes(p) || bare(f.id).endsWith(p) ? 1 : 0, f.id.includes(p) || bare(f.id).endsWith(p) ? `order id has ${p}` : 'order id differs'); }
  if (clues.product) {
    const fam = familyOf(clues.product.key);
    const texts = [...f.own.map(l => l.SubCategory), ...f.own.map(l => l.masterskucode), f.ret?.item_description, f.ret?.return_sku];
    const hit = fam && texts.some(x => fam.sub.test(String(x || '')) || (clues.product.key === 'posture' && /OPP?C/i.test(String(x || ''))));
    add(0.15, hit ? 1 : 0, hit ? clues.product.label : 'different product');
  }
  if (clues.courier) {
    const cou = COURIERS.find(c => c.key === clues.courier.key);
    const names = [f.ret?.courier_partner, f.rev?.courier, f.fwd?.courier];
    const hit = cou && names.some(n => cou.re.test(String(n || '')));
    add(0.15, hit ? 1 : 0, hit ? clues.courier.label : 'different courier');
  }
  const w = clues.window || {};
  if (w.issueFrom) {
    const ev = [[f.reqDay, `${(f.kind || 'request').toLowerCase()} raised`], [f.orderDay, 'ordered'], [iso(f.delivered), 'delivered'],
      ...(f.rev?.attempts || []).map(a => [iso(a), 'pickup attempt'])].filter(e => e[0]);
    const hit = ev.find(([d]) => d >= w.issueFrom && d <= w.issueTo);
    const near = ev.find(([d]) => d >= addD(w.issueFrom, -4) && d <= addD(w.issueTo, 4));
    add(0.15, hit ? 1 : near ? 0.5 : 0, hit ? `${hit[1]} ${ds(hit[0])} (in the window)` : near ? `${near[1]} ${ds(near[0])} (close to the window)` : 'dates outside the window');
  }
  if (clues.issue?.length) {
    const want = new Set(clues.issue);
    let v = 0; let why = 'issue differs';
    if ((want.has('exchange') && f.kind === 'Exchange') || (want.has('return') && f.kind === 'Return') || (want.has('refund') && f.kind === 'Return')) { v = 1; why = f.kind.toLowerCase(); }
    else if (want.has('pickup') && f.rev && (!f.rev.picked || f.rev.count >= 2)) { v = 1; why = 'reverse pickup issue'; }
    else if ((want.has('exchange') || want.has('return') || want.has('pickup') || want.has('refund')) && f.kind) { v = 0.6; why = f.kind.toLowerCase(); }
    else if (want.has('delivery') && f.forwardStatus && !/^delivered$/i.test(f.forwardStatus) && !f.delivered) { v = 1; why = 'not delivered'; }
    else if ((want.has('damage') || want.has('wrong_item')) && (/damag|defect|broken|incorrect|wrong|different/i.test(String(f.ret?.return_reason || '') + String(f.ret?.sub_reason || '')))) { v = 1; why = 'return reason matches'; }
    else if ((want.has('damage') || want.has('wrong_item')) && f.delivered) { v = 0.5; why = 'delivered'; }
    if (want.has('pickup') && v === 1 && why !== 'reverse pickup issue' && f.rev && f.rev.count >= 2) why += ' · several pickup attempts';
    add(0.1, v, why, 'issue');
  }
  {
    const from = w.issueFrom ? addD(w.issueFrom, -3) : w.from;
    const n = f.tix.filter(t => !from || String(t.created || '').slice(0, 10) >= from).length;
    add(0.1, n >= 2 ? 1 : n === 1 ? 0.6 : 0, n ? `${n} ticket${n === 1 ? '' : 's'}${w.issueFrom ? ' around the issue' : ''}` : 'no tickets');
  }
  if (clues.city) { const hit = String(f.city || '').toLowerCase().includes(clues.city.toLowerCase().replace(/^new /, '')); add(0.1, hit ? 1 : 0, hit ? f.city : 'different city'); }
  if (clues.payment) { const hit = String(f.payment || '').toLowerCase().startsWith(clues.payment.toLowerCase().slice(0, 3)); add(0.05, hit ? 1 : 0, hit ? clues.payment : 'different payment'); }
  const tw = parts.reduce((s, p) => s + p[0], 0);
  const s = tw ? parts.reduce((s2, p) => s2 + p[0] * p[1], 0) / tw : 0;
  // a candidate whose name does not match is never a strong match, whatever else fits
  let capped = (f.nameSim || 0) < 0.5 ? Math.min(s, WEAK - 0.01) : s;
  // the complaint names an issue this order does not have (e.g. "not delivered" but it was delivered): never a strong match
  if (parts.some(p => p[3] === 'issue' && p[1] === 0)) capped = Math.min(capped, STRONG - 0.01);
  return { score: Math.round(capped * 100) / 100, why: parts.filter(p => p[1] >= 0.5).sort((a, b) => b[0] - a[0]).map(p => p[2]), against: parts.filter(p => p[1] < 0.5).map(p => p[2]) };
}
const addD = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export { dt };
