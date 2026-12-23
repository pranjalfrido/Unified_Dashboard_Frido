// Fast lane: a simple metric question → metric + scope + date range → snapshot lookup → a fixed-format answer, with no
// model call. Strict by design: any word it does not understand (a product, a filter, a second metric, "why", "vs",
// "by courier" …) and it declines, and the question goes to the full agent unchanged. Pure: no I/O.
//   parseQuestion(text, now)                → { metric, scope, range } | { decline: reason }
//   fastAnswer(snapshot, text, { now }) → { ok: true, text, entry, … } | { ok: false, reason }
import { resolveDateRange, rangeLabel } from './dateRange.js';
import { formatRupees } from './format.js';
import { istTime } from './dates.js';
import { METRICS, CHANNEL_LABEL, entryKey, maxAgeHours } from './snapshot.js';

// Metric phrases, most specific first. Each: [metric id, regex source]. Matched on the normalised question.
const P = [
  ['z_rto_share_of_rto', String.raw`(?:zero[- ]?attempt rto|z-?rto)(?: %)? (?:share|%) of (?:all )?rto|share of rto (?:that (?:is|was) )?zero[- ]?attempt`],
  ['z_rto_pct', String.raw`z-?rto(?: %| rate)?|zero[- ]?attempt rto(?: %| rate)?`],
  ['ndr_resolved_pct', String.raw`ndr resolved(?: %| rate)?`],
  ['ndr_pct', String.raw`ndr(?: %| rate)?|non[- ]?delivery report rate|non[- ]?delivery rate`],
  ['fasr_pct', String.raw`fasr(?: %)?|first[- ]attempt success rate|first[- ]attempt delivery rate`],
  ['rasr_pct', String.raw`rasr(?: %)?|re-?attempt success rate`],
  ['multi_att_del_pct', String.raw`multi[- ]?attempt delivered(?: %)?|delivered after more than one attempt,? share of shipments`],
  ['edd_breach_pct', String.raw`edd breach(?: %| rate)?|share of delivered shipments that missed the promised date`],
  ['rto_tat_days', String.raw`(?:avg |average )?rto tat|average rto mark to rto delivered time(?: \(days\))?`],
  ['intransit_buckets', String.raw`in-?transit tat buckets|s2d buckets|tat buckets`],
  ['s2d_days', String.raw`(?:avg |average )?s2d|average shipped to delivered time(?: \(days\))?`],
  ['o2d_days', String.raw`(?:avg |average )?o2d|average order to delivered time(?: \(days\))?`],
  ['processing_days', String.raw`(?:avg |average )?processing tat|average order to awb processing time(?: \(days\))?`],
  ['pickup_days', String.raw`(?:avg |average )?pickup tat|average awb to pickup time(?: \(days\))?`],
  ['rto_value_pct_d2c', String.raw`rto % by value|rto share of revenue|rto % of revenue`],
  ['rto_pct', String.raw`rto(?: %| rate)?|return to origin(?: rate| %)?`],
  ['delivered_pct', String.raw`delivery %|delivery rate|delivered %|delivered share of shipments`],
  ['cancel_pct', String.raw`cancel %|cancelled shipment rate|shipment cancel(?:lation)? rate`],
  ['cir_value', String.raw`cir value|customer[- ]initiated return value`],
  ['cir_pct_d2c', String.raw`cir %|customer[- ]initiated return rate(?: on d2c)?`],
  ['return_pct_d2c', String.raw`overall return rate(?: \(rto \+ cir \+ cancellations\))?|returns? %|returns? rate|returns? percentage|returns?(?= (?:breakdown|break down|split))`],
  ['ltv_cac_d2c', String.raw`ltv ?: ?cac|ltv to cac(?: ratio)?|(?:12-month )?lifetime value to acquisition cost ratio`],
  ['roas_d2c', String.raw`roas|return on ad spend`],
  ['cac_d2c', String.raw`cac|customer acquisition cost`],
  ['repeat_revenue_pct_d2c', String.raw`repeat revenue(?: %| share)?|share of d2c revenue from returning customers`],
  ['repeat_rate_d2c', String.raw`repeat(?: customer)? rate|share of d2c customers who bought before`],
  ['total_ad_spend', String.raw`total ad spend|ad spend|total advertising spend(?: across all platforms)?|advertising spend`],
  ['net_revenue', String.raw`net revenue|net sales|sales after cancellations, rto, returns and cir,? ex gst`],
  ['gross_revenue_ex_gst', String.raw`gross revenue ex gst|gross sales ex gst|revenue ex gst`],
  ['gross_revenue', String.raw`gross revenue|gross sales|total sales including gst|total sales|revenue|sales`],
  ['aov', String.raw`aov|average order value`],
  ['asp', String.raw`asp|average selling price(?: per unit)?`],
  ['orders', String.raw`orders|order count|number of orders`],
  ['units', String.raw`units(?: sold)?`],
  // 22 Dec 2026 (registry test): "shipments this month", "Delhivery shipments" (Logistics > Performance, forward)
  ['shipments', String.raw`shipments|shipment count|number of shipments|total shipments`],
  ['new_customers_d2c', String.raw`new customers|new customer count`],
  ['doi', String.raw`doi|days of inventory(?: do we have)?|days of stock`],
  ['critical_low_skus', String.raw`skus are critically low|critically low skus|critical (?:and |& )?low skus`],
  ['dead_stock_units', String.raw`dead stock`],
].map(([id, src]) => [id, new RegExp(`(?<![\\w-])(?:${src})(?![\\w])`)]);

// One phrase per metric that the parser maps back to it (used by the Haiku router; test-fast-lane checks each).
export const CANON = {
  z_rto_share_of_rto: 'zero-attempt rto share of rto', z_rto_pct: 'z-rto', ndr_resolved_pct: 'ndr resolved %', ndr_pct: 'ndr %',
  fasr_pct: 'fasr', rasr_pct: 'rasr', multi_att_del_pct: 'multi-attempt delivered %', edd_breach_pct: 'edd breach %',
  rto_tat_days: 'rto tat', intransit_buckets: 'in-transit tat buckets', s2d_days: 's2d', o2d_days: 'o2d',
  processing_days: 'processing tat', pickup_days: 'pickup tat', rto_value_pct_d2c: 'rto % by value', rto_pct: 'rto %',
  delivered_pct: 'delivery %', cancel_pct: 'cancel %', cir_value: 'cir value', cir_pct_d2c: 'cir %', return_pct_d2c: 'return %',
  ltv_cac_d2c: 'ltv to cac', roas_d2c: 'roas', cac_d2c: 'cac', repeat_revenue_pct_d2c: 'repeat revenue %', repeat_rate_d2c: 'repeat rate',
  new_customers_d2c: 'new customers', total_ad_spend: 'total ad spend', net_revenue: 'net revenue', gross_revenue_ex_gst: 'gross revenue ex gst',
  gross_revenue: 'gross revenue', aov: 'aov', asp: 'asp', orders: 'orders', units: 'units', doi: 'doi',
  critical_low_skus: 'critical and low skus', dead_stock_units: 'dead stock',
};

export const metricDomain = id => (/_d2c$/.test(id) ? 'd2c' : ['doi', 'critical_low_skus', 'dead_stock_units'].includes(id) ? 'inventory'
  : ['shipments', 'delivered_pct', 'rto_pct', 'fasr_pct', 'rasr_pct', 'z_rto_pct', 'z_rto_share_of_rto', 'ndr_pct', 'ndr_resolved_pct', 'cancel_pct', 'edd_breach_pct', 'multi_att_del_pct', 's2d_days', 'o2d_days', 'processing_days', 'pickup_days', 'rto_tat_days', 'intransit_buckets'].includes(id) ? 'logistics' : 'sales');

const CHANNEL_WORDS = [['d2c', /\bd2c\b|\bwebsite\b|\bshopify\b/], ['amazon', /\bamazon\b/], ['flipkart', /\bflipkart\b/], ['myntra', /\bmyntra\b/], ['blinkit', /\bblinkit\b/], ['zepto', /\bzepto\b/], ['instamart', /\binstamart\b/], ['ebo', /\bebo\b|\bexperience stores?\b/], ['cred', /\bcred\b/], ['firstcry', /\bfirstcry\b/], ['offline', /\boffline\b/], ['international', /\binternational\b/]];
const COURIERS = ['bluedart', 'delhivery', 'shadowfax', 'xpressbees', 'ekart', 'dtdc', 'ecomexpress', 'amazonshipping', 'shiprocket', 'smartr', 'porter'];

// Words that carry a range, filler, or the scope: removed before the "nothing left over" check.
const RANGE_WORDS = /\b(?:this month|last month|current month|previous month|month to date|mtd|qtd|ytd|till|until|to|up to|yesterday|today|right now|now|so far|last|past|previous|\d+ days|days|week|this week|last week|in|on|for|of|from|during|month|month's|yesterday's|today's|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|\d{1,4}(?:st|nd|rd|th)?|20\d\d)\b/g;
const FILLER = /\b(?:what|what's|whats|was|is|were|are|be|the|our|my|we|us|do|did|does|have|has|had|how|much|many|give|me|tell|show|please|a|an|at|its|it|value|overall|all|across|platforms|channels|current|currently|latest|figure|number|total|so|far|pls|kindly|about|there|any|currently)\b/g;
// Anything here means the question is not a single number: decline straight away.
const COMPLEX = /\b(?:why|how come|explain|reason|compare|comparison|vs\.?|versus|against|trend|growth|change|changed|drop|dropped|fell|rise|rose|increase|decrease|top|bottom|which|breakdown|break down|split|wise|each|per|by (?:channel|courier|category|product|sku|warehouse|state|city|zone|day|week|month|payment)|list|plan|should|forecast|predict|best|worst|highest|lowest|and|also|or|with|without|excluding|except|only|cod|prepaid|reverse|forward|warehouse|facility|category|sub-?category|product|sku|state|city|zone|pincode|myfrido|mobility|sc|vc)\b/;

// A breakdown the snapshot already holds as the entry's table (item 6, 20 Dec): "net revenue by channel", "ad spend by
// platform", "RTO % by courier", "D2C returns breakdown". Removed before the COMPLEX check; fastAnswer serves it only when
// the entry's table is on that dimension, otherwise the agent answers.
const BREAK_RE = /\b(?:(?:broken down|break ?down|split|grouped)\s+by|by|per|across)\s+(channels?|platforms?|couriers?|components?)\b|\b(channel|platform|courier|component)[- ]?wise\b|\b(breakdown|break ?down|split|bifurcation)\b/g;
const BREAK_HEAD = { channel: 'Channel', platform: 'Platform', courier: 'Courier', component: 'Component' };
function takeBreakdown(rest) {
  const dims = new Set(); let hit = false;
  const out = rest.replace(BREAK_RE, (m, a, b) => { hit = true; const d = (a || b || '').replace(/s$/, ''); if (d) dims.add(d); return ' '.repeat(m.length); });
  return { rest: out, breakdown: hit ? (dims.size === 1 ? [...dims][0] : dims.size ? 'mixed' : 'any') : null };
}

const norm = s => ' ' + String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/'s\b/g, '').replace(/[–—]/g, '-').replace(/[?!.]+(\s|$)/g, ' ').replace(/\s+/g, ' ').trim() + ' ';

export function parseQuestion(text, now) {
  const t = norm(text);
  if (t.trim().length > 160) return { decline: 'long question' };
  // Longest phrase wins where phrases overlap ("sales after cancellations, rto, returns …" is net revenue, not RTO).
  const found = [];
  for (const [id, re] of P) { const m = re.exec(t); if (m) found.push({ id, i: m.index, n: m[0].length }); }
  found.sort((a, b) => b.n - a.n);
  const taken = [];
  for (const f of found) if (!taken.some(g => f.i < g.i + g.n && g.i < f.i + f.n)) taken.push(f);
  const hits = taken.map(f => f.id);
  let rest = t;
  for (const f of taken) rest = rest.slice(0, f.i) + ' '.repeat(f.n) + rest.slice(f.i + f.n);
  const br = takeBreakdown(rest);
  rest = br.rest;
  if (br.breakdown === 'mixed') return { decline: 'more than one breakdown' };
  const c = rest.match(COMPLEX); // checked on what is left, so "returns and CIR" inside a metric name is fine
  if (c) return { decline: `not a single number ("${c[0]}")` };
  if (!hits.length) return { decline: 'no known metric' };
  if (hits.length > 1) return { decline: `more than one metric (${hits.join(', ')})` };
  const metric = hits[0];
  const domain = metricDomain(metric);
  // scope
  let scope = domain === 'logistics' ? 'forward' : domain === 'd2c' ? 'd2c' : domain === 'inventory' ? 'company' : 'all';
  const chans = CHANNEL_WORDS.filter(([, re]) => re.test(rest));
  for (const [, re] of chans) rest = rest.replace(re, ' ');
  const cour = COURIERS.filter(cn => new RegExp(`\\b${cn}\\b`).test(rest.replace(/\s+/g, ' ')) || new RegExp(`\\b${cn.replace(/(shipping|express)$/, ' $1')}\\b`).test(rest));
  for (const cn of cour) rest = rest.replace(new RegExp(`\\b${cn}\\b|\\b${cn.replace(/(shipping|express)$/, ' $1')}\\b`, 'g'), ' ');
  if (chans.length > 1 || cour.length > 1) return { decline: 'more than one channel / courier' };
  if (chans.length) {
    const ch = chans[0][0];
    if (domain === 'sales') scope = ch;
    else if (ch !== 'd2c') return { decline: `${METRICS[metric].label} is D2C-only in the snapshot` };
  }
  if (cour.length) {
    if (domain !== 'logistics') return { decline: 'courier filter on a non-logistics metric' };
    scope = `courier:${cour[0]}`;
  }
  // range
  const range = resolveDateRange(text, now);
  if (domain === 'inventory') {
    if (range && range.kind !== 'today') return { decline: 'inventory history is not in the snapshot (current stock only)' };
  } else if (!range) return { decline: 'no date range (ask which period, or the agent defaults)' };
  else if (range.kind === 'today') return { decline: "today's numbers are live only (the files end yesterday)" };
  else if (range.kind === 'compare' || range.kind === 'all') return { decline: 'comparison / all-time range' };
  else if (range.empty) return { decline: 'range has no completed days yet' };
  // nothing left over
  const left = rest.replace(RANGE_WORDS, ' ').replace(FILLER, ' ').replace(/[(),:;'"%&+\-/]/g, ' ').replace(/\s+/g, ' ').trim();
  if (left) return { decline: `unrecognised words: "${left}"` };
  return { metric, scope, range: domain === 'inventory' ? null : range, ...(br.breakdown ? { breakdown: br.breakdown } : {}) };
}

// ── answer format (docs/NAVAI_ANSWER_FORMAT.md) ──
const indian = n => Math.round(n).toLocaleString('en-IN');
export function fmtValue(v, unit, perUnit = false) {
  if (v == null) return 'n/a';
  if (unit === 'inr') return formatRupees(v, { perUnit });   // the one ₹ formatter: totals Cr / L / K, per-order values whole ₹ (rule 2)
  if (unit === 'pct') return `${Number(v).toFixed(2)}%`;
  if (unit === 'x') return `${Number(v).toFixed(2)}x`;
  if (unit === 'days') return `${Number.isInteger(Number(v)) ? v : Number(v).toFixed(2)} days`;
  if (unit === 'count') return indian(v);
  return String(v);
}
function scopeLabel(metric, scope, entry) {
  if (scope.startsWith('courier:')) return `${entry.courier || scope.slice(8)}, forward shipments`;
  if (metricDomain(metric) === 'logistics') return 'forward shipments, all couriers';
  if (metricDomain(metric) === 'inventory') return 'company-wide, 7-day avg sale';
  if (metric === 'aov' && scope === 'all') return 'D2C + Amazon SC';   // the one headline AOV (lib/aov.js), never "all channels"
  return CHANNEL_LABEL[scope] || scope;
}

export const LIST_TOP = 10;   // lists show the top 10, then "N more — ask for the full list" (item 8)
export const CAP_MIN = 12;    // a list of 12 rows or fewer is shown whole (21 Dec 2026)
export function formatAnswer(metric, scope, entry) {
  const m = METRICS[metric];
  // The number comes first, so no digit in a label (S2D, D2C, 12-month) is read before it.
  const head = metric === 'intransit_buckets'
    ? `**${fmtValue(entry.v, 'pct')}** of delivered shipments took 2–4 days in transit (largest band) · ${m.label}`
    : entry.amount != null ? `**${fmtValue(entry.amount, 'inr')}** (${fmtValue(entry.v, entry.unit || m.unit, !!m.perUnit)} of revenue) · ${m.label}`
      : `**${fmtValue(entry.v, entry.unit || m.unit, !!m.perUnit)}** · ${m.label}`;
  const when = entry.start ? (entry.start === entry.end ? rangeLabel(entry.start, entry.end) : rangeLabel(entry.start, entry.end)) : `as of ${istTime(entry.asOf)}`;
  const out = [`${head} · ${scopeLabel(metric, scope, entry)} · ${when}`];
  if (entry.note) out.push(entry.note.charAt(0).toUpperCase() + entry.note.slice(1) + '.');
  if (entry.rows?.length) {
    const head2 = entry.rowHead || ['', ''];
    const cols = head2.length;
    const unitOf = i => (head2[i] === 'Amount' ? 'inr' : i === 1 ? (metric === 'intransit_buckets' ? 'pct' : entry.unit || m.unit) : 'count');
    const perOf = i => i === 1 && !!m.perUnit;
    out.push('', `| ${head2.join(' | ')} |`, `|${' --- |'.repeat(cols)}`);
    const shown = entry.rows.length <= CAP_MIN ? entry.rows : entry.rows.slice(0, LIST_TOP);
    for (const r of shown) out.push(`| ${r.slice(0, cols).map((x, i) => (i === 0 ? x : fmtValue(x, unitOf(i), perOf(i)))).join(' | ')} |`);
    // blank line first: a text line right under a table is read as a table row
    if (entry.rows.length > shown.length) out.push('', `${entry.rows.length - shown.length} more — ask for the full list.`);
  }
  out.push('', `Source: ${m.page} · data as of ${istTime(entry.asOf)}${entry.carried ? ' (kept from the month-end file)' : ''}.`);
  return out.join('\n');
}

// Freshness (D1, 20 Dec 2026): every entry is checked against ITS source file's as-of time. A file older than its normal
// refresh (+1 h snapshot rebuild, +15 min job runtime; lib/snapshot.js maxAgeHours) means the dashboard job missed a run:
// the fast lane declines every metric from that file, closed months included, and the agent answers live.
export function fastAnswer(snap, text, { now = new Date() } = {}) {
  if (!snap?.entries) return { ok: false, reason: 'no snapshot' };
  const q = parseQuestion(text, now);
  if (q.decline) return { ok: false, reason: q.decline };
  const { metric, scope, range } = q;
  const key = range ? entryKey(metric, scope, range.start, range.end) : entryKey(metric, scope, 'now');
  const entry = snap.entries[key];
  if (!entry) return { ok: false, reason: `not in snapshot: ${key}`, metric, scope, range };
  // Carried month-end entries are not served: shipment statuses (delivered, RTO, NDR …) keep moving for weeks after the
  // month closes (Nov NDR: 21.55 % in the 1 Dec file, 22.2 % on the live page later). The agent fetches them live.
  if (entry.carried) return { ok: false, reason: `month-end copy only (statuses still moving): ${key}`, metric, scope, range };
  const src = snap.sources?.[entry.source];
  const srcAsOf = src?.asOf || entry.asOf;
  const ageH = (now.getTime() - new Date(srcAsOf).getTime()) / 3600e3;
  const limit = maxAgeHours(entry.source);
  if (!(ageH <= limit)) return { ok: false, reason: `stale: ${entry.source} is ${ageH.toFixed(1)} h old (limit ${limit} h)`, metric, scope, range };
  if (q.breakdown) {
    const head = entry.rowHead?.[0];
    const want = BREAK_HEAD[q.breakdown];
    const okDim = q.breakdown === 'any' || head === want || (metric === 'total_ad_spend' && want === 'Channel' && head === 'Platform');
    if (!(entry.rows?.length >= 2) || !okDim) return { ok: false, reason: `no ${q.breakdown} table for ${key} in the snapshot`, metric, scope, range };
  }
  return { ok: true, text: formatAnswer(metric, scope, entry), metric, scope, range, entry, key };
}
