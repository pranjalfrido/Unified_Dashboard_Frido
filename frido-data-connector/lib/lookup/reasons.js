// Why an order came back (order / AWB card, section 5; journey). Pure: rows in, lines out.
// Sources (checked 25 Dec 2026, read-only):
//   D2C customer returns / exchanges (CIR): the ClickPost returns feed (Frido_BigQuery.Frido_Clickpost_Returns_partitioned_by_created,
//     the table Sales → Returns and D2C Return Analysis read) — return_reason (100% filled, Nov 2026), sub_reason (94%),
//     customer_comment (0%: the feed never fills it; `comments` holds ops notes, not shown), request / approve / pickup / close
//     dates, reverse courier + AWB, status, rejection_reason, refund status / amount / method / dates, exchange order.
//     QC result: NOT in the data — the returns feed has no QC field and Return Prime (qc_checked, inspected_at) stopped in Jan 2025.
//   RTO: the raw ClickPost feed — reason_for_last_failed_delivery (93% of RTOs, Nov 2026) + remark + time, out-for-delivery attempts
//     1–5 with dates; reason_for_first_failed_delivery is never filled. Each attempt's own remark comes from the daily snapshots
//     (journey history). RTO received at the warehouse = ClickPost status RTO-Delivered (its snapshot time), or Unicommerce RETURNED.
//   Amazon: production.AmazonSeller_FlatFileReturnsReport (seller-fulfilled: Return_Reason, status, resolution, refund) and
//     production.AmazonSeller_FBAReturnsReport (FBA: reason, warehouse disposition = Amazon's grading, customer comments).
//   Flipkart, Myntra, CRED, FirstCry, quick commerce, EBO/offline: no return reason in any table → "reason not shared by <channel>".
import { clean, num, rs, dl, ds, dt, human, codeWords, plural } from './fmt.js';
import { scrub } from './mask.js';

export const NO_REASON_CHANNELS = ['Flipkart', 'Myntra', 'CRED', 'Firstcry', 'FirstCry', 'Blinkit', 'Instamart', 'Zepto', 'Retail', 'offline_sales', 'Ajio', 'Nykaa', 'Tata Cliq', 'JioMart', 'Meesho'];
export const QC_NOTE = 'QC result: not recorded in the data (the returns feed has no QC field)';
const done = v => /process|success|complet|credited|refunded/i.test(String(v || ''));

// one ClickPost return / exchange row → lines (CIR)
export function returnLines(r) {
  const kind = clean(r.Return_Type) || (clean(r.exchange_order_id) ? 'Exchange' : 'Return');
  const reason = [clean(r.return_reason), clean(r.sub_reason)].filter(Boolean).join(' – ');
  const comment = clean(r.customer_comment);
  const out = [];
  out.push(`${kind} requested ${dl(r.request_created_on) || dl(r.created_at) || '—'} · reason: ${reason || 'not given'}${comment ? ` · customer said: "${scrub(comment).slice(0, 140)}"` : ' · no customer comment recorded'}`);
  const st = human(r.clickpost_unified_status) || clean(r.return_status) || 'open';
  const pick = ds(r.shipment_picked_up_on) || ds(r.pickup_date);
  out.push(`Reverse pickup: ${clean(r.courier_partner) || 'courier'}${clean(r.awb) ? ` AWB ${r.awb}` : ''} · ${st}${pick ? ` · picked up ${pick}` : ''}${ds(r.closed_on) ? ` · closed ${ds(r.closed_on)}` : ''}${clean(r.return_status) && clean(r.return_status) !== st ? ` · request ${String(r.return_status).toLowerCase()}` : ''}`);
  if (clean(r.rejection_reason)) out.push(`Rejected: ${r.rejection_reason}`);
  out.push(QC_NOTE);
  const amt = num(r.refunded_amount), due = num(r.refundable_amount);
  if (clean(r.exchange_order_id)) out.push(`Replacement order ${r.exchange_order_id}`);
  if (amt) out.push(`Refund ${rs(amt)}${clean(r.refund_method) ? ` (${r.refund_method})` : ''}${clean(r.refund_status) ? ` ${String(r.refund_status).toLowerCase()}` : ''}${ds(r.refund_processed_on) ? ` ${ds(r.refund_processed_on)}` : ''}`);
  else if (clean(r.refund_status)) out.push(`Refund ${String(r.refund_status).toLowerCase()}${due ? ` (refundable ${rs(due)})` : ''}${ds(r.refund_initiated_on) ? `, initiated ${ds(r.refund_initiated_on)}` : ''}`);
  else if (!clean(r.exchange_order_id) && !clean(r.rejection_reason)) out.push(`Refund: not started${due ? ` (refundable ${rs(due)})` : ''}`);
  return out;
}
// a return whose refund / replacement is still open (attention: "return / refund pending")
export function returnPending(r) {
  if (clean(r.rejection_reason) || /reject|cancel/i.test(String(r.return_status || ''))) return false;
  if (clean(r.exchange_order_id)) return false;
  return !(num(r.refunded_amount) > 0 || done(r.refund_status));
}

// failed delivery attempts of a forward shipment: [{ at, reason }], from the shipment row and (better) the daily snapshots
export function attempts(s, hist = []) {
  if (!s) return [];
  const ofd = [1, 2, 3, 4, 5].map(i => s[`out_for_delivery_${['1st', '2nd', '3rd', '4th', '5th'][i - 1]}_attempt`]).filter(v => clean(v));
  const failed = (hist || []).filter(h => /failed|undeliver|ndr/i.test(String(h.status || '')) || /\bndr\b|not available|unavailable|refused|rejected by|address|cancel|door locked|otp/i.test(String(h.remark || '')) && !/delivered/i.test(String(h.status || '')));
  const byDay = new Map();
  for (const h of failed) { const k = ds(h.at); if (k && !byDay.has(k)) byDay.set(k, { at: h.at, reason: clean(h.remark) }); }
  const out = ofd.map(v => ({ at: v, reason: byDay.get(ds(v))?.reason || null }));
  // the last failed attempt's own reason (the shipment row) when the snapshots did not name one
  const lastR = clean(s.reason_for_last_failed_delivery), lastAt = clean(s.time_stamp_of_last_failed_delivery);
  if (lastR) {
    const hit = out.find(a => ds(a.at) === ds(lastAt)) || (out.length ? out[out.length - 1] : null);
    if (hit && !hit.reason) hit.reason = lastR + (clean(s.remark_of_last_failed_delivery) && clean(s.remark_of_last_failed_delivery) !== lastR ? ` (${s.remark_of_last_failed_delivery})` : '');
    if (!out.length) out.push({ at: lastAt, reason: lastR });
  }
  return out;
}
const deliveredS = s => !!(clean(s?.delivery_date) || /^delivered$/i.test(String(s?.clickpost_unified_status || '')));

// RTO block: reason from the attempts, attempt count + dates, received back
export function rtoLines(s, hist = [], ucStatus = null) {
  if (!s || !clean(s.rto_mark_date)) return [];
  const a = attempts(s, hist);
  const reasons = [...new Set(a.map(x => x.reason).filter(Boolean))];
  // no failed attempt: the RTO request itself names why (ClickPost RTO-Requested / RTO-Marked remark, e.g. "RTO (SHIPPER REQUEST)")
  const req = (hist || []).filter(h => /^rto-?(?:requested|marked)/i.test(String(h.status || '')) && clean(h.remark)).sort((x, y) => String(x.at).localeCompare(String(y.at)))[0];
  const why = reasons.length ? reasons.at(-1) : clean(s.reason_for_last_failed_delivery) || (req ? `${rtoWords(req.remark)} (${dt(req.at)})` : 'not recorded by the courier');
  const out = [`RTO marked ${dl(s.rto_mark_date)} · reason: ${why}`];
  if (a.length) out.push(`Delivery attempts: ${a.length} — ${a.map(x => `${dt(x.at) || '—'}${x.reason ? ` (${x.reason})` : ''}`).join('; ')}`);
  else out.push('Delivery attempts: none recorded before the RTO');
  const back = (hist || []).find(h => /rto-?delivered/i.test(String(h.status || '')));
  if (/rto-?delivered/i.test(String(s.clickpost_unified_status || '')) || back) out.push(`Received back at the warehouse${back ? ` ${dt(back.at)}` : ''} (ClickPost RTO delivered)${clean(s.rto_awb) ? ` · return AWB ${s.rto_awb}` : ''}`);
  else if (/return|rto/i.test(String(ucStatus || ''))) out.push(`Received back: Unicommerce says ${ucStatus}`);
  else out.push(`On its way back to the warehouse${clean(s.rto_awb) ? ` · return AWB ${s.rto_awb}` : ''}`);
  return out;
}
// "SHIPPER INSTRUCTED TO RTO THE SHIPMENT" / "RTO (SHIPPER REQUEST)" → Frido (the shipper) asked for it, before any attempt
export function rtoWords(remark) {
  const r = String(remark || '');
  if (/shipper/i.test(r)) return `Frido asked the courier to return it ("${r}"), before any delivery attempt — usually a cancellation after dispatch`;
  if (/consignee|customer/i.test(r)) return `customer-side ("${r}")`;
  return `"${r}"`;
}
export const rtoReceived = (s, hist = [], uc = null) => /rto-?delivered/i.test(String(s?.clickpost_unified_status || '')) || (hist || []).some(h => /rto-?delivered/i.test(String(h.status || ''))) || /returned/i.test(String(uc || ''));

// marketplace returns: Amazon rows → lines; channels that share no reason → one line saying so
export function marketplaceLines(channel, rows = []) {
  if (/amazon/i.test(channel || '')) {
    if (!rows.length) return [];
    const seen = new Set(); const out = [];
    for (const r of rows) {
      const k = `${r.src}|${ds(r.requested)}|${r.reason}`;
      if (seen.has(k)) continue; seen.add(k);
      const fba = r.src === 'fba';
      out.push(`Return (Amazon${fba ? ' FBA' : ''}) ${ds(r.requested) ? `requested ${dl(r.requested)}` : ''} · reason: ${codeWords(r.reason) || 'not given'}${clean(r.status) ? ` · ${codeWords(r.status)}` : ''}${clean(r.resolution) ? ` · ${codeWords(r.resolution)}` : ''}${num(r.refunded) ? ` · refunded ${rs(num(r.refunded))}` : ''}${fba && clean(r.disposition) ? ` · Amazon graded it ${codeWords(r.disposition)}` : ''}${clean(r.comment) ? ` · customer said: "${scrub(r.comment).slice(0, 140)}"` : ''}`.replace(/\s+·/g, ' ·').replace(/\)\s+·/, ') ·'));
    }
    return out.slice(0, 3);
  }
  return [];
}
export const reasonNotShared = channel => `Return reason not shared by ${channel === 'Retail' ? 'EBO' : channel === 'offline_sales' ? 'offline' : channel} (the channel's data has no reason field).`;
export const noReasonChannel = ch => NO_REASON_CHANNELS.some(c => c.toLowerCase() === String(ch || '').toLowerCase());
export { plural };
