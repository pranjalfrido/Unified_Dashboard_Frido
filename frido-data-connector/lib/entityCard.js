// Entity cards (NavAI analyst framework D1, 25 Dec 2026): one template for every "how is <thing> doing" answer —
// order, AWB, customer, product / SKU, channel, courier, warehouse, vendor, campaign. Same order every time:
//   1. ⚠️ Needs attention — what is wrong + the action (left out when nothing is)
//   2. Key numbers — value, the comparison (previous like-for-like period and / or the benchmark), good / bad
//   3. Likely reason — computed from the numbers, never guessed ("no clear driver in this data" when none)
//   4. Suggested action
//   5. Sources (page + file + as-of)
// WhatsApp shows the attention line, up to 5 numbers, the reason and the action (≤ ~900 chars); "details" sends the rest.
// renderCard() is shared; courierCard / channelCard are built here from the hourly snapshot (no BigQuery, no model).
// The order / AWB card (lib/lookup/card.js) follows the same order; product P&L (lib/pnlLane.js), stock (lib/inventoryProducts.js)
// and purchase cost (lib/purchaseCost.js) keep their own builders with the same sections (docs/PULSE_PLAYBOOK.md 2q).
import { resolveDateRange } from './dateRange.js';
import { normalizeText } from './normalize.js';
import { CHANNEL_WORDS, channelLabel } from './channels.js';
import { formatRupees, indianInt } from './format.js';
import { logisticsAction } from './logisticsAction.js';

export const WA_CARD_MAX = 900;
const GOOD = '🟢', BAD = '🔴', SAME = '⚪';

// ── the template ──
// numbers: [{ label, value, vs: [{ label, value, verdict: 'good' | 'bad' | 'same' }] }]
export function renderCard({ title, attention = [], numbers = [], reason = null, action = null, sources = [], extra = [] }) {
  const att = attention.map(a => `⚠️ **Needs attention:** ${a.line}${a.action ? ` **Action:** ${a.action}` : ''}`);
  const mark = v => (v === 'good' ? GOOD : v === 'bad' ? BAD : SAME);
  const vsText = n => (n.vs || []).filter(x => x && x.value != null).map(x => `${mark(x.verdict)} ${x.label} ${x.value}`).join(' · ');
  const table = numbers.length ? ['| Metric | Value | Compared with |', '|---|---|---|', ...numbers.map(n => `| ${n.label} | ${n.value} | ${vsText(n) || '—'} |`)] : [];
  const src = sources.length ? `_Source: ${sources.join(' · ')}_` : '';
  const text = [`**${title}**`, ...(att.length ? ['', ...att] : []), ...(table.length ? ['', ...table] : []),
    ...(reason ? ['', `**Likely reason:** ${reason}`] : []), ...(action ? [`**Suggested action:** ${action}`] : []),
    ...extra.flatMap(e => ['', e]), ...(src ? ['', src] : [])].join('\n');
  // WhatsApp: same order, lines not a table; numbers dropped from the end until it fits
  const waLine = n => `• ${n.label}: ${n.value}${vsText(n) ? ` (${vsText(n)})` : ''}`;
  const build = k => [`*${title}*`, ...att.slice(0, 2).map(a => a.replace(/\*\*/g, '*')), ...numbers.slice(0, k).map(waLine),
    ...(reason ? [`Likely reason: ${reason}`] : []), ...(action ? [`Action: ${action}`] : []), ...(src ? [src] : [])].join('\n');
  let k = Math.min(5, numbers.length), waText = build(k);
  while (waText.length > WA_CARD_MAX && k > 1) waText = build(--k);
  return { text, waText };
}

// the shape every card must have (tests + the scorecard): title, attention before numbers, a source line
export function cardShape(text) {
  const t = String(text || '');
  const iAtt = t.indexOf('Needs attention'), iNum = t.indexOf('| Metric |'), iSrc = t.search(/_Source: /);
  return { title: /^\*\*[^*]+\*\*/.test(t), attentionFirst: iAtt < 0 || iNum < 0 || iAtt < iNum, numbers: iNum >= 0, source: iSrc >= 0 };
}

// ── "how is X doing" ──
const DOING = /\bhow\s+(?:is|are|was|were|'s)\s+(.+?)\s+(?:doing|performing|going|looking|trending)\b|\b(.+?)\s+(?:kaisa|kaise|kaisi)\s+(?:chal|perform|ja)\w*|\b(?:performance|scorecard|health ?check|overview|summary|report card)\s+(?:of|for)\s+(.+)|^\s*(.+?)\s+(?:performance|scorecard|overview|report card)\b/i;
export const COURIERS = [['bluedart', 'Bluedart', /\bblue ?dart\b/i], ['delhivery', 'Delhivery', /\bdelhivery\b/i], ['shadowfax', 'Shadowfax', /\bshadowfax\b/i], ['xpressbees', 'Xpressbees', /\bxpress ?bees\b/i], ['ekart', 'Ekart', /\bekart\b/i], ['dtdc', 'DTDC', /\bdtdc\b/i]];
const CARD_CHANNELS = new Set(['d2c', 'amazon', 'flipkart', 'myntra', 'blinkit', 'zepto', 'instamart', 'ebo', 'cred', 'firstcry', 'offline']);
export function wantsEntityCard(text) {
  const raw = String(text || ''), n = normalizeText(raw);
  const m = DOING.exec(raw) || DOING.exec(n);
  if (!m) return null;
  const subject = (m[1] || m[2] || m[3] || m[4] || '').trim();
  if (!subject || subject.split(/\s+/).length > 5) return null;
  const sl = subject.toLowerCase();
  const c = COURIERS.find(([, , re]) => re.test(sl));
  if (c) return { kind: 'courier', id: c[0], name: c[1] };
  const ch = CHANNEL_WORDS.find(([id, re]) => CARD_CHANNELS.has(id) && re.test(sl));
  if (ch) return { kind: 'channel', id: ch[0], name: channelLabel(ch[0]) };
  return null;
}

const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, k) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return iso(d); };
const span = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1;
function periodOf(text, now) {
  const r = resolveDateRange(normalizeText(String(text || '')), now);
  return r && r.start && !r.empty && r.kind !== 'compare' && r.kind !== 'today' ? r : resolveDateRange('this month', now);
}
const pct = v => `${(+v).toFixed(2)}%`;
const fmtV = (v, unit) => (unit === 'pct' ? pct(v) : unit === 'days' ? `${(+v).toFixed(2)} days` : unit === 'x' ? `${(+v).toFixed(2)}x` : unit === 'inr' ? formatRupees(v) : indianInt(Math.round(v)));
const asOf = e => (e?.asOf ? new Date(e.asOf).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : null);

// ── courier card (Logistics > Performance, forward shipments) ──
const COURIER_METRICS = [
  ['shipments', 'Shipments', 'count', null], ['delivered_pct', 'Delivered %', 'pct', 'low'], ['rto_pct', 'RTO %', 'pct', 'high'],
  ['ndr_pct', 'NDR % (first attempt failed)', 'pct', 'high'], ['fasr_pct', 'First-attempt success', 'pct', 'low'], ['s2d_days', 'Shipped → delivered', 'days', 'high'],
];
const verdict = (v, ref, bad, tol) => (ref == null || !Number.isFinite(+ref) || !bad ? 'same' : Math.abs(v - ref) < tol ? 'same' : (bad === 'high' ? v > ref : v < ref) ? 'bad' : 'good');
export function courierCard(snap, want, { text = '', now = new Date() } = {}) {
  const r = periodOf(text, now);
  // the snapshot keeps fixed ranges (MTD, last month, the same days before …): the asked range if present, else MTD
  const keyFor = (m, sc, s, e) => `${m}|${sc}|${s}..${e}`;
  const E = snap?.entries || {};
  let s = r.start, e = r.end;
  if (!E[keyFor('rto_pct', `courier:${want.id}`, s, e)]) {
    const mtd = Object.keys(E).filter(k => k.startsWith(`rto_pct|courier:${want.id}|`)).map(k => k.split('|')[2]).sort().pop();
    if (!mtd) return { ok: false, reason: `no ${want.name} rows in the snapshot` };
    [s, e] = mtd.split('..');
  }
  const len = span(s, e), ps = addDays(s, -len), pe = addDays(s, -1);
  const sc = `courier:${want.id}`;
  const numbers = [], attention = [], worse = [];
  // RTO / delivered % of recent days are still moving (RTOs arrive 1–3 weeks after dispatch): for a period ending in the last
  // 21 days they are judged against all couriers (same days), never against the earlier period; delivered % gets no colour
  const young = (now.getTime() - Date.parse(`${e}T00:00:00Z`)) / 864e5 < 21;
  const MATURING = new Set(['rto_pct', 'delivered_pct', 'ndr_pct']);
  for (const [m, label, unit, bad0] of COURIER_METRICS) {
    const bad = young && m === 'delivered_pct' ? null : bad0;
    const cur = E[keyFor(m, sc, s, e)];
    if (!cur || !Number.isFinite(+cur.v)) continue;
    const all = E[keyFor(m, 'forward', s, e)], prev = E[keyFor(m, sc, ps, pe)];
    const tol = unit === 'pct' ? 0.3 : unit === 'days' ? 0.1 : Infinity;
    const vAll = verdict(+cur.v, all?.v, bad, tol), vPrev = verdict(+cur.v, prev?.v, bad, tol);
    numbers.push({ label, value: fmtV(cur.v, unit), vs: [
      ...(all && m !== 'shipments' ? [{ label: 'all couriers', value: fmtV(all.v, unit), verdict: vAll }] : []),
      ...(prev ? [{ label: `${ps.slice(5)}–${pe.slice(5)}`, value: fmtV(prev.v, unit), verdict: m === 'shipments' || (young && MATURING.has(m)) ? 'same' : vPrev }] : []),
    ] });
    if (vAll === 'bad') worse.push(m);
    if (vAll === 'bad' && ['rto_pct', 'ndr_pct'].includes(m)) {
      const act = logisticsAction({ snap, metric: m, scope: sc, entry: cur });
      if (act) attention.push({ line: act.line.replace(/ — raise it.*$/, ''), action: 'raise it with the courier or move volume to the best courier on these lanes.' });
    }
  }
  if (!numbers.length) return { ok: false, reason: 'no numbers for that range' };
  // delivered % month to date counts parcels still moving: never an attention line on its own (lib/logisticsAction.js)
  const reason = worse.includes('ndr_pct') && worse.includes('rto_pct') ? 'first attempts are failing (NDR above all couriers) and those parcels turn into RTOs'
    : worse.includes('rto_pct') ? 'RTO is above all couriers while first attempts are not worse — check RTO reasons (customer refused / shipper request) for this courier'
      : worse.includes('s2d_days') ? 'slower transit than the other couriers' : worse.length ? `${worse.map(w => COURIER_METRICS.find(x => x[0] === w)[1]).join(', ')} worse than all couriers` : null;
  const action = attention[0]?.action || (worse.length ? `review ${want.name}'s lanes for ${worse.map(w => COURIER_METRICS.find(x => x[0] === w)[1]).join(' / ')}` : 'nothing to change: at or better than all couriers.');
  const cur0 = E[keyFor('rto_pct', sc, s, e)];
  const extra = young ? ['_Recent days: RTO and delivered % are still moving (RTOs arrive 1–3 weeks after dispatch), so they are judged against all couriers on the same days, not against the earlier period._'] : [];
  const card = renderCard({ extra, title: `${want.name} · ${s === e ? s : `${s} to ${e}`} (forward shipments)`, attention, numbers, reason: reason || 'no clear driver: in line with all couriers.', action,
    sources: [`Logistics > Performance (logistics-data-forward, by AWB date, today's status)`, ...(asOf(cur0) ? [`as of ${asOf(cur0)}`] : [])] });
  return { ok: true, kind: 'courier', ...card, metric: 'rto_pct', scope: sc, range: { start: s, end: e }, entry: cur0 };
}

// ── channel card (Sales page totals from the snapshot; the same days before = the like-for-like comparison) ──
function sumDays(E, m, ch, s, e) {
  let v = 0, n = 0;
  for (let d = s; d <= e; d = addDays(d, 1)) { const x = E[`${m}|${ch}|${d}..${d}`]; if (x && Number.isFinite(+x.v)) { v += +x.v; n++; } }
  return n === span(s, e) ? v : null;
}
export function channelCard(snap, want, { text = '', now = new Date(), canSee = null } = {}) {
  const r = periodOf(text, now), E = snap?.entries || {}, ch = want.id;
  const s = r.start, e = r.end, len = span(s, e);
  // previous like-for-like: a whole month → the whole month before; otherwise the same days of the month before / the days before
  let ps, pe;
  if (r.kind === 'month' || r.kind === 'last_month') { const d = new Date(`${s}T00:00:00Z`); ps = iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1))); pe = addDays(s, -1); }
  else if (r.kind === 'mtd') { const d = new Date(`${s}T00:00:00Z`); ps = iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1))); pe = addDays(ps, len - 1); }
  else { ps = addDays(s, -len); pe = addDays(s, -1); }
  const get = (m, a, b) => { const x = E[`${m}|${ch}|${a}..${b}`]; return x && Number.isFinite(+x.v) ? +x.v : sumDays(E, m, ch, a, b); };
  const gross = get('gross_revenue', s, e), orders = get('orders', s, e);
  if (gross == null) return { ok: false, reason: `no ${want.name} sales for ${s}..${e} in the snapshot` };
  const pGross = get('gross_revenue', ps, pe), pOrders = get('orders', ps, pe);
  const chg = (a, b) => (a != null && b ? (a - b) / b * 100 : null);
  const dG = chg(gross, pGross), dO = chg(orders, pOrders);
  const aov = orders ? gross / orders : null, pAov = pOrders ? pGross / pOrders : null, dA = chg(aov, pAov);
  const pl = `${ps.slice(5)}–${pe.slice(5)}`;
  const v = d => (d == null ? 'same' : d <= -5 ? 'bad' : d >= 5 ? 'good' : 'same');
  const pc1 = d => `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}%`;
  const sd = d => (d == null ? '' : ` (${pc1(d)})`);
  const numbers = [
    { label: 'Gross revenue', value: formatRupees(gross), vs: pGross != null ? [{ label: pl, value: formatRupees(pGross) + sd(dG), verdict: v(dG) }] : [] },
    ...(orders != null ? [{ label: 'Orders', value: indianInt(orders), vs: pOrders != null ? [{ label: pl, value: indianInt(pOrders) + sd(dO), verdict: v(dO) }] : [] }] : []),
    ...(aov != null ? [{ label: 'AOV', value: formatRupees(aov), vs: pAov != null ? [{ label: pl, value: formatRupees(pAov) + sd(dA), verdict: v(dA) }] : [] }] : []),
  ];
  const net = E[`net_revenue|${ch}|${s}..${e}`];
  if (net && Number.isFinite(+net.v)) numbers.push({ label: 'Net revenue', value: formatRupees(net.v), vs: [] });
  if (ch === 'd2c') {
    const roas = E[`roas_d2c|d2c|${s}..${e}`], ret = E[`return_pct_d2c|d2c|${s}..${e}`];
    // canSee(metric): the person's page access per metric (lib/fastPath.js); ROAS needs Ads / Customers, returns need Sales
    const can = m => (typeof canSee === 'function' ? canSee(m) : true);
    if (roas && can('roas_d2c')) numbers.push({ label: 'ROAS', value: fmtV(roas.v, 'x'), vs: [] });
    if (ret && can('return_pct_d2c')) numbers.push({ label: 'Return % (RTO + CIR + cancel)', value: pct(ret.v), vs: [] });
  }
  const attention = dG != null && dG <= -10 ? [{ line: `${want.name} gross revenue is down ${Math.abs(dG).toFixed(1)}% against ${pl}.`, action: `ask "top 10 ${want.name} products by gross revenue ${r.kind === 'mtd' ? 'this month' : 'last month'}" to see which products fell.` }] : [];
  const reason = dG == null ? 'no like-for-like period in the snapshot to compare with.'
    : Math.abs(dG) < 5 ? 'in line with the previous period.'
      : dO != null && dA != null ? (Math.abs(dO) >= Math.abs(dA) ? `mostly ${dO < 0 ? 'fewer' : 'more'} orders (${pc1(dO)}); order value ${pc1(dA)}` : `mostly order value (AOV ${pc1(dA)}: price, discount or mix); orders ${pc1(dO)}`)
        : null;
  const action = attention[0]?.action || (dG != null && dG >= 10 ? 'keep stock of the growing products covered (ask "critical and low SKUs").' : 'nothing urgent from the totals.');
  const src = E[`gross_revenue|${ch}|${s}..${e}`] || E[`gross_revenue|${ch}|${e}..${e}`];
  const card = renderCard({ title: `${want.name} · ${s === e ? s : `${s} to ${e}`}`, attention, numbers, reason, action,
    sources: ['Sales page (pnl-data / daily sales)', ...(asOf(src) ? [`as of ${asOf(src)}`] : [])] });
  return { ok: true, kind: 'channel', ...card, metric: 'gross_revenue', scope: ch, range: { start: s, end: e }, entry: src || { source: 'pnl-data' } };
}

export function entityCardAnswer(snap, text, opts = {}) {
  const want = wantsEntityCard(text);
  if (!want) return { ok: false, reason: 'not an entity card' };
  return want.kind === 'courier' ? courierCard(snap, want, { ...opts, text }) : channelCard(snap, want, { ...opts, text });
}

// "and Bluedart?" / "aur Amazon?" right after a card question: the same card for the new courier / channel (same period words)
export function cardFollowUp(text, priorUserText) {
  const t = String(text || '').trim();
  if (!priorUserText || t.split(/\s+/).length > 4 || wantsEntityCard(t)) return null;
  const was = wantsEntityCard(priorUserText);
  if (!was) return null;
  const m = /^\s*(?:and|aur|what about|how about|or)?\s*(.+?)\s*(?:ka|ki|ke|ko)?\s*[?.!]*\s*$/i.exec(t);
  if (!m) return null;
  const subj = m[1].toLowerCase();
  const c = COURIERS.find(([, , re]) => re.test(subj));
  const ch = !c && CHANNEL_WORDS.find(([id, re]) => CARD_CHANNELS.has(id) && re.test(subj));
  if (!c && !ch) return null;
  const name = c ? c[1] : channelLabel(ch[0]);
  const re = was.kind === 'courier' ? COURIERS.find(x => x[0] === was.id)[2] : CHANNEL_WORDS.find(([id]) => id === was.id)[1];
  const swapped = String(priorUserText).replace(new RegExp(re.source, 'i'), name);
  return swapped !== priorUserText ? swapped : null;
}
