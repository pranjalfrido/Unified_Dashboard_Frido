// Order journey view (25 Dec 2026): "journey / timeline / track / kahan hai <order or AWB>" → one chronological timeline, the
// time each step took vs normal for that courier and lane, delays highlighted, and the stuck point + a suggested action on top.
// Pure: the same facts as the card (lib/lookup/card.js) plus the shipment's daily snapshots (o.hist) → { text, waText }.
// Where each step comes from (checked 25 Dec 2026, read-only):
//   order placed, payment mode / status, cancelled  — Sales orders (fact_all_platform_sales_report): the order DATE only (no time);
//       the Shopify order table has the times but is not partitioned (~390 MB a read), so it is not used
//   AWB created / invoiced, pickup, out-for-delivery 1–5, failed-attempt reason, delivered, RTO marked, EDD, destination hub scan
//       — the raw ClickPost feed (latest snapshot)
//   each scan / hub — the raw ClickPost feed keeps one row per AWB per pull (several a day), each with that moment's status,
//       remark, location and scan time; there is no separate scan-history table, so a scan between two pulls can be missing
//   return request / approve / reverse pickup / closed / refund — the ClickPost returns feed; support tickets — Customer Support
//   NOT in the data: order time, payment time, warehouse pick / pack, QC of a return.
// Normal = knowledge/journey-norms.json (scripts/build-journey-norms.mjs: median and 90th percentile per courier × drop state,
// forward shipments of 60 days), falling back to the courier, then to fixed rules.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { clean, num, rs, dl, ds, dt, tkey, daysF, daysBetween, chName, human, plural } from './fmt.js';
import { attention, shipStatus, isDelivered, isRto, eddOf, SOURCE, PROCESSING_DAYS } from './card.js';
import { attempts, returnPending } from './reasons.js';

const here = dirname(fileURLToPath(import.meta.url));
let NORMS = null;
export function norms() {
  if (NORMS) return NORMS;
  try { NORMS = JSON.parse(readFileSync(join(here, '..', '..', 'knowledge', 'journey-norms.json'), 'utf8')); } catch { NORMS = { courier: {}, lane: {} }; }
  return NORMS;
}
export function _setNorms(n) { NORMS = n; }
const titleCase = s => String(s || '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
// the norm for one step: lane (courier × state) → courier → null
export function normFor(courier, state, step) {
  const N = norms();
  const lane = N.lane?.[`${courier}|${titleCase(state)}`], c = N.courier?.[courier];
  const pick = lane && lane[`${step}_p50`] != null ? { ...lane, where: `${courier} → ${titleCase(state)}` } : c && c[`${step}_p50`] != null ? { ...c, where: courier } : null;
  return pick ? { p50: pick[`${step}_p50`], p90: pick[`${step}_p90`], where: pick.where, n: pick.n } : null;
}
const fmtD = d => (d == null ? '—' : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${(Math.round(d * 10) / 10).toString().replace(/\.0$/, '')} day${Math.round(d * 10) / 10 === 1 ? '' : 's'}`);
// one step's time vs normal → { took, vs, slow }
export function vsNormal(took, norm) {
  if (took == null) return null;
  if (!norm) return { took, vs: '', slow: false };
  const slow = norm.p90 != null && took > norm.p90 + 0.05;
  const slower = !slow && took > norm.p50 + 1;
  return { took, slow: slow || slower, vs: ` · normal ${fmtD(norm.p50)} (${norm.where})${slow ? ' — 🔴 slower than 9 in 10 shipments' : slower ? ' — 🟡 slower than usual' : ''}` };
}

// facts → chronological events [{ at (sort key), when (label), text, key }]
export function events(o) {
  const s = o.ship, ev = [];
  const push = (at, text, key = null) => { const k = tkey(at); if (k) ev.push({ at: k, when: dt(at) || ds(at), text, key }); };
  if (o.placed) push(o.placed, `Order placed · ${chName(o.channel)}${clean(o.sub) ? ` (${o.sub})` : ''} · ${[clean(o.pay), clean(o.financial)].filter(Boolean).join(', ') || 'payment not recorded'}${o.lines?.length ? ` · ${rs(o.value)}` : ''}`, 'placed');
  if (o.cancelled) push(o.cancelledAt || o.placed, 'Cancelled', 'cancelled');
  if (s) {
    push(s.created_at, `AWB created / invoiced · ${clean(s.courier_partner) || 'courier'} AWB ${s.awb}${clean(s.from_warehouse) ? ` · from ${s.from_warehouse}` : ''}`, 'awb');
    // each scan (daily snapshots, deduplicated on time + remark); the milestones below come from their own columns
    const seen = new Set();
    for (const h of (o.hist || []).slice().sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
      const k = `${tkey(h.at)}|${clean(h.remark)}`;
      if (!tkey(h.at) || seen.has(k) || !clean(h.remark)) continue; seen.add(k);
      push(h.at, `${clean(h.remark)}${clean(h.loc) ? ` — ${h.loc}` : ''}${/failed|ndr/i.test(String(h.status || '')) ? ' (failed attempt)' : ''}`, 'scan');
    }
    if (!(o.hist || []).length) {
      if (clean(s.pickup_date)) push(s.pickup_date, 'Picked up by the courier', 'pickup');
      if (clean(s.destination_hub_in_scan_time)) push(s.destination_hub_in_scan_time, 'Reached the destination hub', 'dest');
      for (const a of attempts(s, [])) push(a.at, `Out for delivery${a.reason ? ` — failed: ${a.reason}` : ''}`, 'ofd');
      if (clean(s.delivery_date)) push(s.delivery_date, 'Delivered', 'delivered');
      else if (clean(s.latest_remark) && !isRto(s)) push(s.latest_timestamp, `Last scan: ${s.latest_remark}${clean(s.current_location) ? ` — ${s.current_location}` : ''}`, 'scan');
    }
    if (clean(s.rto_mark_date)) push(s.rto_mark_date, `RTO marked${clean(s.rto_awb) ? ` · return AWB ${s.rto_awb}` : ''}`, 'rto');
  }
  for (const r of o.rets || []) {
    push(r.request_created_on || r.created_at, `Return requested · ${[clean(r.return_reason), clean(r.sub_reason)].filter(Boolean).join(' – ') || 'no reason given'}`, 'ret_req');
    if (clean(r.approved_on)) push(r.approved_on, 'Return approved', 'ret_ok');
    if (clean(r.shipment_picked_up_on) || clean(r.pickup_date)) push(r.shipment_picked_up_on || r.pickup_date, `Reverse pickup · ${clean(r.courier_partner) || 'courier'}${clean(r.awb) ? ` AWB ${r.awb}` : ''}`, 'ret_pick');
    if (clean(r.closed_on)) push(r.closed_on, 'Return closed (received)', 'ret_closed');
    if (clean(r.refund_initiated_on)) push(r.refund_initiated_on, 'Refund initiated', 'refund_init');
    if (clean(r.refund_processed_on)) push(r.refund_processed_on, `Refund processed${num(r.refunded_amount) ? ` ${rs(num(r.refunded_amount))}` : ''}${clean(r.refund_method) ? ` (${r.refund_method})` : ''}`, 'refund');
    if (clean(r.exchange_order_id)) push(r.closed_on || r.approved_on || r.created_at, `Replacement order ${r.exchange_order_id}`, 'exchange');
  }
  for (const t of (o.tickets || []).slice(0, 6)) push(t.created, `Support ticket #${t.ticket_id} · ${clean(t.sub_category) || clean(t.disposition) || 'ticket'} · ${clean(t.status) || (t.is_resolved ? 'Resolved' : 'Open')}`, 'ticket');
  return ev.sort((a, b) => a.at.localeCompare(b.at));
}

// steps timed vs normal
export function steps(o) {
  const s = o.ship;
  if (!s) return [];
  const cour = clean(s.courier_partner), st = clean(s.drop_state);
  const k = v => tkey(v);
  const out = [];
  const add = (label, from, to, step, fixed) => { const d = from && to ? daysF(from, to) : null; if (d == null || d < 0) return; const nv = vsNormal(d, normFor(cour, st, step) || fixed); out.push({ label, took: d, ...nv }); };
  if (o.placed && k(s.created_at)) {
    const d = daysBetween(o.placed, String(s.created_at).slice(0, 10));
    const nv = vsNormal(d, normFor(cour, st, 'order_awb') || { p50: 1, p90: PROCESSING_DAYS, where: 'rule' });
    out.push({ label: 'Order → AWB created', took: d, ...nv, vs: nv.vs, days: true });
  }
  add('AWB → pickup', k(s.created_at), k(s.pickup_date), 'awb_pickup');
  const ofd1 = attempts(s, o.hist)[0]?.at || s.out_for_delivery_1st_attempt;
  add('Pickup → first delivery attempt', k(s.pickup_date), k(ofd1), 'pickup_ofd');
  if (clean(s.delivery_date)) add('Pickup → delivered', k(s.pickup_date), k(s.delivery_date), 'pickup_delivered');
  return out;
}

// the stuck point: the attention flags (most urgent first), or where an open shipment is now and for how long
function stuckPoint(o, today, nowKey) {
  const flags = attention(o, today);
  const s = o.ship;
  let now = null;
  if (s && !isDelivered(s) && !isRto(s)) {
    const last = (o.hist || []).map(h => tkey(h.at)).filter(Boolean).sort().at(-1) || tkey(s.latest_timestamp);
    const since = last && nowKey ? daysF(last, nowKey) : null;
    now = `Now: ${human(s.clickpost_unified_status) || 'in transit'}${clean(s.current_location) ? ` at ${s.current_location}` : ''}${last ? `, last scan ${dt(last)}${since != null && since >= 1 ? ` (${fmtD(since)} ago)` : ''}` : ''}`;
  } else if (!s && !o.cancelled && o.placed) now = `Now: not dispatched — no AWB ${plural(daysBetween(o.placed, today), 'day')} after the order`;
  return { flags, now };
}

export const NOT_IN_DATA = 'Not in the data: order and payment time (the Sales table keeps the date only), warehouse pick / pack, return QC; scans come from ClickPost pulls, so one between two pulls can be missing.';

export function journeyCard(o, { today, nowKey }) {
  const s = o.ship;
  const head = o.kind === 'awb' && s ? `**Journey · AWB ${s.awb} · ${shipStatus(s)} · ${clean(s.courier_partner) || 'courier'}**` : `**Journey · Order ${o.id} · ${o.cancelled ? 'Cancelled' : s ? shipStatus(s) : clean(o.orderStatus) || 'Placed'}${s ? ` · ${clean(s.courier_partner) || 'courier'}` : ''}**`;
  const { flags, now } = stuckPoint(o, today, nowKey);
  const top = [...flags.slice(0, 3).map(f => `⚠️ **${f.text}.** Action: ${f.action}.`), ...(now ? [now] : [])];
  if (!flags.length && s && isDelivered(s)) top.unshift('✅ No delays to act on.');
  const ev = events(o);
  const st = steps(o);
  const stepLines = st.map(x => `- ${x.label}: ${x.days ? plural(x.took, 'day') : fmtD(x.took)}${x.vs || ''}`);
  const evLines = ev.map(e => `- ${e.when} — ${e.text}`);
  const full = [head, '', ...top, ...(stepLines.length ? ['', '**Time per step vs normal:**', ...stepLines] : []), '', '**Timeline:**', ...evLines, '', NOT_IN_DATA, '', `${SOURCE}.`];
  // WhatsApp: the stuck point + key milestones (not every scan); "details" sends every scan
  const KEY = new Set(['placed', 'cancelled', 'awb', 'pickup', 'dest', 'ofd', 'delivered', 'rto', 'ret_req', 'ret_pick', 'ret_closed', 'refund', 'exchange']);
  const scans = ev.filter(e => e.key === 'scan');
  const milestone = e => KEY.has(e.key) || (e.key === 'scan' && /pick ?up scan|picked|reached at destination|out for delivery|delivered|failed|undeliver|rto/i.test(e.text));
  const keyEv = ev.filter(milestone);
  const lastScan = scans.at(-1);
  if (lastScan && !keyEv.includes(lastScan) && !(s && isDelivered(s))) keyEv.push(lastScan);
  // ≤ ~900 chars: 2 flags, the slow steps, and the milestones (always the first and the latest; at most 6)
  const waTop = [...flags.slice(0, 2).map(f => `⚠️ **${f.text}.** ${f.action}.`), ...(now ? [now] : []), ...(!flags.length && s && isDelivered(s) ? ['✅ No delays to act on.'] : [])];
  const ms = keyEv.length > 6 ? [keyEv[0], ...keyEv.slice(-5)] : keyEv;
  const wa = [head, '', ...waTop, ...(stepLines.length ? ['', ...stepLines.filter(l => /🔴|🟡/.test(l)).slice(0, 2).map(l => l.replace(/ — 🔴 slower than 9 in 10 shipments/, ' 🔴').replace(/ — 🟡 slower than usual/, ' 🟡'))] : []), '', ...ms.map(e => `- ${e.when} — ${e.text}`),
    ...(ev.length > ms.length ? [`+${ev.length - ms.length} more steps and scans in details`] : []), '', `${SOURCE}.`];
  return { text: full.join('\n').replace(/\n{3,}/g, '\n\n'), waText: wa.join('\n').replace(/\n{3,}/g, '\n\n'), flags };
}
export { returnPending, eddOf };
