// Order / AWB card standard, return + RTO reasons, order journey (25 Dec 2026) on SYNTHETIC fixtures (made-up ids, phones
// 900000xxxx). Golden cases: the live #MF0224230118 miss (stand-in #MF0224230999: delivered after a 10-day processing delay,
// two pulls on the same day, raw "Refund: false", weight 161 shown as kg) + delivered, RTO, cancelled, CIR with reason,
// marketplace return without reason, Amazon return, and four journeys (stuck in transit, delivered, RTO with attempts,
// returned with refund). No BigQuery.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { orderCard, attention, mismatch, paymentWords, PROCESSING_DAYS } from '../lib/lookup/card.js';
import { journeyCard, events, steps, normFor, _setNorms, vsNormal } from '../lib/lookup/journey.js';
import { returnLines, rtoLines, attempts, marketplaceLines, reasonNotShared, noReasonChannel, returnPending, QC_NOTE } from '../lib/lookup/reasons.js';
import { weightLabel, clean, codeWords, day } from '../lib/lookup/fmt.js';
import { wantsJourney, detectLookup } from '../lib/lookup/detect.js';
import { lookupAnswer, _resetLookups } from '../lib/lookup/index.js';
import { _setAnchors } from '../lib/lookup/anchors.js';
import { SQL } from '../lib/lookup/queries.js';
import { toWhatsApp } from '../lib/waFormat.js';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SHOW = process.argv.includes('--show');
const show = (t, x) => { if (SHOW) console.log(`\n### ${t}\n${x}`); };
const WA_MAX = 960;   // ≤ ~900 chars of answer + the Navigator link / "details" line
const wa = md => toWhatsApp(md, { baseUrl: 'https://nav.test', detailsHint: true }).text;
const noPII = (t, m) => ok(!/9000000047|9000000011|buyer@example/.test(String(t)), `${m}: full phone / email must never appear`);
const TODAY = '2026-12-25';
_setNorms({ courier: { Bluedart: { n: 1000, order_awb_p50: 1, order_awb_p90: 2, awb_pickup_p50: 0.4, awb_pickup_p90: 1.2, pickup_ofd_p50: 2.8, pickup_ofd_p90: 4.8, pickup_delivered_p50: 3, pickup_delivered_p90: 5.1 } },
  lane: { 'Bluedart|Karnataka': { n: 500, order_awb_p50: 1, order_awb_p90: 2, awb_pickup_p50: 0.4, awb_pickup_p90: 1.2, pickup_ofd_p50: 2.8, pickup_ofd_p90: 4.8, pickup_delivered_p50: 3, pickup_delivered_p90: 5.1 } } });

// ── fixtures ──
const tickets10 = Array.from({ length: 10 }, (_, i) => ({ ticket_id: String(779970 + i), source: 'Phone', status: 'Closed', sub_category: i % 2 ? 'Where is my order?' : 'Incomplete conversation', created: `2026-12-${String(18 + (i % 2)).padStart(2, '0')} 10:4${i}:00`, is_resolved: true }));
const shipMF = { awb: '77300000441', order_id: '#MF0224230999', courier_partner: 'Bluedart', clickpost_unified_status: 'Delivered', created_at: '2026-12-19 11:23:00', pickup_date: '2026-12-20 16:06:00',
  destination_hub_in_scan_time: '2026-12-22 07:29:00', delivery_date: '2026-12-22 08:32:00', expected_delivery_date_by_courier_partner: '2026-12-23', out_for_delivery_attempts: '1', out_for_delivery_1st_attempt: '2026-12-22 08:15:00',
  shipment_weight: '161', invoice_number: 'HEXTEST0001', drop_city: 'Testnagar', drop_pincode: '584000', drop_state: 'Karnataka', drop_phone: '+919000000047', latest_timestamp: '2026-12-22 08:32:00', latest_remark: 'SHIPMENT DELIVERED', current_location: 'TESTNAGAR' };
const histMF = [
  { status: 'Awb Registered', at: '1970-01-01 00:00:00', remark: 'Awb Registered In System' },
  { status: 'OrderPlaced', at: '2026-12-19 16:53:00', remark: 'Online shipment booked', loc: 'HOSKOTE' },
  { status: 'PickedUp', at: '2026-12-20 16:06:00', remark: 'PICK UP SCAN ON FIELD', loc: 'TEST CPU' },
  { status: 'InTransit', at: '2026-12-20 23:08:00', remark: 'SHIPMENT INSCAN', loc: 'DEVANAHALLI CPU' },
  { status: 'InTransit', at: '2026-12-22 07:29:00', remark: 'SHIPMENT INSCAN Reached At Destination', loc: 'TESTNAGAR' },
  { status: 'Delivered', at: '2026-12-22 08:32:00', remark: 'SHIPMENT DELIVERED', loc: 'TESTNAGAR' },
];
const base = over => ({ kind: 'order', id: '#MF0224230999', channel: 'Shopify', sub: 'MyFrido', placed: '2026-12-09', pay: 'Prepaid', financial: 'paid', refunded: false, value: 999, units: 1, orderStatus: 'Delivered', ucStatus: 'DELIVERED', factDelivered: '2026-12-22 08:32:00',
  cancelled: false, lines: [{ sku: 'FR-TEST-KNEE-XXL', product: 'Test Knee Cap', qty: 1, price: 999 }], exchanges: [], customer: { city: 'Testnagar', pin: '584000', phone: '+919000000047', orders: 1, first: '2026-12-09' },
  ship: { ...shipMF }, hist: histMF, rets: [], mkt: [], cn: [], freight: null, tickets: tickets10, ...over });

// ── A. the golden order (#MF0224230118 stand-in) ──
{
  const o = base();
  const c = orderCard(o, { today: TODAY });
  show('A golden card', c.text); show('A golden WA', wa(c.waText));
  ok(c.head === '**Order #MF0224230999 · Delivered 22 Dec · Bluedart AWB …0441**', `A headline: ${c.head}`);
  ok(c.flags[0]?.key === 'processing' && /AWB created 10 days after the order \(9 Dec → 19 Dec; normal ≤ 2 days\)/.test(c.text), `A processing delay flagged first (order → AWB 10 days): ${c.flags.map(f => f.key)}`);
  ok(c.flags.some(f => f.key === 'tickets') && /10\+ support tickets from this customer \(all closed\)/.test(c.text), 'A ≥3 tickets flagged');
  ok(!c.flags.some(f => f.key === 'mismatch'), 'A ClickPost and Unicommerce agree (delivered): no mismatch');
  ok(/Prepaid, paid, no refund/.test(c.text) && !/\bfalse\b|\btrue\b/i.test(c.text), 'A no raw booleans ("Refund: false" → "no refund")');
  ok(/weight 161 g/.test(c.text) && !/161 kg/.test(c.text), 'A weight in grams');
  ok(/Delivered 22 Dec 08:32 \(EDD 23 Dec: on time\)/.test(c.text) && /Out for delivery once — 22 Dec 08:15/.test(c.text), 'A delivered with time, EDD on time, one OFD run (not "1 failed attempt")');
  // section order: attention → order → items → shipment → customer → tickets → source
  const at = re => c.text.search(re);
  const order = [/Needs attention/, /\*\*Order:\*\*/, /\*\*Items:\*\*/, /\*\*Shipment:\*\*/, /\*\*Customer:\*\*/, /\*\*Support tickets/, /^Source:/m].map(at);
  ok(order.every(i => i >= 0) && order.every((v, i) => !i || v > order[i - 1]), `A sections in the standard order (${order})`);
  ok(/\*\*Customer:\*\* phone …0047 · Testnagar 584000 · new customer/.test(c.text), 'A customer masked + city/pincode + new vs repeat');
  const w = wa(c.waText);
  ok(w.length <= WA_MAX && /Order:\*? placed 9 Dec/.test(w) && /FR-TEST-KNEE-XXL/.test(w) && /Shipment:\*? Bluedart/.test(w), `A WhatsApp = sections 1–4 within ~900 chars (${w.length})`);
  ok(!/Customer:|Support tickets \(this/.test(w) && /Reply 'details' for the full answer/.test(w), 'A WhatsApp leaves customer + tickets to "details" and says so');
  noPII(c.text, 'A card'); noPII(w, 'A WhatsApp');
}
// ── A2. status mismatch between sources (ClickPost in transit, Unicommerce delivered) ──
{
  const o = base({ ship: { ...shipMF, clickpost_unified_status: 'InTransit', delivery_date: null, out_for_delivery_attempts: '0', out_for_delivery_1st_attempt: null, latest_timestamp: '2026-12-22 07:29:00', latest_remark: 'SHIPMENT INSCAN Reached At Destination' }, hist: histMF.slice(0, 5), tickets: [] });
  const m = mismatch(o);
  ok(m && /ClickPost: In transit \(last update 22 Dec 07:29\) vs Unicommerce: DELIVERED \(delivered 22 Dec 08:32\); Unicommerce is newer/.test(m.text) && /Verify delivery with Bluedart \(AWB 77300000441\)/.test(m.action), `A2 mismatch: both statuses, which is newer, verify with courier: ${m?.text}`);
  const c = orderCard(o, { today: TODAY });
  ok(c.flags[0].key === 'mismatch', 'A2 the mismatch leads the attention list');
  ok(c.flags.some(f => f.key === 'stuck_dest') && c.flags.some(f => f.key === 'past_edd'), `A2 stuck at destination + past EDD also caught (${c.flags.map(f => f.key)})`);
  const o2 = base({ ship: { ...shipMF }, ucStatus: 'RETURNED', tickets: [] });
  ok(/ClickPost: Delivered/.test(mismatch(o2)?.text || '') && /Unicommerce: RETURNED/.test(mismatch(o2)?.text || ''), 'A2 delivered in ClickPost but returned in Unicommerce is a mismatch too');
}
// ── A3. delivered, nothing to act on → no attention section ──
{
  const o = base({ placed: '2026-12-18', ship: { ...shipMF }, tickets: [tickets10[0]] });
  const c = orderCard(o, { today: TODAY });
  ok(!c.flags.length && !/Needs attention/.test(c.text), `A3 a clean delivered order has no "Needs attention" section (${c.flags.map(f => f.key)})`);
}
// ── A4. RTO with NDR attempts (reason from attempts, count + dates, received back) ──
{
  const ship = { ...shipMF, awb: '77300000555', clickpost_unified_status: 'RTO-Delivered', delivery_date: null, rto_mark_date: '2026-12-16 10:00:00', rto_awb: '82300000001', out_for_delivery_attempts: '2', out_for_delivery_1st_attempt: '2026-12-13 10:00:00', out_for_delivery_2nd_attempt: '2026-12-14 11:00:00', reason_for_last_failed_delivery: 'Customer unavailable', time_stamp_of_last_failed_delivery: '2026-12-14 15:00:00', created_at: '2026-12-10 10:00:00', pickup_date: '2026-12-10 18:00:00' };
  const hist = [{ status: 'FailedDelivery', at: '2026-12-13 14:00:00', remark: 'Consignee refused delivery' }, { status: 'FailedDelivery', at: '2026-12-14 15:00:00', remark: 'Customer unavailable' }, { status: 'RTO-Marked', at: '2026-12-16 10:00:00', remark: 'RTO (CONSIGNEE NOT AVAILABLE)' }, { status: 'RTO-Delivered', at: '2026-12-19 18:00:00', remark: 'SHIPMENT DELIVERED' }];
  const o = base({ placed: '2026-12-09', pay: 'COD', financial: 'pending', ship, hist, orderStatus: 'RTO', ucStatus: 'RETURNED', factDelivered: null, tickets: [] });
  const c = orderCard(o, { today: TODAY });
  show('A4 RTO', c.text);
  ok(c.head === '**Order #MF0224230999 · RTO 16 Dec (back at warehouse) · Bluedart AWB …0555**', `A4 headline: ${c.head}`);
  ok(/RTO marked 16 Dec 2026 · reason: Customer unavailable/.test(c.text), 'A4 RTO reason from the last failed attempt');
  ok(/Delivery attempts: 2 — 13 Dec 10:00 \(Consignee refused delivery\); 14 Dec 11:00 \(Customer unavailable\)/.test(c.text), 'A4 each attempt with its own reason (from the pulls)');
  ok(/Received back at the warehouse 19 Dec 18:00 \(ClickPost RTO delivered\) · return AWB 82300000001/.test(c.text), 'A4 received back at the warehouse with time');
  ok(c.flags.some(f => f.key === 'rto_back') && !c.flags.some(f => f.key === 'ndr'), 'A4 attention: RTO back (not an open NDR)');
  ok(!c.flags.some(f => f.key === 'mismatch'), 'A4 ClickPost RTO and Unicommerce RETURNED agree');
  // RTO before any attempt (Frido asked for it)
  const s2 = { ...ship, out_for_delivery_attempts: '0', out_for_delivery_1st_attempt: null, out_for_delivery_2nd_attempt: null, reason_for_last_failed_delivery: null, time_stamp_of_last_failed_delivery: null, clickpost_unified_status: 'RTO-InTransit' };
  const l2 = rtoLines(s2, [{ status: 'RTO-Requested', at: '2026-11-25 14:39:00', remark: 'SHIPPER INSTRUCTED TO RTO THE SHIPMENT' }]);
  ok(/reason: Frido asked the courier to return it \("SHIPPER INSTRUCTED TO RTO THE SHIPMENT"\), before any delivery attempt/.test(l2[0]) && /On its way back/.test(l2.join(' ')), `A4 shipper-requested RTO: ${l2[0]}`);
  const c2 = orderCard(base({ ship: s2, hist: [], orderStatus: 'RTO', ucStatus: null, factDelivered: null, tickets: [] }), { today: TODAY });
  ok(c2.flags.some(f => f.key === 'rto' && /on its way back/.test(f.text)), 'A4 an RTO still in transit is flagged as initiated');
}
// ── A5. cancelled after payment ──
{
  const o = base({ ship: null, hist: [], cancelled: true, cancelledAt: '2026-12-10 09:00:00', orderStatus: 'Cancelled', ucStatus: 'CANCELLED', factDelivered: null, tickets: [] });
  const c = orderCard(o, { today: TODAY });
  ok(c.head === '**Order #MF0224230999 · Cancelled 10 Dec**' && c.flags[0]?.key === 'cancel_paid' && /Cancelled after payment \(Prepaid\) and no refund recorded/.test(c.text), `A5 cancelled after payment, no refund: ${c.flags.map(f => f.key)}`);
  const r = orderCard({ ...o, refunded: true, financial: 'refunded' }, { today: TODAY });
  ok(!r.flags.some(f => f.key === 'cancel_paid') && /Prepaid, refunded/.test(r.text), 'A5 refunded cancellation: no flag, "refunded" in words');
  ok(!r.flags.some(f => f.key === 'processing'), 'A5 a cancelled order is not "not dispatched"');
}
// ── A6. processing delay without an AWB yet; NDR open; in transit too long ──
{
  const o = base({ placed: '2026-12-20', ship: null, hist: [], orderStatus: 'Confirmed', ucStatus: null, factDelivered: null, tickets: [] });
  ok(attention(o, TODAY).some(f => f.key === 'processing' && /Not dispatched 5 days after the order/.test(f.text)), 'A6 no AWB 5 days after the order');
  ok(!attention({ ...o, channel: 'Amazon' }, TODAY).some(f => f.key === 'processing'), 'A6 marketplace orders (own logistics) are never "no AWB"');
  const ndr = base({ ship: { ...shipMF, clickpost_unified_status: 'FailedDelivery', delivery_date: null, out_for_delivery_attempts: '1', reason_for_last_failed_delivery: 'Address incomplete', time_stamp_of_last_failed_delivery: '2026-12-22 16:00:00' }, hist: [], ucStatus: null, factDelivered: null, tickets: [] });
  const f = attention(ndr, TODAY);
  ok(f.some(x => x.key === 'ndr' && /1 failed delivery attempt \(last 22 Dec 08:15: Address incomplete\)/.test(x.text) && /ClickPost NDR/.test(x.action)), `A6 open NDR with reason + action (${f.map(x => x.text)})`);
  const lt = base({ placed: '2026-12-01', ship: { ...shipMF, created_at: '2026-12-02 10:00:00', pickup_date: '2026-12-03 10:00:00', clickpost_unified_status: 'InTransit', delivery_date: null, destination_hub_in_scan_time: null, expected_delivery_date_by_courier_partner: '2026-12-06' }, hist: [], ucStatus: null, factDelivered: null, tickets: [] });
  ok(attention(lt, TODAY).some(x => x.key === 'transit_long' && /In transit 22 days since pickup/.test(x.text)), 'A6 in transit > 7 days');
}
// ── B. reasons: CIR with reason; marketplace return without reason; Amazon with reason ──
{
  const r = { awb: 'R0000000009MFR', forward_order_id: '#MF0224230999', courier_partner: 'Delhivery Reverse', created_at: '2026-12-23 10:00:00', request_created_on: '2026-12-23 09:40:00', approved_on: '2026-12-23 11:00:00', shipment_picked_up_on: '2026-12-24 12:00:00', return_status: 'Closed', clickpost_unified_status: 'InTransit', Return_Type: 'CIR', return_reason: 'Size issue', sub_reason: 'Too small', customer_comment: 'Size chart was wrong, call me on 9000000011', refund_status: 'Processed', refunded_amount: '999', refund_method: 'UPI', refund_processed_on: '2026-12-24' };
  const l = returnLines(r);
  ok(/^CIR requested 23 Dec 2026 · reason: Size issue – Too small · customer said: "Size chart was wrong, call me on \[phone\]"/.test(l[0]), `B CIR reason + customer comment (scrubbed): ${l[0]}`);
  ok(/Reverse pickup: Delhivery Reverse AWB R0000000009MFR · In transit · picked up 24 Dec · request closed/.test(l[1]) && l.includes(QC_NOTE) && /Refund ₹999 \(UPI\) processed 24 Dec/.test(l.join(' | ')), 'B reverse courier/AWB, status, QC note, refund');
  ok(!returnPending(r) && returnPending({ ...r, refund_status: 'Pending', refunded_amount: null }), 'B pending = no refund / replacement yet');
  const ex = returnLines({ ...r, Return_Type: 'Exchange', refund_status: null, refunded_amount: null, exchange_order_id: '#MF0224230999_EX1', customer_comment: null });
  ok(ex.some(x => /Replacement order #MF0224230999_EX1/.test(x)) && /no customer comment recorded/.test(ex[0]), 'B exchange → replacement order; no comment said so');
  const cir = orderCard(base({ orderStatus: 'CIR', rets: [r], tickets: [] }), { today: TODAY });
  ok(/\*\*Returns \/ RTO \/ credit notes:\*\*\n- CIR requested 23 Dec 2026 · reason: Size issue – Too small/.test(cir.text), 'B the CIR reason sits in section 5');
  for (const ch of ['Flipkart', 'Myntra']) {
    const c = orderCard(base({ id: 'OD000000000000000099', channel: ch, sub: null, orderStatus: 'Return', ucStatus: null, factDelivered: null, ship: null, hist: [], rets: [], mkt: [], tickets: null, customer: {} }), { today: TODAY });
    ok(new RegExp(`Return reason not shared by ${ch}`).test(c.text) && noReasonChannel(ch), `B ${ch} return: "reason not shared by ${ch}"`);
  }
  ok(reasonNotShared('Retail') === 'Return reason not shared by EBO (the channel\'s data has no reason field).', 'B EBO wording');
  const amz = marketplaceLines('Amazon', [{ src: 'flat', requested: '2026-12-20', reason: 'CR-DAMAGED_BY_FC', status: 'Approved', resolution: 'StandardRefund', refunded: '2199' }, { src: 'fba', requested: '2026-12-21 10:00:00', reason: 'UNDELIVERABLE_REFUSED', status: 'Reimbursed', disposition: 'SELLABLE', comment: 'not needed' }]);
  ok(/reason: Damaged by FC · Approved · Standard refund · refunded ₹2,199/.test(amz[0]) && /Return \(Amazon FBA\) requested 21 Dec 2026 · reason: Undeliverable refused/.test(amz[1]) && /Amazon graded it Sellable/.test(amz[1]) && /customer said: "not needed"/.test(amz[1]), `B Amazon reasons + FBA grading: ${amz.join(' | ')}`);
  ok(codeWords('UNDELIVERABLE_REFUSED') === 'Undeliverable refused' && codeWords('Size issue') === 'Size issue' && codeWords('StandardRefund') === 'Standard refund', 'B code words');
}
// ── C. journeys ──
{
  // C1 in transit, stuck at the destination hub
  const stuck = base({ ship: { ...shipMF, clickpost_unified_status: 'InTransit', delivery_date: null, out_for_delivery_attempts: '0', out_for_delivery_1st_attempt: null, latest_timestamp: '2026-12-22 07:29:00', latest_remark: 'SHIPMENT INSCAN Reached At Destination' }, hist: histMF.slice(0, 5), ucStatus: null, factDelivered: null, tickets: [] });
  const j1 = journeyCard(stuck, { today: TODAY, nowKey: '2026-12-25 10:00' });
  show('C1 stuck', j1.text); show('C1 WA', wa(j1.waText));
  ok(/^\*\*Journey · Order #MF0224230999 · In transit · Bluedart\*\*/.test(j1.text), 'C1 journey headline');
  const top = j1.text.split('**Timeline:**')[0];
  ok(/At the destination hub \(TESTNAGAR\) since 22 Dec 07:29, 3 days, not delivered/.test(top) && /Escalate to Bluedart/.test(top) && /Now: In transit at TESTNAGAR, last scan 22 Dec 07:29 \(3\.1 days ago\)/.test(top), 'C1 stuck point + action + "now" at the top');
  ok(/Order → AWB created: 10 days · normal 1 day \(Bluedart → Karnataka\) — 🔴 slower than 9 in 10 shipments/.test(j1.text), 'C1 time per step vs the lane normal, delay highlighted');
  const tl = j1.text.split('**Timeline:**')[1];
  const idx = ['Order placed', 'AWB created', 'Online shipment booked', 'PICK UP SCAN', 'SHIPMENT INSCAN — DEVANAHALLI', 'Reached At Destination'].map(x => tl.indexOf(x));
  ok(idx.every(i => i >= 0) && idx.every((v, i) => !i || v > idx[i - 1]) && !/1970|Awb Registered/.test(tl), `C1 chronological, every scan, placeholder 1970 row dropped (${idx})`);
  const w1 = wa(j1.waText);
  ok(w1.length <= WA_MAX && /Reached At Destination/.test(w1) && /Escalate/.test(w1), `C1 WhatsApp: stuck point + key milestones ≤ ~900 (${w1.length})`);
  // C2 delivered
  const j2 = journeyCard(base({ tickets: [] }), { today: TODAY, nowKey: '2026-12-25 10:00' });
  ok(/22 Dec 08:32 — SHIPMENT DELIVERED/.test(j2.text) && /Pickup → delivered: 1\.7 days · normal 3 days \(Bluedart → Karnataka\)/.test(j2.text) && !/Now:/.test(j2.text), 'C2 delivered: final step, time vs normal, no "now" line');
  ok(/SHIPMENT DELIVERED/.test(wa(j2.waText)) && wa(j2.waText).length <= WA_MAX, 'C2 WhatsApp keeps the delivered milestone');
  // C3 RTO with attempts
  const rtoShip = { ...shipMF, awb: '77300000555', clickpost_unified_status: 'RTO-Delivered', delivery_date: null, rto_mark_date: '2026-12-16 10:00:00', out_for_delivery_attempts: '2', out_for_delivery_1st_attempt: '2026-12-13 10:00:00', out_for_delivery_2nd_attempt: '2026-12-14 11:00:00', created_at: '2026-12-10 10:00:00', pickup_date: '2026-12-10 18:00:00', destination_hub_in_scan_time: '2026-12-12 09:00:00' };
  const rtoHist = [{ status: 'PickedUp', at: '2026-12-10 18:00:00', remark: 'PICK UP SCAN ON FIELD' }, { status: 'FailedDelivery', at: '2026-12-13 14:00:00', remark: 'Consignee refused delivery' }, { status: 'FailedDelivery', at: '2026-12-14 15:00:00', remark: 'Customer unavailable' }, { status: 'RTO-Marked', at: '2026-12-16 10:00:00', remark: 'RTO (CONSIGNEE NOT AVAILABLE)' }, { status: 'RTO-Delivered', at: '2026-12-19 18:00:00', remark: 'SHIPMENT DELIVERED' }];
  const j3 = journeyCard(base({ ship: rtoShip, hist: rtoHist, orderStatus: 'RTO', ucStatus: 'RETURNED', factDelivered: null, tickets: [] }), { today: TODAY, nowKey: '2026-12-25 10:00' });
  show('C3 RTO', j3.text);
  ok(/13 Dec 14:00 — Consignee refused delivery \(failed attempt\)/.test(j3.text) && /14 Dec 15:00 — Customer unavailable \(failed attempt\)/.test(j3.text) && /16 Dec 10:00 — RTO marked/.test(j3.text), 'C3 RTO journey: each failed attempt + reason, RTO marked');
  ok(/RTO received back at the warehouse/.test(j3.text.split('**Timeline:**')[0]), 'C3 the RTO state leads');
  // C4 returned with refund (+ tickets on the same timeline)
  const r = { awb: 'R0000000009MFR', courier_partner: 'Delhivery Reverse', created_at: '2026-12-23 10:00:00', request_created_on: '2026-12-23 09:40:00', approved_on: '2026-12-23 11:00:00', shipment_picked_up_on: '2026-12-24 12:00:00', closed_on: '2026-12-24 20:00:00', return_reason: 'Size issue', sub_reason: 'Too small', refund_status: 'Processed', refunded_amount: '999', refund_method: 'UPI', refund_initiated_on: '2026-12-24 20:30:00', refund_processed_on: '2026-12-25 09:00:00' };
  const j4 = journeyCard(base({ orderStatus: 'CIR', rets: [r], tickets: [{ ticket_id: '780001', status: 'Resolved', sub_category: 'Return request', created: '2026-12-23 09:00:00', is_resolved: true }] }), { today: TODAY, nowKey: '2026-12-25 10:00' });
  show('C4 return', j4.text); show('C4 WA', wa(j4.waText));
  const t4 = j4.text.split('**Timeline:**')[1];
  const i4 = ['SHIPMENT DELIVERED', 'Support ticket #780001', 'Return requested · Size issue – Too small', 'Return approved', 'Reverse pickup · Delhivery Reverse AWB R0000000009MFR', 'Return closed', 'Refund initiated', 'Refund processed ₹999 (UPI)'].map(x => t4.indexOf(x));
  ok(i4.every(i => i >= 0) && i4.every((v, i) => !i || v > i4[i - 1]), `C4 return + refund + ticket in order on one timeline (${i4})`);
  ok(/Refund processed/.test(wa(j4.waText)) && wa(j4.waText).length <= WA_MAX, `C4 WhatsApp keeps the refund milestone (${wa(j4.waText).length})`);
  ok(/Not in the data: order and payment time/.test(j4.text), 'C says which steps are not in the data');
  ok(normFor('Bluedart', 'karnataka', 'pickup_delivered')?.where === 'Bluedart → Karnataka' && normFor('Bluedart', 'Goa', 'pickup_delivered')?.where === 'Bluedart' && normFor('Nobody', 'Goa', 'pickup_delivered') === null, 'C norms: lane → courier → none');
  ok(vsNormal(0.5, { p50: 1, p90: 2, where: 'x' }).slow === false && vsNormal(3, { p50: 1, p90: 2, where: 'x' }).slow === true, 'C slow = above the 90th percentile');
}
// ── detection: journey words; card phrasings stay the card ──
{
  for (const q of ['#MF0224230999 journey', 'track #MF0224230999', 'order kahan hai MF0224230999', 'MF0224230999 kidhar hai', 'where is my order #MF0224230999', 'timeline of awb 77300000441', 'SF0000000001MFR kaha hai'])
    ok(wantsJourney(q) && detectLookup(q), `D journey: "${q}"`);
  for (const q of ['#MF0224230999 complete details', 'order MF0224230999 status', 'tracking no 77300000441', 'awb 77300000441'])
    ok(!wantsJourney(q), `D card, not journey: "${q}"`);
}
// ── fmt ──
ok(weightLabel(161) === '161 g' && weightLabel('1500') === '1.5 kg' && weightLabel('0.5') === null && weightLabel(38281) === '38.3 kg' && weightLabel(null) === null, `weights: ${[161, 1500, 0.5, 38281].map(weightLabel)}`);
ok(clean(false) === null && clean('false') === null && clean('None') === null && clean('x') === 'x', 'clean drops raw booleans');
ok(day('1970-01-01 00:00:00') === null, 'the 1970 placeholder is no date');
ok(paymentWords({ pay: 'Prepaid', financial: 'partially_refunded', refunded: true, refundWords: 'partly refunded' }) === 'Prepaid, partially refunded', 'payment words say a refund once');

// ── end to end (fake runners): the golden id, the SQL tie-break, waText, journey route ──
{
  _resetLookups();
  _setAnchors({ base: '2024-01-01', built: '2026-12-24', prefix: { orders: 3, awbs: 3 }, orders: {}, awbs: {} });
  const FACT = [{ OrderId: '#MF0224230999', Channel: 'Shopify', SubChannel: 'MyFrido', OrderDate: '2026-12-09', masterskucode: 'FR-TEST-KNEE-XXL', SubCategory: 'Test Knee Cap', ItemQty: 1, SellingPrice_Inc_GST: 999, payment_type: 'Prepaid', Order_Status: 'Delivered', Unicommerce_Status: 'DELIVERED', FinancialStatus: 'paid', RefundStatus: false, Delivered_Date: '2026-12-22 08:32:00', City: 'Testnagar', Pincode: '584000', CustomerId: '7000000000047' }];
  const calls = [];
  const deps = { today: TODAY, nowKey: '2026-12-25 10:00', bq: async (name, p) => {
    calls.push(name);
    if (name === 'orderDays') return p.from <= '2026-12-09' && p.to >= '2026-12-09' ? [{ d: '2026-12-09' }] : [];
    if (name === 'orderLines') return FACT.filter(r => r.OrderDate >= p.from && r.OrderDate <= p.to);
    if (name === 'shipKeysByOrder') return p.to >= '2026-12-19' ? [{ awb: shipMF.awb, order_id: shipMF.order_id, day: '2026-12-19' }] : [];
    if (name === 'shipDetail') return [{ ...shipMF }];
    if (name === 'shipHistory') return histMF.map(h => ({ ...h, scan_at: h.at, at: undefined }));
    if (name === 'ticketsByCustomer') return tickets10;
    if (name === 'customerOrderCount') return [{ n: 1, first: '2026-12-09' }];
    return [];
  } };
  const ADMIN = { email: 'admin@frido.test', role: 'analyst', access: { isAdmin: true, tabs: [] } };
  const r = await lookupAnswer('#MF0224230999 I want the complete details about this orders..', { user: ADMIN, deps });
  ok(r?.meta?.found && /^\*\*Order #MF0224230999 · Delivered 22 Dec/.test(r.text) && r.waText && r.meta.flags.includes('processing'), `E2E golden: delivered + processing flag + waText (${r?.meta?.flags})`);
  ok(calls.filter(x => x === 'shipKeysByOrder').length >= 1, 'E2E the 10-day-late AWB is found (keys searched 21 days after the order)');
  const j = await lookupAnswer('#MF0224230999 kahan hai', { user: ADMIN, deps });
  ok(j.meta.journey && /\*\*Timeline:\*\*/.test(j.text) && calls.includes('shipHistory'), 'E2E "kahan hai" → journey with the scan history');
  ok(/ORDER BY data_date DESC, latest_timestamp DESC, ingested_at DESC/.test(SQL.shipDetail) && /ORDER BY data_date DESC, latest_timestamp DESC, ingested_at DESC/.test(SQL.shipDetailByAwb) && /ORDER BY data_date DESC, latest_timestamp DESC/.test(SQL.returns), 'E2E latest pull per AWB breaks same-day ties by scan time (the #MF0224230118 "in transit" mismatch)');
  ok(!/\bAS at\b/i.test(SQL.shipHistory), 'E2E no reserved word as an alias');
}
// ── wiring: server → chat → WhatsApp short form ──
{
  const server = readFileSync(join(here, '..', 'server.js'), 'utf8');
  const waSrc = readFileSync(join(here, '..', 'lib', 'whatsapp.js'), 'utf8');
  ok(/text: lk\.text, \.\.\.\(lk\.waText \? \{ waText: lk\.waText \} : \{\}\)/.test(server) && /waText: json\.waText/.test(server) && /waText: canonicalRupees\(stripTechnical\(obj\.waText\)\)/.test(server), 'W server sends waText for lookups and passes it to WhatsApp');
  ok(/toWhatsApp\(r\.waText \|\| r\.text, \{ baseUrl, question: q, detailsHint: !!r\.waText \}\)/.test(waSrc) && /lastAns\.set\(e164, \{ markdown: r\.text/.test(waSrc), 'W WhatsApp sends the short form; "details" sends the full answer');
}

if (fails.length) { console.error(`test-order-card: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-order-card: ${n} checks passed`);
