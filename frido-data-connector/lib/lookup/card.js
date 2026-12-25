// The order / AWB card (25 Dec 2026 standard; knowledge/PULSE_PLAYBOOK.md 2m). Every order or AWB answer, dashboard and
// WhatsApp, has these sections in this order, an empty one left out:
//   1. Needs attention (first, each with a suggested action)   2. Order   3. Items   4. Shipment
//   5. Returns / RTO / credit notes (with the reason)   6. Customer (masked)   7. Support tickets   8. Sources + Navigator link
// WhatsApp gets sections 1–4 (≤ ~900 chars, lib/waFormat.js); "details" sends the whole card.
// Pure: facts in (built by lib/lookup/index.js from the lookup queries), { text, waText, flags } out.
import { clean, num, rs, dl, ds, dt, tkey, daysBetween, daysF, last4, chName, human, plural, indianInt, weightLabel, isTrue } from './fmt.js';
import { maskPhone, maskEmail } from './mask.js';
import { returnLines, returnPending, rtoLines, rtoReceived, attempts, marketplaceLines, reasonNotShared, noReasonChannel } from './reasons.js';

export const PROCESSING_DAYS = 2;   // order → AWB created; more than this is a processing delay
export const TRANSIT_DAYS = 7;      // picked up and not delivered after this many days
export const TICKETS_MANY = 3;
export const CLICKPOST_CHANNELS = /^(?:Shopify|Retail)$/;
export const SOURCE = 'Source: Logistics (ClickPost tracking) + Sales orders + Returns + Customer Support';

const isDelivered = s => !!(s && (clean(s.delivery_date) || /^delivered$/i.test(String(s.clickpost_unified_status || ''))));
const isRto = s => !!(s && (clean(s.rto_mark_date) || /^rto/i.test(String(s.clickpost_unified_status || ''))));
const eddOf = s => clean(s?.expected_delivery_date_by_courier_partner) || clean(s?.expected_date_of_delivery_max) || null;

// the shipment's state per source: ClickPost (the shipment row) vs the Sales table (Unicommerce status, delivered date)
function sourceStates(o) {
  const s = o.ship;
  const cp = !s ? null : isDelivered(s) ? 'delivered' : isRto(s) ? 'rto' : 'open';
  const ucRaw = clean(o.ucStatus);
  const uc = !ucRaw ? null : /deliver/i.test(ucRaw) ? 'delivered' : /return|rto/i.test(ucRaw) ? 'rto' : /cancel/i.test(ucRaw) ? 'cancelled' : 'open';
  const sales = clean(o.factDelivered) ? 'delivered' : /^rto$/i.test(String(o.orderStatus || '')) ? 'rto' : null;
  return { cp, uc, ucRaw, sales };
}
export function mismatch(o) {
  const st = sourceStates(o);
  if (!st.cp) return null;
  const other = st.uc && st.uc !== 'open' && st.uc !== st.cp ? 'uc' : st.sales && st.sales !== st.cp && st.cp !== 'rto' ? 'sales' : null;
  if (!other) return null;
  if (st.cp !== 'open' && other === 'uc' && st.uc === 'cancelled') return null;
  const s = o.ship;
  const cpAt = tkey(s.latest_timestamp) || tkey(s.delivery_date) || tkey(s.rto_mark_date);
  const cpSays = `ClickPost: ${st.cp === 'delivered' ? `Delivered ${dt(s.delivery_date) || ''}`.trim() : st.cp === 'rto' ? `RTO ${ds(s.rto_mark_date) || ''}`.trim() : (human(s.clickpost_unified_status) || 'in transit')}${cpAt ? ` (last update ${dt(s.latest_timestamp) || dt(cpAt)})` : ''}`;
  const otherAt = tkey(o.factDelivered);
  const otherSays = other === 'uc' ? `Unicommerce: ${st.ucRaw}${otherAt && st.uc === 'delivered' ? ` (delivered ${dt(o.factDelivered)})` : ''}` : `Sales orders: delivered ${dt(o.factDelivered)}`;
  const newer = cpAt && otherAt ? (otherAt > cpAt ? (other === 'uc' ? 'Unicommerce' : 'the Sales record') : 'ClickPost') : (st.cp === 'open' ? (other === 'uc' ? 'Unicommerce' : 'the Sales record') : null);
  return { text: `Status mismatch — ${cpSays} vs ${otherSays}${newer ? `; ${newer} is newer` : ''}`, action: `Verify delivery with ${clean(s.courier_partner) || 'the courier'} (AWB ${s.awb}) before replying to the customer` };
}

// Needs attention: [{ key, text, action }], most urgent first
export function attention(o, today) {
  const s = o.ship, out = [];
  const add = (key, text, action) => out.push({ key, text, action });
  const mm = mismatch(o);
  if (mm) add('mismatch', mm.text, mm.action);
  const cancelled = !!o.cancelled;
  const paid = /prepaid/i.test(String(o.pay || '')) || /^(?:paid|partially_paid)$/i.test(String(o.financial || ''));
  if (cancelled && paid && !o.refunded) add('cancel_paid', `Cancelled after payment (${o.pay || 'prepaid'}) and no refund recorded`, 'Check that the refund was issued');
  const delivered = isDelivered(s), rto = isRto(s);
  const att = s ? attempts(s, o.hist) : [];
  if (s && !delivered && !rto && att.length) { const l = att[att.length - 1]; add('ndr', `${plural(att.length, 'failed delivery attempt')} (last ${dt(l.at) || '—'}${l.reason ? `: ${l.reason}` : ''})`, 'Call the customer to confirm address and time, then reattempt from ClickPost NDR'); }
  const edd = eddOf(s);
  const destAt = clean(s?.destination_hub_in_scan_time);
  if (s && !delivered && !rto && destAt && daysBetween(String(destAt).slice(0, 10), today) >= 1 && !att.length) add('stuck_dest', `At the destination hub (${clean(s.current_location) || 'destination'}) since ${dt(destAt)}, ${plural(daysBetween(String(destAt).slice(0, 10), today), 'day')}, not delivered`, `Escalate to ${clean(s.courier_partner) || 'the courier'} for delivery`);
  if (s && !delivered && !rto && edd && today > String(edd).slice(0, 10)) add('past_edd', `${plural(daysBetween(String(edd).slice(0, 10), today), 'day')} past the courier's EDD (${ds(edd)})`, `Escalate to ${clean(s.courier_partner) || 'the courier'} and update the customer`);
  const picked = clean(s?.pickup_date);
  if (s && !delivered && !rto && picked && daysBetween(String(picked).slice(0, 10), today) > TRANSIT_DAYS) add('transit_long', `In transit ${plural(daysBetween(String(picked).slice(0, 10), today), 'day')} since pickup (${ds(picked)})`, 'Raise a lost / delay check with the courier');
  if (s && rto) {
    if (rtoReceived(s, o.hist, o.ucStatus)) add('rto_back', `RTO received back at the warehouse${o.refunded ? '' : (/prepaid/i.test(String(o.pay || '')) ? ' — prepaid, refund not recorded' : '')}`, /prepaid/i.test(String(o.pay || '')) && !o.refunded ? 'Refund the customer and check QC before restocking' : 'Check QC and restock');
    else add('rto', `RTO initiated ${ds(s.rto_mark_date) || ''}, on its way back`.replace(/\s+,/, ','), 'Track the return; if the customer still wants it, ask the courier to stop the RTO');
  }
  // processing delay: order → AWB created (or still no AWB)
  const placed = o.placed;
  const awbDay = clean(s?.created_at) ? String(s.created_at).slice(0, 10) : null;
  if (placed && awbDay && daysBetween(placed, awbDay) > PROCESSING_DAYS) add('processing', `Processing delay — AWB created ${daysBetween(placed, awbDay)} days after the order (${ds(placed)} → ${ds(awbDay)}; normal ≤ ${PROCESSING_DAYS} days)`, delivered ? 'Delivered now; find out why dispatch took this long (stock or warehouse backlog)' : 'Ask the warehouse why dispatch was late');
  // only orders that ship through ClickPost (D2C / EBO); marketplace orders ship on the marketplace's own logistics
  else if (placed && !s && !cancelled && o.lines?.length && CLICKPOST_CHANNELS.test(o.channel || '') && daysBetween(placed, today) > PROCESSING_DAYS && !/deliver|dispatch|ship|return|cir|rto|exchange|cancel/i.test(String(o.orderStatus || ''))) add('processing', `Not dispatched ${daysBetween(placed, today)} days after the order (no AWB yet)`, 'Ask the warehouse to dispatch today or tell the customer');
  const pend = (o.rets || []).filter(returnPending);
  if (pend.length) add('return_pending', `Return requested ${ds(pend[0].request_created_on) || ds(pend[0].created_at) || ''}, refund / replacement not done yet`.replace(/\s+,/, ','), 'Check the reverse pickup and release the refund or replacement');
  if (o.tickets && o.tickets.length >= TICKETS_MANY) { const open = o.tickets.filter(t => !t.is_resolved && !/resolved|closed/i.test(t.status || '')).length; add('tickets', `${o.tickets.length >= 10 ? '10+' : o.tickets.length} support tickets from this customer${open ? ` (${open} open)` : ' (all closed)'}`, 'Read the latest ticket before replying'); }
  return out;
}

const ticketLine = t => `#${t.ticket_id} ${[clean(t.sub_category) || clean(t.disposition) || clean(t.ticket_type), clean(t.status) || (t.is_resolved ? 'Resolved' : 'Open')].filter(Boolean).join(' · ')} (${ds(t.created) || '—'}, ${clean(t.source) || '—'})`;
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map((h, i) => (i ? '---:' : '---')).join(' | ')} |`, ...rows.map(r => `| ${r.join(' | ')} |`)];
export function shipStatus(s) {
  if (!s) return null;
  if (clean(s.rto_mark_date)) return `RTO ${ds(s.rto_mark_date) || ''}`.trim() + (/rto-?delivered/i.test(s.clickpost_unified_status) ? ' (back at warehouse)' : '');
  if (isDelivered(s)) return `Delivered ${ds(s.delivery_date) || ''}`.trim();
  return human(s.clickpost_unified_status) || 'Shipped';
}
// payment words, never a raw boolean ("Refund: false" → "no refund")
export function paymentWords(o) {
  const fin = clean(o.financial);
  const bits = [clean(o.pay)];
  if (fin && !/^(?:paid|pending)$/i.test(fin)) bits.push(fin.replace(/_/g, ' '));
  else if (fin) bits.push(fin.toLowerCase());
  if (!/refund/i.test(fin || '')) bits.push(o.refunded ? (o.refundWords || 'refunded') : 'no refund');
  return bits.filter(Boolean).join(', ');
}

// facts → { text (full card, markdown), waText (sections 1–4), flags, head }
export function orderCard(o, { today }) {
  const s = o.ship;
  const flags = attention(o, today);
  const cancelled = o.cancelled ? (ds(o.cancelledAt) ? `Cancelled ${ds(o.cancelledAt)}` : 'Cancelled') : null;
  const retWord = /^(?:CIR|Exchange)$/i.test(o.orderStatus || '') ? ` · ${/^cir$/i.test(o.orderStatus) ? 'return (CIR)' : 'exchange'}` : /^return$/i.test(o.orderStatus || '') ? ' · returned' : '';
  const status = cancelled || (s ? shipStatus(s) + retWord : clean(o.orderStatus) || clean(o.fulfilment) || 'Placed, not shipped yet');
  const head = o.kind === 'awb'
    ? `**AWB ${s.awb} · ${shipStatus(s)} · ${clean(s.courier_partner) || 'courier'}**`
    : `**Order ${o.id} · ${status}${s ? ` · ${clean(s.courier_partner) || 'courier'} AWB ${last4(s.awb)}` : ''}**`;
  // 1. needs attention
  const att = flags.map(f => `⚠️ **Needs attention:** ${f.text}. **Action:** ${f.action}.`);
  // 2. order
  const ord = o.lines?.length || o.placed ? `**Order:** ${o.kind === 'awb' ? `${o.id} · ` : ''}placed ${dl(o.placed) || '—'} · ${chName(o.channel)}${clean(o.sub) ? ` (${o.sub})` : ''}${o.pay || o.financial ? ` · ${paymentWords(o)}` : ''}${o.lines?.length ? ` · ${rs(o.value)} · ${plural(o.units, 'unit')}` : ''} · ${status}${o.exchanges?.length ? ` · exchange orders ${o.exchanges.join(', ')}` : ''}` : (o.kind === 'awb' && clean(s?.order_id) ? `**Order:** ${s.order_id}${clean(s.payment_mode) ? ` · ${s.payment_mode}${num(s.cod_value) ? ` ${rs(num(s.cod_value))}` : ''}` : ''}` : null);
  // 3. items
  const items = o.lines?.length ? table(['SKU', 'Product', 'Qty', 'Price'], o.lines.slice(0, 20).map(l => [l.sku || '—', l.product || '—', indianInt(l.qty || 0), rs(l.price)])) : [];
  // 4. shipment
  const shipL = [];
  if (s) {
    const edd = eddOf(s);
    const delAt = clean(s.delivery_date);
    const eddWord = edd && delAt ? ` (EDD ${ds(edd)}: ${daysBetween(String(edd).slice(0, 10), String(delAt).slice(0, 10)) > 0 ? `${plural(daysBetween(String(edd).slice(0, 10), String(delAt).slice(0, 10)), 'day')} late` : 'on time'})` : edd && !isRto(s) ? ` · EDD ${ds(edd)}${today > String(edd).slice(0, 10) ? ' (passed)' : ''}` : '';
    shipL.push(`**Shipment:** ${clean(s.courier_partner) || 'courier'} · AWB ${s.awb} · ${isDelivered(s) ? `Delivered ${dt(delAt) || ''}`.trim() : shipStatus(s)}${eddWord}`);
    const tl = [];
    if (clean(s.created_at)) tl.push(`AWB created ${dt(s.created_at)}${o.placed && daysBetween(o.placed, String(s.created_at).slice(0, 10)) > 0 ? ` (${plural(daysBetween(o.placed, String(s.created_at).slice(0, 10)), 'day')} after the order)` : ''}`);
    if (clean(s.pickup_date)) tl.push(`picked up ${dt(s.pickup_date)}`);
    if (clean(s.destination_hub_in_scan_time)) tl.push(`reached destination ${dt(s.destination_hub_in_scan_time)}`);
    if (!isDelivered(s) && !isRto(s) && clean(s.latest_remark)) tl.push(`last scan: ${s.latest_remark}${clean(s.current_location) ? ` at ${s.current_location}` : ''}${dt(s.latest_timestamp) ? ` (${dt(s.latest_timestamp)})` : ''}`);
    if (tl.length) shipL.push(`- ${tl.join(' · ')}`);
    const att2 = attempts(s, o.hist);
    // delivered: the last out-for-delivery run is the one that delivered; only the ones before it failed
    if (att2.length && !isRto(s)) shipL.push(isDelivered(s) ? `- Out for delivery ${att2.length === 1 ? 'once' : `${att2.length} times`} — ${att2.map(a => `${dt(a.at) || '—'}${a.reason ? ` (${a.reason})` : ''}`).join('; ')}${att2.length > 1 ? ` (${plural(att2.length - 1, 'failed attempt')} before delivery)` : ''}` : `- Delivery attempts: ${att2.length} failed — ${att2.map(a => `${dt(a.at) || '—'}${a.reason ? ` (${a.reason})` : ''}`).join('; ')}`);
    const more = [weightLabel(s.shipment_weight) && `weight ${weightLabel(s.shipment_weight)}`, clean(s.zone_by_frido || s.zone) && `zone ${s.zone_by_frido || s.zone}`, clean(s.from_warehouse) && `from ${s.from_warehouse}`, clean(s.invoice_number) && `invoice ${s.invoice_number}`, clean(s.drop_city) && o.kind === 'awb' && `to ${s.drop_city}`].filter(Boolean);
    if (more.length) shipL.push(`- ${more.join(' · ')}`);
  } else if (o.otherShip) shipL.push(`**Shipment:** ${o.otherShip}`);
  // 5. returns / RTO / credit notes
  const retL = [];
  if (s && isRto(s)) retL.push(...rtoLines(s, o.hist, o.ucStatus));
  for (const r of (o.rets || []).slice(0, 3)) retL.push(...returnLines(r));
  if (!o.rets?.length && o.mkt?.length) retL.push(...marketplaceLines(o.channel, o.mkt));
  if (!o.rets?.length && !o.mkt?.length && /^(?:return|cir|exchange)$/i.test(o.orderStatus || '')) {
    if (noReasonChannel(o.channel)) retL.push(reasonNotShared(o.channel));
    else if (clean(o.returnReason)) retL.push(`Return reason: ${o.returnReason}${clean(o.returnSubReason) ? ` – ${o.returnSubReason}` : ''} (Sales orders)`);
    else retL.push(`Returned; no return record found${/amazon/i.test(o.channel || '') ? ' in the Amazon returns reports' : ' in the returns feed'}.`);
  }
  for (const c of o.cn || []) retL.push(`Credit note (courier) ${c.reason}: expected ${rs(num(c.expected_cn))}, ${c.cn_received_amt == null ? 'pending' : `received ${rs(num(c.cn_received_amt))}${clean(c.cn_number) ? ` (${c.cn_number})` : ''}`}`);
  if (o.freight?.length) retL.push(`Freight billed: ${o.freight.map(r => `${rs(num(r.total_cost))} (${clean(r.month_year) || '—'}${num(r.charged_weight_courier) ? `, ${num(r.charged_weight_courier)} kg charged` : ''}${clean(r.zone) ? `, zone ${r.zone}` : ''})`).join('; ')}`);
  else if (o.freight) retL.push('Freight: not billed yet (no courier invoice line for this AWB)');
  // 6. customer (masked)
  const c = o.customer || {};
  const custBits = [c.phone && `phone ${maskPhone(c.phone)}`, c.email && maskEmail(c.email), (c.city || c.pin) && `${[c.city, c.pin].filter(Boolean).join(' ')}`,
    c.orders != null && (c.orders > 1 ? `repeat customer: ${plural(c.orders, 'D2C order')} since ${dl(c.first) || '—'}` : 'new customer (first D2C order in 400 days)')].filter(Boolean);
  // 7. tickets
  let tix = null;
  if (o.tickets) {
    const open = o.tickets.filter(t => !t.is_resolved && !/resolved|closed/i.test(t.status || '')).length;
    tix = o.tickets.length ? `**Support tickets (this customer):** ${o.tickets.length >= 10 ? '10+' : o.tickets.length} (${open} open) — ${o.tickets.slice(0, 3).map(ticketLine).join('; ')}${o.tickets.length > 3 ? `; +${o.tickets.length - 3} more` : ''}` : '**Support tickets:** none for this customer';
  }
  const src = o.sourceLine || SOURCE;
  const full = [head, ...(att.length ? ['', ...att] : []), ...(ord ? ['', ord] : []), ...(items.length ? ['', '**Items:**', '', ...items] : []), ...(shipL.length ? ['', ...shipL] : []),
    ...(retL.length ? ['', '**Returns / RTO / credit notes:**', ...retL.map(x => `- ${x}`)] : []), ...(custBits.length ? ['', `**Customer:** ${custBits.join(' · ')}`] : []), ...(tix ? ['', tix] : []),
    ...(o.notes?.length ? ['', ...o.notes] : []), '', `${src}.`];
  // WhatsApp: 1–4 only (attention ≤ 3, items ≤ 3, shipment headline + timeline)
  const waItems = o.lines?.length ? table(['SKU', 'Product', 'Qty', 'Price'], o.lines.slice(0, 3).map(l => [l.sku || '—', l.product || '—', indianInt(l.qty || 0), rs(l.price)])) : [];
  const wa = [head, ...(att.length ? ['', ...att.slice(0, 3).map(x => x.replace(/^⚠️ \*\*Needs attention:\*\* /, '⚠️ '))] : []), ...(flags.length > 3 ? [`+${flags.length - 3} more to check — reply 'details'`] : []),
    ...(ord ? ['', ord] : []), ...(waItems.length ? ['', ...waItems] : []), ...(o.lines?.length > 3 ? [`+${o.lines.length - 3} more items in details`] : []), ...(shipL.length ? ['', ...shipL.slice(0, 2)] : []), '', `${src}.`];
  return { text: full.join('\n'), waText: wa.join('\n'), flags, head };
}
export { isDelivered, isRto, eddOf, sourceStates, isTrue, daysF };
