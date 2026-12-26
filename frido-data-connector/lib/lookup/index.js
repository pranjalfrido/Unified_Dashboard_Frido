// Record-level lookups (24 Dec 2026), dashboard chat + WhatsApp: an order, AWB, customer, support ticket, GRN / PO, invoice,
// credit note, or the last N orders of a SKU, answered in code from fixed parameterised queries (lib/lookup/queries.js) on the
// tables the dashboard pages read. No model call; nothing PII leaves unmasked (lib/lookup/mask.js); access per area
// (lib/pageAccess.js checkLookup); a per-person rate limit. Logged by the caller as type + found + ms only.
//
//   lookupAnswer(text, { user, deps, now }) → null (not a lookup) | { text, tableKeys, meta: { type, found, denied?, limited? } }
//   deps: { bq(name, params) → rows, pg(name, params) → rows }
import { checkLookup } from '../pageAccess.js';
import { detectLookup, optionPick, wantsJourney } from './detect.js';
import { maskPhone, maskEmail, maskKey, phoneKey, emailKey } from './mask.js';
import { windowFor, refreshTail, beyondNewest, tailFresh } from './anchors.js';
import { day, dl, ds, rs, num, clean, isTrue, chName, human, indianInt, last4 } from './fmt.js';
import { orderCard, shipStatus, SOURCE } from './card.js';
import { journeyCard } from './journey.js';
import { returnLines as retDetail } from './reasons.js';

// ── rate limit and pending options (in memory, per person; nothing about the record is kept) ──
const PER_HOUR = Math.max(1, Number(process.env.NAVAI_LOOKUP_PER_HOUR) || 30);
const hits = new Map();      // person → [ms]
const pending = new Map();   // person → { at, options: [{ type, id, label }] }  (labels are masked)
const PENDING_MS = 15 * 60 * 1000;
const who = user => String(user?.email || user?.name || 'anon').toLowerCase();
export function rateLimited(user, now = Date.now()) {
  const k = who(user);
  const list = (hits.get(k) || []).filter(t => now - t < 3600e3);
  if (list.length >= PER_HOUR) { hits.set(k, list); return true; }
  list.push(now); hits.set(k, list);
  return false;
}
export function _resetLookups() { hits.clear(); pending.clear(); }

// ── small formatters (lib/lookup/fmt.js) ──
export { day };
const deny = (r, type) => ({ text: r.text, tableKeys: [], meta: { type, found: null, denied: true } });
const notFound = (what, hint) => ({ text: [`**No record found for ${what}.**`, hint || 'Check the id (order ids look like #MF2612345678, 403-1234567-1234567 or OD…; AWBs are the courier\'s tracking number).', '', 'Searched: orders of every date (since 2022), all ClickPost shipments, returns of the last 400 days.'].join('\n'), tableKeys: [], meta: { found: false } });

// ── date windows (cost: every table is read by partition; see queries.js) ──
const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const minIso = (a, b) => (a < b ? a : b);
// Tried in order until something is found: the id's own window (anchors), then a short default, then wider. Widening is rare
// (an id from a series that is not sequential, or an old record) and is counted in meta.widened.
// orders end in an ALL-TIME step (25 Dec 2026: the old last step was 800 days and 1.4 M older order lines were never searched;
// all dates cost ~200 MB on the two columns orderDays reads, vs ~165 MB for 800 days)
export const ALL_TIME_FROM = '2015-01-01';
export const LADDER = { orders: [14, 90, 'all'], awbs: [14], returnAwbs: [30, 400] };   // AWBs then: one all-time probe (awbDay)
// after the order: returns are read for RET_DAYS, a customer's tickets for TIX_DAYS (the returns feed is not clustered, so
// every extra day is billed; an old order with the default 200 days read ~48 MB of returns alone)
export const RET_DAYS = 75, TIX_DAYS = 60;
// the id's own window first, then every ladder window that the anchor window does not already cover (23 Dec 2026: an AWB's
// anchor window replaced the whole AWB ladder, so a miss there skipped the default 14 days)
// An id NEWER than every id known for its series (anchors file + tail) skips the anchor and the 90-day step: last 14 days,
// then all time.
const step = (d, today) => (d === 'all' ? { from: ALL_TIME_FROM, to: today, how: 'all' } : { from: addDays(today, -d), to: today, how: `${d}d` });
export function windows(kind, id, today) {
  if (kind === 'orders' && beyondNewest(kind, id).beyond) return [step(14, today), step('all', today)];
  const a = windowFor(kind, id, today);
  const ladder = LADDER[kind].map(d => step(d, today));
  return a ? [a, ...ladder.filter(w => !(a.from <= w.from && w.to <= a.to))] : ladder;
}
// An AWB as people type it: spaces, dashes, dots, quotes, lower case, a leading zero added or dropped by a spreadsheet.
// → the upper-cased forms to look for (the stored AWB is compared UPPER(TRIM(..)) in SQL).
export function awbVariants(id) {
  const core = String(id || '').toUpperCase().replace(/[\s.'"`_-]+/g, '');
  const out = new Set([String(id || '').toUpperCase().trim(), core]);
  if (/^\d+$/.test(core)) { out.add(core.replace(/^0+/, '')); if (core.length < 14) out.add(`0${core}`); }
  return [...out].filter(x => x && x.length >= 6).slice(0, 6);
}
const sameAwb = (a, ids) => ids.includes(String(a || '').toUpperCase().trim()) || ids.includes(String(a || '').toUpperCase().replace(/[\s.'"`_-]+/g, ''));
// keys (awb + order id + creation day) → the latest snapshot of each AWB, one partition per day, pruned by the order-id cluster
async function shipmentRows(ctx, keys) {
  const byDay = new Map();
  for (const k of keys) { const d = String(k.day).slice(0, 10); (byDay.get(d) || byDay.set(d, []).get(d)).push(k); }
  const days = [...byDay].slice(0, 3);
  return (await Promise.all(days.map(([day, ks]) => {
    const awbs = [...new Set(ks.map(k => k.awb))].slice(0, 10);
    const ids = ks.every(k => k.order_id) ? [...new Set(ks.map(k => k.order_id))].slice(0, 10) : [];
    return (ids.length ? ctx.deps.bq('shipDetail', { day, awbs, ids }) : ctx.deps.bq('shipDetailByAwb', { day, awbs })).then(rows => rows.map(r => ({ ...r, _day: day })));
  }))).flat();
}

// ── shipments: the forward shipment of an order ──
function forward(ships) {
  return [...ships].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .find(s => !/reverse|rvp/i.test(String(s.shipment_type || ''))) || ships[0] || null;
}
const ticketLine = t => `#${t.ticket_id} ${[clean(t.sub_category) || clean(t.disposition) || clean(t.ticket_type), clean(t.status) || (t.is_resolved ? 'Resolved' : 'Open')].filter(Boolean).join(' · ')} (${ds(t.created) || '—'}, ${clean(t.source) || '—'})`;
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map((h, i) => (i ? '---:' : '---')).join(' | ')} |`, ...rows.map(r => `| ${r.join(' | ')} |`)];
const istNowKey = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

// Sales-order lines → the card's order facts (lib/lookup/card.js)
function orderFacts(id, own, channel, ex) {
  const L = own[0] || {};
  const fin = clean(L.FinancialStatus);
  return {
    kind: 'order', id, channel, sub: clean(L.SubChannel), placed: day(L.OrderDate)?.iso || null, pay: clean(L.payment_type), financial: fin,
    refunded: isTrue(L.RefundStatus) || /refund/i.test(fin || ''), refundWords: /partial/i.test(fin || '') ? 'partly refunded' : 'refunded',
    value: own.reduce((a, l) => a + (num(l.SellingPrice_Inc_GST) || 0), 0), units: own.reduce((a, l) => a + (num(l.ItemQty) || 0), 0),
    orderStatus: clean(L.Order_Status), fulfilment: clean(L.FulfilmentStatus), ucStatus: clean(L.Unicommerce_Status), factDelivered: clean(L.Delivered_Date),
    cancelled: !!(clean(L.Cancelled_At) || /cancel/i.test(L.Order_Status || '')), cancelledAt: clean(L.Cancelled_At),
    lines: own.map(l => ({ sku: clean(l.masterskucode), product: clean(l.SubCategory), qty: num(l.ItemQty) || 0, price: num(l.SellingPrice_Inc_GST) })),
    exchanges: ex, returnReason: clean(L.Customer_Return_Reason), returnSubReason: clean(L.Customer_Sub_Reason), customerId: clean(L.CustomerId),
    customer: { city: clean(L.City), pin: clean(L.Pincode) },
  };
}
// the rest of a card: scan history, Amazon returns, zone, credit notes / freight (by access), customer + tickets (by access)
async function enrich(o, ctx, d0) {
  const s = o.ship, today = ctx.today, user = ctx.user, q = (name, p) => ctx.deps.bq(name, p).catch(() => null);
  const wantHist = s && (ctx.journey || clean(s.rto_mark_date) || num(s.out_for_delivery_attempts) > 0 || clean(s.reason_for_last_failed_delivery));
  const phone = s?.drop_phone, email = s?.drop_email;
  const ckeys = [phoneKey(phone), emailKey(email)].filter(Boolean);
  const canTix = checkLookup(user, 'ticket').ok, canCust = canTix || checkLookup(user, 'customer').ok;
  const pg = (name, p) => (ctx.deps.pg ? ctx.deps.pg(name, p).catch(() => null) : null);
  const [hist, mkt, zone, cn, freight, tix, cnt] = await Promise.all([
    wantHist ? q('shipHistory', { day: s._day || String(s.created_at || '').slice(0, 10), awbs: [s.awb] }) : null,
    /amazon/i.test(o.channel || '') && (/^(?:return|cir|rto)$/i.test(o.orderStatus || '') || ctx.journey) ? q('amazonReturns', { ids: [o.id] }) : null,
    s && !clean(s.zone_by_frido || s.zone) ? pg('zone', [s.awb]) : null,
    s && checkLookup(user, 'cn').ok ? pg('cnByAwb', [String(s.awb).toUpperCase()]) : null,
    s && o.kind === 'awb' && checkLookup(user, 'freight').ok ? pg('freight', [s.awb]) : null,
    canTix && ckeys.length ? q('ticketsByCustomer', { keys: ckeys, from: addDays(d0, -3), to: minIso(today, addDays(d0, TIX_DAYS)) }) : null,
    canCust && !ctx.journey && o.customerId && o.channel === 'Shopify' ? q('customerOrderCount', { cid: o.customerId, from: addDays(today, -CUSTOMER_DAYS), to: today }) : null,
  ]);
  o.hist = (hist || []).map(h => ({ ...h, at: h.scan_at ?? h.at }));
  o.mkt = mkt || [];
  if (zone?.[0]?.zone) s.zone = `${zone[0].zone} (courier bill)`;
  o.cn = cn || [];
  o.freight = freight;   // null = not looked up; [] = looked up, not billed
  o.tickets = canTix ? (ckeys.length ? (tix || []) : null) : null;
  o.customer = { ...(o.customer || {}), phone, email, city: o.customer?.city || clean(s?.drop_city), pin: o.customer?.pin || clean(s?.drop_pincode) };
  if (cnt?.[0] && num(cnt[0].n) > 0) { o.customer.orders = num(cnt[0].n); o.customer.first = cnt[0].first; }
  return o;
}
const render = (o, ctx, meta) => {
  const card = ctx.journey ? journeyCard(o, { today: ctx.today, nowKey: ctx.nowKey }) : orderCard(o, { today: ctx.today });
  return { text: card.text, waText: card.waText, tableKeys: ctx.journey ? [] : ['Qty', 'Price'], meta: { ...meta, ...(ctx.journey ? { journey: true } : {}), flags: card.flags.map(f => f.key) } };
};
export const CUSTOMER_DAYS = 400;

// ── order ──
async function orderLookup(c, ctx) {
  const ids = [...new Set(c.candidates.filter(x => x.type === 'order').map(x => x.id).concat(c.type === 'order' ? [c.id] : []))];
  const base = ids.find(i => /^#MF\d{9,10}$/.test(i)) || '';
  const today = ctx.today;
  // 1. order lines (and, when the id gave its own window, the shipment keys in the same wave)
  let lines = [], keys = [], tried = 0, keysDone = false;
  for (const w of windows('orders', c.id, today)) {
    tried++;
    const anchored = w.how === 'anchor';
    keysDone = anchored;
    if (w.how !== 'anchor') {   // a default / widened window: find the day(s) on two columns (14 days ≈ 5 MB, 90 ≈ 29 MB), then read full rows for those days only
      const days = (await ctx.deps.bq('orderDays', { ids, base, from: w.from, to: w.to })).map(r => String(r.d).slice(0, 10)).slice(0, 3);
      lines = (await Promise.all(days.map(d => ctx.deps.bq('orderLines', { ids, base, from: d, to: d })))).flat();
      if (lines.length) break;
      continue;
    }
    [lines, keys] = await Promise.all([
      ctx.deps.bq('orderLines', { ids, base, from: w.from, to: w.to }),
      anchored ? ctx.deps.bq('shipKeysByOrder', { ids, from: w.from, to: minIso(today, addDays(w.to, SHIP_KEY_DAYS)) }) : [],
    ]);
    if (lines.length || keys.length) break;
  }
  ctx.widened = Math.max(0, tried - 1);
  if (!lines.length && !keys.length) return null;
  const placed = lines.map(l => day(l.OrderDate)?.iso).filter(Boolean).sort()[0];
  // keys: from the order day to 21 days after (an order can wait well over the old 10 days for its AWB: #MF0224230118, 10 days)
  if (!keys.length && placed && !keysDone) keys = await ctx.deps.bq('shipKeysByOrder', { ids, from: addDays(placed, -1), to: minIso(today, addDays(placed, SHIP_KEY_DAYS)) });
  // 2. shipment detail (one partition per AWB creation day) + returns (created after the order)
  const d0 = placed || String(keys[0]?.day || today).slice(0, 10);
  const [ships, rets] = await Promise.all([
    keys.length ? shipmentRows(ctx, keys) : [],
    ctx.deps.bq('returns', { ids, awbs: [...new Set(keys.map(k => k.awb))], from: d0, to: minIso(today, addDays(d0, RET_DAYS)) }),
  ]);
  if (!lines.length && !ships.length) return null;
  const id = lines[0]?.OrderId?.replace(/_EX\d+.*$/, '') || ships[0]?.order_id || c.id;
  const own = lines.filter(l => l.OrderId === id);
  const ex = [...new Set(lines.filter(l => l.OrderId !== id).map(l => l.OrderId))];
  const channel = own[0]?.Channel || c.channel || (/^#(?:MF|FM)/.test(id) ? 'Shopify' : null);
  const acc = checkLookup(ctx.user, 'order', channel);
  if (!acc.ok) return deny(acc, 'order');
  const o = orderFacts(id, own, channel, ex);
  o.ship = forward(ships.filter(x => !x.order_id || x.order_id === id || ids.includes(x.order_id)));
  o.rets = rets;
  if (!own.length) o.notes = ['Not in the Sales order table yet (shipment found in ClickPost only).'];
  await enrich(o, ctx, d0);
  return render(o, ctx, { type: 'order', found: true, widened: ctx.widened });
}
export const SHIP_KEY_DAYS = 21;

// ── AWB ──
async function awbLookup(c, ctx) {
  const ids = awbVariants(c.id);
  const today = ctx.today;
  // a return pickup AWB (R…MFR) lives only in the returns feed
  if (/^R\d+MFR$/.test(c.id)) {
    let r = [], tried = 0;
    for (const d of LADDER.returnAwbs) { tried++; r = await ctx.deps.bq('returns', { ids: [], awbs: ids, from: addDays(today, -d), to: today }); if (r.length) break; }
    ctx.widened = tried - 1;
    return r.length ? returnAwb(r[0]) : null;
  }
  let keys = [], tried = 0;
  for (const w of windows('awbs', c.id, today)) {
    tried++;
    keys = await ctx.deps.bq('shipKeysByAwb', { awbs: ids, from: w.from, to: w.to });
    if (keys.length) break;
  }
  // no window (23 Dec 2026): stage 1 = ClickPost report, fulfilment, returns, Unicommerce, Myntra, Shopify (~480 MB);
  // stage 2 = every raw ClickPost partition + Amazon FBA (~1.2 GB), only when stage 1 found nothing
  let where = [];
  if (!keys.length) {
    tried++; where = await ctx.deps.bq('awbWhere', { awbs: ids });
    if (!where.length) { tried++; where = await ctx.deps.bq('awbWhereDeep', { awbs: ids }); }
    ctx.searchedAll = true;
    const days = [...new Set(where.filter(w => /^clickpost$|^fulfillment$|^shopify$|^unicommerce$/.test(w.src) && /^\d{4}-\d{2}-\d{2}/.test(w.day || '')).map(w => String(w.day).slice(0, 10)))].sort();
    if (days.length) keys = await ctx.deps.bq('shipKeysNear', { awbs: ids, from: addDays(days[0], -3), to: minIso(today, addDays(days.at(-1), 10)) });
    // ClickPost HAS the AWB (report table / raw feed) but not near that day: once more over ±45 days before saying anything else
    const cpDays = [...new Set(where.filter(w => w.src === 'clickpost' && /^\d{4}-\d{2}-\d{2}/.test(w.day || '')).map(w => String(w.day).slice(0, 10)))].sort();
    if (!keys.length && cpDays.length) { tried++; keys = await ctx.deps.bq('shipKeysNear', { awbs: ids, from: addDays(cpDays[0], -45), to: minIso(today, addDays(cpDays.at(-1), 45)) }); }
  }
  ctx.foundIn = [...new Set(where.map(w => w.src))];
  ctx.widened = Math.max(0, tried - 1);
  if (!keys.length) {
    // found only outside the ClickPost shipment feed: a return pickup, or a marketplace / aggregator record
    const ret = where.find(w => w.src === 'clickpost_returns');
    if (ret) { const r = await ctx.deps.bq('returns', { ids: [], awbs: ids, from: String(ret.day).slice(0, 10), to: minIso(today, addDays(String(ret.day).slice(0, 10), 2)) }); if (r.length) return forwardFromReturn(r, ids) || returnAwb(r[0]); }
    for (const src of ['fulfillment', 'unicommerce', 'myntra', 'shopify', 'amazon_fba']) {
      if (!where.some(w => w.src === src)) continue;
      const q = { fulfillment: 'awbDetailFulfil', unicommerce: 'awbDetailUc', myntra: 'awbDetailMyntra', shopify: 'awbDetailShop', amazon_fba: 'awbDetailFba' }[src];
      const d = (await ctx.deps.bq(q, { awbs: ids }))[0];
      if (d) return otherSourceAwb(d, src, ctx, ctx.foundIn);
    }
    return null;
  }
  const d0 = String(keys[0].day).slice(0, 10);
  const [ships, rets] = await Promise.all([shipmentRows(ctx, keys), ctx.deps.bq('returns', { ids: [], awbs: ids, from: d0, to: minIso(today, addDays(d0, RET_DAYS)) })]);
  const s = ships.find(x => sameAwb(x.awb, ids)) || ships.find(x => sameAwb(x.rto_awb, ids)) || null;
  if (!s) return rets.length ? returnAwb(rets[0]) : null;
  // the order behind the AWB (its Sales lines, when the person may see that channel): a few days around ClickPost's order date
  let o = { kind: 'awb', id: clean(s.order_id), channel: null, lines: [], customer: {} };
  const od = day(s.order_date)?.iso;
  if (clean(s.order_id) && od) {
    const lines = await ctx.deps.bq('orderLines', { ids: [s.order_id], base: '', from: addDays(od, -1), to: addDays(od, 1) }).catch(() => []);
    const own = (lines || []).filter(l => l.OrderId === s.order_id);
    const channel = own[0]?.Channel || null;
    if (own.length && checkLookup(ctx.user, 'order', channel).ok) o = { ...orderFacts(s.order_id, own, channel, []), kind: 'awb' };
    else if (own.length) o.notes = [`Order ${s.order_id}: items and value need ${chName(channel)} Sales access.`];
  }
  o.ship = s;
  o.rets = rets;
  await enrich(o, ctx, od || d0);
  const also = (ctx.foundIn || []).filter(x => x !== 'clickpost').map(x => SRC_LABEL[x]).filter(Boolean);
  o.sourceLine = 'Source: Logistics → Performance (ClickPost tracking)' + (o.lines.length ? ' + Sales orders' : '') + (o.cn?.length || o.freight ? ' + Logistics → Cost / credit notes' : '') + (o.tickets ? ' + Customer Support' : '') + (also.length ? `. Also found in: ${also.join(', ')}` : '');
  return render(o, ctx, { type: 'awb', found: true, widened: ctx.widened, foundIn: ctx.foundIn || ['clickpost'] });
}
// the AWB asked about is the forward AWB of a return pickup (the forward shipment itself is not in the feed)
function forwardFromReturn(rows, ids) {
  const r = rows.find(x => sameAwb(x.forward_awb, ids));
  if (!r) return null;
  return { text: [`**AWB ${r.forward_awb} · forward shipment of order ${clean(r.forward_order_id) || '—'} · a return pickup was raised**`,
    `Return AWB ${r.awb} (${clean(r.courier_partner) || 'courier'}) · ${human(r.clickpost_unified_status) || clean(r.return_status) || 'open'}`, '', ...retDetail(r).map(x => `- ${x}`), '',
    'The forward shipment is not in the ClickPost shipment feed; this is from the returns feed.', '', 'Source: Sales → Returns (ClickPost returns).'].join('\n'), tableKeys: [], meta: { type: 'awb', found: true, source: 'clickpost_returns' } };
}
const SRC_ORDER = ['clickpost', 'clickpost_returns', 'fulfillment', 'unicommerce', 'myntra', 'shopify', 'amazon_fba'];
const SRC_LABEL = { clickpost: 'ClickPost tracking (Logistics → Performance)', clickpost_returns: 'ClickPost returns (Sales → Returns)', fulfillment: 'Fulfilment (all couriers and aggregators)', unicommerce: 'Unicommerce sale orders', myntra: 'Myntra orders report', shopify: 'Shopify orders (waybill)', amazon_fba: 'Amazon FBA shipments' };
// foundIn = every source whose rows matched the AWB (stage 1 / 2): the answer names them all, and says "not in the ClickPost
// tracking feed" only when ClickPost was not one of them (Batch A item 8: it said so for an AWB that ClickPost did have).
function otherSourceAwb(d, src, ctx, foundIn = [src]) {
  const all = [...new Set([src, ...foundIn])].filter(x => SRC_LABEL[x]).sort((a, b) => SRC_ORDER.indexOf(a) - SRC_ORDER.indexOf(b));
  const inCp = all.includes('clickpost');
  const where = `Found in: ${all.map(x => SRC_LABEL[x]).join(', ')}.${inCp ? ' The ClickPost row has no tracking detail for it yet, so the details below are from ' + SRC_LABEL[src] + '.' : ' Not in the ClickPost tracking feed.'}`;
  const st = d.rto_marked ? `RTO ${ds(d.rto_marked) || ''}`.trim() : d.delivered ? `Delivered ${ds(d.delivered)}` : human(d.status) || clean(d.status) || 'status not recorded';
  const tl = [d.created && `Created ${dl(d.created)}`, d.picked && `Picked up / dispatched ${dl(d.picked)}`, d.delivered && `Delivered ${dl(d.delivered)}`, d.rto_marked && `RTO marked ${dl(d.rto_marked)}`].filter(Boolean);
  return { text: [`**AWB ${d.awb} · ${st}${clean(d.courier) ? ` · ${d.courier}` : ''}**`, [clean(d.order_id) && `Order ${d.order_id}`, clean(d.channel)].filter(Boolean).join(' · '),
    ...(tl.length ? ['', ...tl.map(x => `- ${x}`)] : []), '', where, '', `Source: ${all.map(x => SRC_LABEL[x]).join(' + ')}.`].join('\n'), tableKeys: [], meta: { type: 'awb', found: true, source: src, foundIn: all, widened: ctx.widened } };
}
function returnAwb(r) {
  return { text: [`**Return AWB ${r.awb} · ${human(r.clickpost_unified_status) || clean(r.return_status) || 'open'} · ${clean(r.courier_partner) || 'courier'}**`,
    [`Order ${clean(r.forward_order_id) || '—'}`, clean(r.Return_Type), clean(r.forward_awb) && `forward AWB ${r.forward_awb}`].filter(Boolean).join(' · '), '', ...retDetail(r).map(x => `- ${x}`), '', 'Source: Sales → Returns (ClickPost returns).'].join('\n'), tableKeys: [], meta: { type: 'awb', found: true } };
}

// ── customer (D2C: the Customer page's customers are Shopify customers) ──
async function customerLookup(c, ctx) {
  const phone = c.by === 'phone' ? String(c.id).replace(/\D/g, '').slice(-10) : '';
  const email = c.by === 'email' ? String(c.id).toLowerCase() : '';
  const cids = (await ctx.deps.bq('customerIds', { phone, email })).map(r => String(r.customer_id));
  const keys = [phone || null, email || null].filter(Boolean);
  const [orders, tix] = await Promise.all([cids.length ? ctx.deps.bq('customerOrders', { cids }) : [], checkLookup(ctx.user, 'ticket').ok ? ctx.deps.bq('ticketsByCustomer', { keys, from: addDays(ctx.today, -DAYS_CS), to: ctx.today }) : null]);
  const masked = phone ? `…${phone.slice(-4)}` : maskEmail(email);
  if (!orders.length && !tix?.length) return null;
  const live = orders.filter(o => !/cancel/i.test(o.Order_Status || ''));
  const spend = live.reduce((a, o) => a + (num(o.value) || 0), 0);
  const returned = orders.filter(o => /^(?:RTO|CIR)$/i.test(o.Order_Status || ''));
  const dates = orders.map(o => day(o.OrderDate)?.iso).filter(Boolean).sort();
  const open = (tix || []).filter(t => !t.is_resolved && !/resolved|closed/i.test(t.status || ''));
  const out = [`**Customer ${masked} · ${indianInt(orders.length)} order${orders.length === 1 ? '' : 's'} · ${rs(spend)} spent · ${orders.length > 1 ? 'repeat' : orders.length ? 'new (1 order)' : 'no D2C orders'}**`];
  if (orders.length) {
    out.push([`First order ${dl(dates[0])}`, `last ${dl(dates.at(-1))}`, `AOV ${live.length ? rs(spend / live.length) : '—'}`, `returns ${indianInt(returned.length)} of ${indianInt(orders.length)} (${(returned.length / orders.length * 100).toFixed(0)}%: RTO + CIR)`,
      `${indianInt(orders.length - live.length)} cancelled`].join(' · '));
    out.push('', '**Last 5 orders**', '', ...table(['Order', 'Date', 'Status', 'Value', 'City'], orders.slice(0, 5).map(o => [o.OrderId, ds(o.OrderDate) || '—', clean(o.Order_Status) || '—', rs(num(o.value)), clean(o.City) || '—'])));
  }
  if (tix) out.push('', tix.length ? `Support tickets: ${indianInt(tix.length)}${tix.length === 10 ? '+' : ''} (${indianInt(open.length)} open) — ${tix.slice(0, 3).map(ticketLine).join('; ')}.` : 'Support tickets: none.');
  out.push('', 'D2C (Shopify) orders of the last 800 days; returns % = orders that came back (RTO or customer return) ÷ orders. Contact details are masked.', '', 'Source: Customer (D2C orders) + Customer Support.');
  return { text: out.join('\n'), tableKeys: ['Value'], meta: { type: 'customer', found: true } };
}

// ── support ticket ──
async function ticketLookup(c, ctx) {
  const rows = await ctx.deps.bq('ticket', { id: String(c.id) });
  const t = rows[0];
  if (!t) return null;
  const ttr = num(t.ttr_hours);
  const out = [`**Ticket #${t.ticket_id} · ${clean(t.status) || (t.is_resolved ? 'Resolved' : 'Open')} · ${clean(t.source) || '—'}**`,
    [`Created ${dl(t.created) || '—'}`, day(t.resolved) && `resolved ${dl(t.resolved)}${ttr != null ? ` (${ttr < 48 ? `${ttr.toFixed(1)} h` : `${(ttr / 24).toFixed(1)} days`})` : ''}`, clean(t.sla_status) && `SLA ${t.sla_status}`, t.is_escalation && 'escalated'].filter(Boolean).join(' · '),
    [clean(t.group_name) && `Team ${t.group_name}`, clean(t.ticket_type) && `type ${t.ticket_type}`, clean(t.disposition) && `disposition ${t.disposition}`, [t.sub_category, t.sub_category_2].map(clean).filter(Boolean).join(' › ')].filter(Boolean).join(' · '),
    `Customer: ${maskKey(t.customer_key).replace(/\.$/, "")}.`];
  out.push('', 'Source: Customer → Support.');
  return { text: out.join('\n'), tableKeys: [], meta: { type: 'ticket', found: true } };
}

// ── GRN / PO / supplier invoice (Inventory → Inward) ──
async function grnLookup(c, ctx) {
  const rows = await ctx.deps.bq('grn', { id: c.id });
  if (!rows.length) return null;
  const grns = [...new Set(rows.map(r => r.GRNCode))];
  const recv = rows.reduce((a, r) => a + (num(r.QuantityReceived) || 0), 0), rej = rows.reduce((a, r) => a + (num(r.QuantityRejected) || 0), 0);
  const val = rows.reduce((a, r) => a + (num(r.ValuesofGoodsReceivedwithtaxes) || 0), 0);
  const r0 = rows[0];
  const isPo = grns.length > 1 || (r0.POCode === c.id && r0.GRNCode !== c.id);
  const head = isPo ? `**PO ${c.id} · ${grns.length} GRN${grns.length === 1 ? '' : 's'} · ${indianInt(recv)} units received · ${clean(r0.VendorName) || '—'}**`
    : `**GRN ${r0.GRNCode} · ${indianInt(recv)} units received · ${dl(r0.GRNDate) || '—'} · ${clean(r0.Facility) || '—'}**`;
  const by = new Map();
  for (const r of rows) { const k = r.ItemSkuCode; const e = by.get(k) || { name: clean(r.ItemTypeName), recv: 0, rej: 0 }; e.recv += num(r.QuantityReceived) || 0; e.rej += num(r.QuantityRejected) || 0; by.set(k, e); }
  const list = [...by].sort((a, b) => b[1].recv - a[1].recv);
  const out = [head, [clean(r0.VendorName) && `Vendor ${r0.VendorName}`, clean(r0.POCode) && `PO ${r0.POCode}${ds(r0.PODate) ? ` (${ds(r0.PODate)})` : ''}`, clean(r0.GRNInvoiceNo) && `invoice ${r0.GRNInvoiceNo}`,
    `${indianInt(rej)} rejected${recv + rej > 0 ? ` (${(rej / (recv + rej) * 100).toFixed(1)}%)` : ''}`, val ? `value ${rs(val)} incl. tax` : null].filter(Boolean).join(' · '), '',
    ...table(['SKU', 'Item', 'Received', 'Rejected'], list.slice(0, 25).map(([k, e]) => [k, e.name || '—', indianInt(e.recv), indianInt(e.rej)]))];
  if (list.length > 25) out.push('', `${list.length - 25} more SKUs.`);
  if (isPo) out.push('', `GRNs: ${grns.slice(0, 10).join(', ')}${grns.length > 10 ? ` +${grns.length - 10} more` : ''}.`);
  out.push('', 'Source: Inventory → Inward (Unicommerce GRN).');
  return { text: out.join('\n'), tableKeys: ['Received'], meta: { type: isPo ? 'po' : 'grn', found: true } };
}

// ── credit note (courier lost / damage / SLA CN) ──
async function cnLookup(c, ctx) {
  if (!ctx.deps.pg) return null;
  const rows = await ctx.deps.pg('cnByNumber', [c.id]);
  if (!rows.length) return null;
  const got = rows.reduce((a, r) => a + (num(r.cn_received_amt) || 0), 0), exp = rows.reduce((a, r) => a + (num(r.expected_cn) || 0), 0);
  return { text: [`**Credit note ${c.id} · ${rs(got)} received of ${rs(exp)} expected · ${rows.length} AWB${rows.length === 1 ? '' : 's'}**`, '',
    ...table(['AWB', 'Reason', 'Month', 'Expected', 'Received'], rows.map(r => [r.awb, r.reason, ds(r.month) || '—', rs(num(r.expected_cn)), r.cn_received_amt == null ? 'pending' : rs(num(r.cn_received_amt))])),
    '', 'Source: Documents → Logistics credit notes.'].join('\n'), tableKeys: ['Received'], meta: { type: 'cn', found: true } };
}

// ── last N orders of a SKU ──
async function skuOrders(c, ctx) {
  const rows = await ctx.deps.bq('skuOrders', { sku: c.id, n: c.n || 10 });
  if (!rows.length) return { text: `**No orders of ${c.id} in the last 90 days.**\n\nSource: Sales orders.`, tableKeys: [], meta: { type: 'sku_orders', found: false } };
  return { text: [`**Last ${rows.length} order${rows.length === 1 ? '' : 's'} of ${c.id}** · latest ${dl(rows[0].OrderDate)}`, '',
    ...table(['Order', 'Date', 'Channel', 'Qty', 'Price', 'Status'], rows.map(r => [r.OrderId, ds(r.OrderDate) || '—', chName(r.Channel), indianInt(num(r.ItemQty) || 0), rs(num(r.SellingPrice_Inc_GST)), clean(r.Order_Status) || '—'])),
    '', 'Last 90 days, all channels. Source: Sales orders.'].join('\n'), tableKeys: ['Qty'], meta: { type: 'sku_orders', found: true } };
}

const DAYS_CS = 365;   // a customer's tickets: last year
// An order id newer than the newest order BigQuery has for its series: say it is not synced yet (with the table's last refresh
// time) instead of "no record". Only after every window (incl. all time) found nothing.
export const TAIL_WAIT_MS = 3000;
export const SYNC_NOTE = 'Orders reach the dashboard data once a day, around 08:30 IST, so a new order can take up to ~24 hours to appear';
const istTime = iso => { const t = Date.parse(iso); if (!Number.isFinite(t)) return null; const d = new Date(t + 5.5 * 3600e3); return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} IST`; };
async function notSynced(id, ctx) {
  const b = beyondNewest('orders', id);
  if (!b.beyond) return null;
  let last = null;
  try { last = istTime(String((await ctx.deps.bq('ordersRefreshed', { table: 'fact_all_platform_sales_report' }))[0]?.t || '')); } catch { /* the note still stands */ }
  const sure = tailFresh();
  return {
    text: [
      sure ? `**Order ${id} is not synced yet.**` : `**Order ${id} may not be synced yet.**`,
      `It is newer than the newest order of its series in the dashboard data (${dl(b.newest) || b.newest}). ${SYNC_NOTE}${last ? ` (last refresh: ${last})` : ''}.`,
      '', 'Searched: orders of every date (since 2022). Ask again after the next refresh, or check the order in Shopify.',
    ].join('\n'),
    tableKeys: [], meta: { type: 'order', found: false, notSynced: true, sure, widened: ctx.widened },
  };
}

const FLOW = { order: orderLookup, invoice: invoiceLookup, awb: awbLookup, customer: customerLookup, ticket: ticketLookup, grn: grnLookup, po: grnLookup, cn: cnLookup, sku_orders: skuOrders };
async function invoiceLookup(c, ctx) {
  const ships = await ctx.deps.bq('shipments', { ids: [c.id] });
  const s = ships.find(x => String(x.invoice_number || '').toUpperCase() === c.id);
  if (s?.order_id) return orderLookup({ type: 'order', id: s.order_id, candidates: [{ type: 'order', id: s.order_id }] }, ctx);
  return grnLookup({ type: 'grn', id: c.id }, ctx);   // a supplier invoice on a GRN
}
const LABEL = { order: 'an order', awb: 'an AWB (shipment)', customer: 'a customer', ticket: 'a support ticket', grn: 'a GRN', po: 'a purchase order', invoice: 'an invoice', cn: 'a credit note' };
const optLabel = (x, r) => {
  const head = String(r.text.split('\n')[0]).replace(/\*\*/g, '');
  return `${LABEL[x.type] || x.type}: ${head}`;
};

// Several systems could hold the id: run each, and either answer the one that matched or list the matches as options.
async function resolve(d, ctx) {
  const byType = new Map();
  for (const x of d.candidates) { if (!byType.has(x.type)) byType.set(x.type, { ...x, candidates: d.candidates.filter(y => y.type === x.type) }); }
  const tries = [...byType.values()].filter(x => checkLookup(ctx.user, x.type).ok);
  if (!tries.length) { const t0 = [...byType.keys()][0]; return deny(checkLookup(ctx.user, t0), t0); }
  const all = await Promise.all(tries.map(async x => ({ x, r: await FLOW[x.type](x, ctx) })));
  const got = all.filter(g => g.r && !g.r.meta?.denied && g.r.meta?.found !== false);
  if (!got.length && all.some(g => g.r?.meta?.denied)) return all.find(g => g.r?.meta?.denied).r;
  if (!got.length) return null;
  if (got.length === 1) return got[0].r;
  const options = got.map((g, i) => ({ type: g.x.type, id: g.x.id, by: g.x.by, label: `${i + 1}. ${optLabel(g.x, g.r)}` }));
  pending.set(who(ctx.user), { at: Date.now(), options });
  return { text: [`**This id matches ${got.length} records.** Which one did you mean?`, '', ...options.map(o => o.label), '', 'Reply with the number.'].join('\n'), tableKeys: [], meta: { type: 'ambiguous', found: true, options: got.length } };
}

export async function lookupAnswer(text, { user, deps }) {
  // a number reply to the options just shown
  const pick = optionPick(text);
  let d = null;
  if (pick) {
    const p = pending.get(who(user));
    if (!p || Date.now() - p.at > PENDING_MS || !p.options[pick - 1]) return null;
    const o = p.options[pick - 1];
    pending.delete(who(user));
    d = { type: o.type, id: o.id, by: o.by, candidates: [{ type: o.type, id: o.id, by: o.by }] };
  } else d = detectLookup(text);
  if (!d) return null;
  const type = d.type;
  if (type !== 'ambiguous') {
    const acc = checkLookup(user, type);
    if (!acc.ok) return deny(acc, type);
  }
  if (rateLimited(user)) return { text: `You've reached the lookup limit (${PER_HOUR} an hour). Try again later.`, tableKeys: [], meta: { type, found: null, limited: true } };
  const ctx = { user, deps, today: deps.today || istToday(), nowKey: deps.nowKey || istNowKey(), widened: 0, journey: !pick && wantsJourney(text) };
  // newer ids than the anchors file: kept current every 6 h (startTailRefresh); an order id beyond everything known waits up
  // to TAIL_WAIT_MS for a fresh read, so its window (and the "not synced yet" answer) uses today's data
  const fresh = refreshTail(deps, Date.now(), { force: type === 'order' && beyondNewest('orders', d.id).beyond });
  if (fresh && type === 'order' && beyondNewest('orders', d.id).beyond) await Promise.race([fresh, new Promise(res => setTimeout(res, TAIL_WAIT_MS).unref?.())]);
  const r = type === 'ambiguous' ? await resolve(d, ctx) : await FLOW[type](d, ctx);
  if (r) return { ...r, meta: { type, ...r.meta } };
  if (type === 'order') { const ns = await notSynced(d.id, ctx); if (ns) return ns; }
  if (type === 'awb') return { text: [`**No record found for AWB ${d.id}.**`, 'Searched every date in: ClickPost shipments (incl. RTO AWBs) and returns, fulfilment (all couriers and aggregators), Unicommerce, Myntra, Shopify waybills and Amazon FBA. Check the number with the courier.'].join('\n'), tableKeys: [], meta: { type, found: false, widened: ctx.widened, searchedAll: !!ctx.searchedAll } };
  const what = type === 'customer' ? (d.by === 'email' ? `customer ${maskEmail(d.id)}` : `customer ${maskPhone(d.id)}`) : `${LABEL[type] ? LABEL[type].replace(/^an? /, '') : 'id'} ${d.id}`;
  return { ...notFound(what), meta: { type, found: false, widened: ctx.widened } };
}
