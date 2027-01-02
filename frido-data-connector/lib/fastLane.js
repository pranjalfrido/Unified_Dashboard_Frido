// Fast lane: a simple metric question → metric + scope + date range → snapshot lookup → a fixed-format answer, with no
// model call. Strict by design: any word it does not understand (a product, a filter, a second metric, "why", "vs",
// "by courier" …) and it declines, and the question goes to the full agent unchanged. Pure: no I/O.
//   parseQuestion(text, now)                → { metric, scope, range } | { decline: reason }
//   fastAnswer(snapshot, text, { now }) → { ok: true, text, entry, … } | { ok: false, reason }
import { resolveDateRange, rangeLabel } from './dateRange.js';
import { formatRupees } from './format.js';
import { istTime } from './dates.js';
import { METRICS, CHANNEL_LABEL, entryKey, maxAgeHours } from './snapshot.js';
import { normalizeForLane } from './questionNormalize.js';
import { gridAnswer, gridRatioAnswer, gridRatioScopeReason, GRID_RATIO_METRICS, drrText, GRID_METRICS, notPostedChannels, notPostedNote, isRecentDay, salesCompareLine } from './salesTotals.js';
import { agent2On } from './agent2.js';
import { sumRange } from './salesGrid.js';
import { criticalLowAnswer } from './inventoryProducts.js';
import { logisticsAction, ACTION_METRICS } from './logisticsAction.js';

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
  ['s2d_days', String.raw`(?:avg |average )?s2d|(?:average )?ship(?:ped)? to deliver(?:y|ed)(?: time| days)?(?: \(days\))?`],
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
  // DRR (Batch A item 3): ₹ and units per calendar day over the range (lib/salesTotals.js); "this month" when no range is given
  ['drr', String.raw`drr|daily run[- ]?rate|run[- ]?rate|daily average(?: sales| revenue| units)?|average daily (?:sales|revenue|units|orders)|avg daily (?:sales|revenue|units)|(?:gross )?(?:sales|revenue|units)(?: sold)? per day|per day (?:sales|revenue|units)|avg (?:sales|revenue) per day`],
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
  ['critical_low_skus', String.raw`skus? (?:that )?(?:are|is) critically low|critically low skus?|critical (?:and |& |\+ |or |/ ?)?low(?: stock)? skus?|critical(?: stock)? skus?|low[- ]stock skus?|low skus?|skus? (?:that are |which are |in )?(?:critical|low)(?: stock)?(?: status)?`],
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
  critical_low_skus: 'critical and low skus', dead_stock_units: 'dead stock', drr: 'drr',
};

export const metricDomain = id => (/_d2c$/.test(id) ? 'd2c' : ['doi', 'critical_low_skus', 'dead_stock_units'].includes(id) ? 'inventory'
  : ['shipments', 'delivered_pct', 'rto_pct', 'fasr_pct', 'rasr_pct', 'z_rto_pct', 'z_rto_share_of_rto', 'ndr_pct', 'ndr_resolved_pct', 'cancel_pct', 'edd_breach_pct', 'multi_att_del_pct', 's2d_days', 'o2d_days', 'processing_days', 'pickup_days', 'rto_tat_days', 'intransit_buckets'].includes(id) ? 'logistics' : 'sales');

import { CHANNEL_WORDS } from './channels.js';   // one channel list (lib/channels.js)
import { hotfixOn } from './hotfix.js';
const RETURN_ANALYSIS = /return analysis|overall return rate|rto|cir\b|cancell?ation|break ?down|split|components?|actual status|actuals? only/i;   // Return Analysis asked by name or by its components
const COURIERS = ['bluedart', 'delhivery', 'shadowfax', 'xpressbees', 'ekart', 'dtdc', 'ecomexpress', 'amazonshipping', 'shiprocket', 'smartr', 'porter'];

const LIST_METRICS = new Set(['critical_low_skus']);
const LIST_WORDS = /\b(?:which|what are|list(?: of| all)?|show(?: me)?(?: all)?|top|ranked|rank|most urgent|urgent|the full list(?: of)?|full list(?: of)?|complete list(?: of)?|entire list(?: of)?|all(?: the)?|sku[- ]?wise|names?|by sku|per sku|status)\b/g;

// Words that carry a range, filler, or the scope: removed before the "nothing left over" check.
const RANGE_WORDS = /\b(?:fy ?\d{2,4}(?: ?- ?\d{2,4})?|fy|q[1-4]|quarter|quarter's|year|year's|financial year|ytd|wtd|day before|before|this month|last month|current month|previous month|month to date|mtd|qtd|ytd|till|until|to|up to|yesterday|today|right now|now|so far|last|past|previous|\d+ days|days|week|this week|last week|in|on|for|of|from|during|month|month's|yesterday's|today's|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|\d{1,4}(?:st|nd|rd|th)?|20\d\d)\b/g;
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

// The one lane metric a text names (longest phrase wins), or null. Used to check a merged follow-up.
export function laneMetricOf(text) {
  const t = norm(normalizeForLane(String(text || '')).text);
  let best = null;
  for (const [id, re] of P) { const m = re.exec(t); if (m && (!best || m[0].length > best.n)) best = { id, n: m[0].length }; }
  return best?.id || null;
}
// A follow-up that names its own metric ("and DRR?") must be answered for THAT metric. When the merged lane question
// (lib/intent.js laneQuestion) carries a different one, the lane must not answer: it would repeat the previous metric
// under the new question (26 Dec 2026, wrong-number fix). → { asked, merged } or null.
export function followUpMetricClash(followUpText, mergedQ) {
  const asked = laneMetricOf(followUpText);
  if (!asked || !mergedQ) return null;
  const merged = laneMetricOf(mergedQ);
  return asked !== merged ? { asked, merged } : null;
}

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
  // "amazon returns nov" (no % word) = that channel's Returns %, as "amazon returns % in november" (27 Dec 2026, paraphrase
  // consistency); bare "returns" with D2C or no channel stays with the agent (value vs % is unclear there)
  if (!hits.length) {
    const bare = /(?<![\w-])returns?(?![\w])/.exec(rest);
    const ch = CHANNEL_WORDS.filter(([, re]) => re.test(rest));
    if (bare && ch.length === 1 && ch[0][0] !== 'd2c') { hits.push('return_pct_d2c'); rest = rest.slice(0, bare.index) + ' '.repeat(bare[0].length) + rest.slice(bare.index + bare[0].length); }
  }
  const br = takeBreakdown(rest);
  rest = br.rest;
  if (br.breakdown === 'mixed') return { decline: 'more than one breakdown' };
  // A list metric (critical + low SKUs) IS a ranked list: "which / list / top / show all / full list" ask for that list.
  let full = false;
  if (hits.length === 1 && LIST_METRICS.has(hits[0])) rest = rest.replace(LIST_WORDS, m => { if (/full|all|complete|entire/.test(m)) full = true; return ' '.repeat(m.length); });
  const c = rest.match(COMPLEX); // checked on what is left, so "returns and CIR" inside a metric name is fine
  if (c) return { decline: `not a single number ("${c[0]}")` };
  if (!hits.length) return { decline: 'no known metric' };
  if (hits.length > 1) return { decline: `more than one metric (${hits.join(', ')})` };
  let metric = hits[0];
  let domain = metricDomain(metric);
  // scope
  let scope = domain === 'logistics' ? 'forward' : domain === 'd2c' ? 'd2c' : domain === 'inventory' ? 'company' : 'all';
  const chans = CHANNEL_WORDS.filter(([, re]) => re.test(rest));
  for (const [, re] of chans) rest = rest.replace(re, ' ');
  const cour = COURIERS.filter(cn => new RegExp(`\\b${cn}\\b`).test(rest.replace(/\s+/g, ' ')) || new RegExp(`\\b${cn.replace(/(shipping|express)$/, ' $1')}\\b`).test(rest));
  for (const cn of cour) rest = rest.replace(new RegExp(`\\b${cn}\\b|\\b${cn.replace(/(shipping|express)$/, ' $1')}\\b`, 'g'), ' ');
  if (chans.length > 1 || cour.length > 1) return { decline: 'more than one channel / courier' };
  // Returns % of another channel (27 Dec 2026): the Sales page's own number (Overview channel table / Sales → channel tab),
  // not the D2C Return Analysis and not the P&L; "returns % by channel" = the Overview's table of every channel
  if (metric === 'return_pct_d2c' && ((chans.length === 1 && chans[0][0] !== 'd2c') || (!chans.length && br.breakdown === 'channel'))) { metric = 'returns_pct'; domain = 'sales'; scope = 'all'; }
  // hotfix 2 Jan 2027 (NAVAI_HOTFIX_LISTS=1): "D2C return %" = the same channel figure as every other channel (Overview channel
  // table = Sales → D2C Returns tile, resolved: the latest days use each SKU's settled rate), not the Return Analysis actual-status
  // figure (17.3% vs the page's 21.1% for Dec 2026). The Return Analysis number stays when it is asked for by name.
  if (metric === 'return_pct_d2c' && chans.length === 1 && chans[0][0] === 'd2c' && hotfixOn() && !RETURN_ANALYSIS.test(text)) { metric = 'returns_pct'; domain = 'sales'; scope = 'all'; }
  if (chans.length) {
    const ch = chans[0][0];
    if (domain === 'sales') scope = ch;
    else if (ch !== 'd2c') return { decline: `${METRICS[metric].label} is D2C-only in the snapshot` };
  }
  if (cour.length) {
    if (domain !== 'logistics') return { decline: 'courier filter on a non-logistics metric' };
    scope = `courier:${cour[0]}`;
  }
  // range (DRR with no period = this month till yesterday; a Returns % with no period = this month, as the Sales page opens)
  const asked = resolveDateRange(text, now);
  const defaulted = !asked && ['returns_pct', 'return_pct_d2c'].includes(metric);
  const range = asked || (metric === 'drr' || defaulted ? resolveDateRange('this month', now) : null);
  if (domain === 'inventory') {
    if (range && range.kind !== 'today') return { decline: 'inventory history is not in the snapshot (current stock only)' };
  } else if (!range) return { decline: 'no date range (ask which period, or the agent defaults)' };
  else if (range.kind === 'today') return { decline: "today's numbers are live only (the files end yesterday)" };
  else if (range.kind === 'compare' || range.kind === 'all') return { decline: 'comparison / all-time range' };
  else if (range.empty) return { decline: 'range has no completed days yet' };
  // nothing left over
  const left = rest.replace(RANGE_WORDS, ' ').replace(FILLER, ' ').replace(/[(),:;'"%&+\-/]/g, ' ').replace(/\s+/g, ' ').trim();
  if (left) return { decline: `unrecognised words: "${left}"` };
  return { metric, scope, range: domain === 'inventory' ? null : range, ...(br.breakdown ? { breakdown: br.breakdown } : {}), ...(full ? { full } : {}), ...(defaulted ? { defaulted } : {}) };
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
      : `**${fmtValue(entry.v, entry.unit || m.unit, !!m.perUnit)}** · ${entry.label || m.label}`;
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
  out.push('', `Source: ${entry.page || m.page} · data as of ${istTime(entry.asOf)}${entry.carried ? ' (kept from the month-end file)' : ''}.`);
  return out.join('\n');
}

// Freshness (D1, 20 Dec 2026): every entry is checked against ITS source file's as-of time. A file older than its normal
// refresh (+1 h snapshot rebuild, +15 min job runtime; lib/snapshot.js maxAgeHours) means the dashboard job missed a run:
// the fast lane declines every metric from that file, closed months included, and the agent answers live.
// Sales totals the snapshot does not hold (a week, a quarter, FY26, YTD, any range) come from the daily sales grid when the
// caller passes one (lib/fastPath.js loads it with a time budget); without it the answer is { ok: false, needsGrid: true }.
// Data age of an entry's source file in hours, against that file's limit (lib/snapshot.js maxAgeHours).
function entryAge(snap, entry, now) {
  const asOf = snap.sources?.[entry.source]?.asOf || entry.asOf;
  const h = (now.getTime() - new Date(asOf).getTime()) / 3600e3;
  return { h, limit: maxAgeHours(entry.source), stale: !(h <= maxAgeHours(entry.source)) };
}
// One day's gross for a channel for the not-posted check (item F1): the snapshot only while its file is within its limit,
// otherwise the daily grid; null when neither is usable — a stale file is never read as "not posted".
function dayValueFn(snap, grid, now) {
  const probe = Object.values(snap.entries || {}).find(e => e && e.source === 'pnl-data' && !e.carried);
  const snapFresh = !probe || !entryAge(snap, probe, now).stale;
  if (!snapFresh && !grid) return null;
  return (sc, d) => {
    const e = snapFresh ? snap.entries[entryKey('gross_revenue', sc, d, d)] : null;
    if (e && !entryAge(snap, e, now).stale) return e.v;
    return grid ? sumRange(grid, sc, d, d).rev : 0;
  };
}
// "data as of" on a grid answer (item F1): the grid's own build time after its "data to <day>" source
const withGridAsOf = (text, grid) => (grid?.builtAt ? text.replace(/(Source: Overview \/ Sales · data to [^.\n]+)\./, `$1 · data as of ${istTime(grid.builtAt)}.`) : text);

export function fastAnswer(snap, text, opts = {}) {
  const a = fastAnswerCore(snap, text, opts);
  return a.ok ? withLogisticsAction(withSalesCompare(withNotPosted(a, snap, opts), snap, opts), snap) : a;
}
// item G1 (25 Dec 2026): a logistics answer leads with the single most useful action (lib/logisticsAction.js), right under
// the headline and before the details
function withLogisticsAction(a, snap) {
  if (!ACTION_METRICS.has(a.metric) || !/^logistics/.test(a.entry?.source || '')) return a;
  const act = logisticsAction({ snap, metric: a.metric, scope: a.scope, entry: a.entry });
  if (!act) return a;
  const lines = a.text.split('\n');
  lines.splice(1, 0, '', act.line);
  return { ...a, text: lines.join('\n'), action: act.courier };
}
// item C14: a multi-day sales total gets one line vs the previous period from the daily grid, when the caller has one in
// memory (opts.compareGrid or opts.grid; never waited for). Left out when the last day has channels not posted yet.
const COMPARE_METRICS = new Set(['gross_revenue', 'gross_revenue_ex_gst', 'units']);
function withSalesCompare(a, snap, { now = new Date(), grid = null, compareGrid = null } = {}) {
  const g = compareGrid || grid, r = a.range;
  if (!g || !COMPARE_METRICS.has(a.metric) || !r || r.start === r.end || a.notPosted?.length) return a;
  if (isRecentDay(r.end, now)) {
    const valueOf = dayValueFn(snap, g, now);
    if (!valueOf) return a;
    const todayIst = new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    if (notPostedChannels({ day: r.end, valueOf, scopes: a.scope === 'all' ? undefined : [a.scope], partly: r.end < todayIst }).length) return a;
  }
  const line = salesCompareLine({ grid: g, metric: a.metric, scope: a.scope, start: r.start, end: r.end });
  if (!line) return a;
  const lines = a.text.split('\n');
  lines.splice(1, 0, line);
  return { ...a, text: lines.join('\n'), compared: true };
}
// item B9: a single recent day of a sales total names the channels that have not posted yet (lib/salesTotals.js)
const POSTING_METRICS = new Set(['gross_revenue', 'gross_revenue_ex_gst', 'orders', 'units']);
function withNotPosted(a, snap, { now = new Date(), grid = null } = {}) {
  const r = a.range;
  if (!POSTING_METRICS.has(a.metric) || !r || r.start !== r.end || !isRecentDay(r.start, now)) return a;
  // the not-posted check reads the grid when the answer came from it or the sales file is past its limit; neither → no note
  const valueOf = a.grid ? (grid ? (sc, d) => sumRange(grid, sc, d, d).rev : null) : dayValueFn(snap, grid, now);
  if (!valueOf) return a;
  const todayIst = new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const list = notPostedChannels({ day: r.start, valueOf, scopes: a.scope === 'all' ? undefined : [a.scope], partly: r.start < todayIst });
  const note = notPostedNote(list, { scope: a.scope, day: r.start });
  if (!note) return a;
  const lines = a.text.split('\n');
  lines.splice(1, 0, '', note);
  return { ...a, text: lines.join('\n'), notPosted: list.map(x => x.scope) };
}
function fastAnswerCore(snap, text, { now = new Date(), grid = null } = {}) {
  if (!snap?.entries) return { ok: false, reason: 'no snapshot' };
  // Hinglish first; typo fixes only when that parse declines on unknown words (lib/questionNormalize.js). The agent still gets the original text.
  let norm = normalizeForLane(text, { typos: false });
  let q = parseQuestion(norm.text, now);
  if (q.decline && /^(?:unrecognised words|no known metric|no date range)/.test(q.decline)) {   // "last mnth" / "Novmber": the date word was the typo
    const n2 = normalizeForLane(text);
    if (n2.fixes.length) { const q2 = parseQuestion(n2.text, now); if (!q2.decline) { norm = n2; q = q2; } }
  }
  if (q.decline) return { ok: false, reason: q.decline, normalized: norm };
  const { metric, scope, range } = q;
  if (metric === 'drr') return drrAnswer(snap, q, grid, now);
  const key = range ? entryKey(metric, scope, range.start, range.end) : entryKey(metric, scope, 'now');
  const entry = snap.entries[key];
  // item F1 (25 Dec 2026): a sales total whose file is past its limit (pnl-data late on the dashboard) comes from the daily grid
  // instead of the agent (the agent's "kal ki sales" on 24 Dec left out EBO / Flipkart / Myntra). Grid metrics only, no
  // breakdown other than the all-channels table the grid answer already gives.
  const age = entry && !entry.carried ? entryAge(snap, entry, now) : null;
  const gridOk = !q.breakdown || (q.breakdown === 'channel' && scope === 'all');
  if (range && GRID_METRICS.has(metric) && (!entry || (age?.stale && gridOk))) {
    const why = entry ? `stale: ${entry.source} is ${age.h.toFixed(1)} h old (limit ${age.limit} h)` : `not in snapshot: ${key}`;
    if (!grid) return { ok: false, needsGrid: true, reason: `${why} (needs the sales grid)`, metric, scope, range };
    const g = gridAnswer({ metric, scope, range, grid });
    return g.ok ? { ok: true, text: withGridAsOf(g.text, grid), metric, scope, range, entry: { source: 'sales-grid', asOf: grid.builtAt }, key: `${key}|grid`, grid: true, ...(entry ? { staleFallback: why } : {}) } : { ok: false, reason: entry ? `${why}; grid: ${g.reason}` : g.reason, metric, scope, range };
  }
  // cause 1 (NAVAI_AGENT2): ASP / AOV per channel for a range the snapshot lacks (or a stale one) from the daily grid
  if (agent2On() && range && GRID_RATIO_METRICS.has(metric) && !q.breakdown && (!entry || age?.stale) && !gridRatioScopeReason(metric, scope)) {
    const why = entry ? `stale: ${entry.source} is ${age.h.toFixed(1)} h old (limit ${age.limit} h)` : `not in snapshot: ${key}`;
    if (!grid) return { ok: false, needsGrid: true, reason: `${why} (needs the sales grid)`, metric, scope, range };
    const g = gridRatioAnswer({ metric, scope, range, grid });
    if (g.ok) return { ok: true, text: withGridAsOf(g.text, grid), metric, scope, range, entry: { source: 'sales-grid', asOf: grid.builtAt }, key: `${key}|grid`, grid: true, ...(entry ? { staleFallback: why } : {}) };
    if (!entry) return { ok: false, reason: `${why}; grid: ${g.reason}`, metric, scope, range };
  }
  if (!entry && range && metric === 'total_ad_spend' && scope === 'all' && snap.adsDaily && !q.breakdown?.match?.(/^(?:category|product|sku)$/)) {
    const a = adsRangeAnswer(snap, range, norm.text, now);
    return a.ok ? { ...a, metric, scope, key: `${key}|ads-daily` } : { ...a, metric, scope, range };
  }
  // a courier missing from a loaded, fresh courier table for this range had 0 forward shipments: said in code, the same way for
  // every phrasing (26 Dec 2026 scorecard: the agent headlined "4.0% — ElasticRun, the largest of 8" or the all-courier FASR)
  if (!entry && range && scope.startsWith('courier:')) { const z = zeroCourierAnswer(snap, metric, scope, range, now); if (z) return { ok: true, text: z.text, metric, scope, range, entry: z.entry, key: `${key}|zero`, zeroCourier: true }; }
  if (!entry) return { ok: false, reason: `not in snapshot: ${key}`, metric, scope, range };
  // Carried month-end entries are not served: shipment statuses (delivered, RTO, NDR …) keep moving for weeks after the
  // month closes (Nov NDR: 21.55 % in the 1 Dec file, 22.2 % on the live page later). The agent fetches them live.
  if (entry.carried) return { ok: false, reason: `month-end copy only (statuses still moving): ${key}`, metric, scope, range };
  const { h: ageH, limit, stale } = age;
  if (stale) return { ok: false, reason: `stale: ${entry.source} is ${ageH.toFixed(1)} h old (limit ${limit} h)`, metric, scope, range };
  if (q.breakdown) {
    const head = entry.rowHead?.[0];
    const want = BREAK_HEAD[q.breakdown];
    const okDim = q.breakdown === 'any' || head === want || (metric === 'total_ad_spend' && want === 'Channel' && head === 'Platform');
    if (!(entry.rows?.length >= 2) || !okDim) return { ok: false, reason: `no ${q.breakdown} table for ${key} in the snapshot`, metric, scope, range };
  }
  if (metric === 'critical_low_skus' && snap.inventory?.rows?.length) return { ok: true, text: criticalLowAnswer(entry, snap.inventory, norm.text, q.full), metric, scope, range, entry, key };
  const answer = formatAnswer(metric, scope, entry);
  return { ok: true, text: q.defaulted ? `${answer}\n\nNo period named: this is this month so far. Ask "last month" or a month for another period.` : answer, metric, scope, range, entry, key };
}

const COURIER_NAME = { bluedart: 'Bluedart', delhivery: 'Delhivery', shadowfax: 'Shadowfax', xpressbees: 'Xpressbees', ekart: 'Ekart', dtdc: 'DTDC', ecomexpress: 'Ecom Express', amazonshipping: 'Amazon Shipping', shiprocket: 'Shiprocket', smartr: 'Smartr', porter: 'Porter' };
// → { text, entry } when the courier table for the range is in the snapshot (2+ couriers, fresh, not a month-end copy) and
// the asked courier is not in it; else null (the agent answers).
export function zeroCourierAnswer(snap, metric, scope, range, now = new Date()) {
  const tail = `|${range.start}..${range.end}`;
  const all = snap.entries[entryKey(metric, 'forward', range.start, range.end)];
  if (!all || all.carried || entryAge(snap, all, now).stale) return null;
  const peers = Object.entries(snap.entries).filter(([k, e]) => k.startsWith('shipments|courier:') && k.endsWith(tail) && e && !e.carried && Number(e.v) > 0)
    .map(([k, e]) => ({ id: k.split('|')[1].slice(8), name: e.courier || k.split('|')[1].slice(8), n: Number(e.v) }));
  const id = scope.slice(8);
  if (peers.length < 2 || peers.some(p => p.id === id)) return null;
  peers.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const m = METRICS[metric];
  const name = COURIER_NAME[id] || id;
  const when = rangeLabel(range.start, range.end);
  const what = metric === 'shipments' ? '' : `, so its ${m.label} can't be calculated`;
  const text = [
    `**${name}: 0 forward shipments** · ${when}${what} — it is not in the courier table on Logistics → Performance for this period.`,
    '',
    metric === 'shipments' ? `All couriers: ${fmtValue(all.v, 'count')} forward shipments.` : `All couriers: ${m.label} ${fmtValue(all.v, all.unit || m.unit)}${all.note ? ` (${all.note})` : ''}.`,
    `Couriers with shipments (${peers.length}): ${peers.slice(0, 8).map(p => `${p.name} ${fmtValue(p.n, 'count')}`).join(' · ')}${peers.length > 8 ? ` · +${peers.length - 8} more` : ''}.`,
    '',
    `Source: ${all.page || m.page} · data as of ${istTime(all.asOf)}.`,
  ].join('\n');
  return { text, entry: all };
}

// Ad spend for any range inside the Ads page's rolling file (item B11, 24 Dec 2026): ONE total = Σ platform spend over the
// range's days, with the platform table — exactly what Ads > Overall shows for that range (it slices the same file). "Last N
// days" means the N complete days up to the file's last day (the page's own window); a range that runs past the data stops
// there and says so. CRED marketing spend is not in this file, so it is not in the total (the page shows the same).
const DAY_MS = 864e5;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const spanOf = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS) + 1;
export function adsRangeAnswer(snap, range, text = '', now = new Date()) {
  const ix = snap?.adsDaily;
  if (!ix?.rows?.length) return { ok: false, reason: 'no ads daily file' };
  const asOf = snap.sources?.['ads-data']?.asOf || ix.asOf;
  const ageH = (now.getTime() - new Date(asOf).getTime()) / 3600e3;
  if (!(ageH <= maxAgeHours('ads-data'))) return { ok: false, reason: `stale: ads-data is ${ageH.toFixed(1)} h old (limit ${maxAgeHours('ads-data')} h)` };
  let { start, end } = range, cut = false;
  if (end > ix.end && /\b(?:last|past|previous)\s+\d+\s*days?\b/i.test(text)) { const n = spanOf(start, end); end = ix.end; start = addDays(end, -(n - 1)); }
  else if (end > ix.end) { end = ix.end; cut = true; }
  if (start < ix.start || start > end) return { ok: false, reason: `ad spend for ${start}..${range.end} is outside the Ads daily file (${ix.start}..${ix.end})` };
  const by = {};
  for (const [d, p, v] of ix.rows) if (d >= start && d <= end) by[p] = (by[p] || 0) + v;
  const rows = Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((t, [, v]) => t + v, 0);
  if (!total) return { ok: false, reason: `no ad spend rows for ${start}..${end}` };
  const notes = [];
  if (cut) notes.push(`data to ${rangeLabel(end, end)} (spend posts a day late)`);
  // only when CRED marketing spend exists in a month the snapshot holds: otherwise the line changes nothing (item C15)
  const credSeen = Object.values(snap.entries || {}).some(e => e.rows?.some?.(r => r[0] === 'CRED marketing' && r[1] > 0));
  if (credSeen) notes.push('CRED marketing spend is not in the daily Ads data, so it is not included — the Ads page shows the same total for this range');
  const entry = { v: total, rows, rowHead: ['Platform', 'Spend'], start, end, asOf, source: 'ads-data', label: 'Total ad spend (all platforms)', note: notes.join('; ') || undefined };
  return { ok: true, text: formatAnswer('total_ad_spend', 'all', entry), range: { start, end }, entry };
}

// DRR: the snapshot's gross + units for the range when it holds both (MTD, last month, one day), else the grid.
function drrAnswer(snap, q, grid, now) {
  const { scope, range } = q;
  const g = snap.entries[entryKey('gross_revenue', scope, range.start, range.end)], u = snap.entries[entryKey('units', scope, range.start, range.end)];
  const key = entryKey('drr', scope, range.start, range.end);
  if (g && u && !g.carried) {
    const src = snap.sources?.[g.source];
    const ageH = (now.getTime() - new Date(src?.asOf || g.asOf).getTime()) / 3600e3;
    if (ageH <= maxAgeHours(g.source)) {
      const days = Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / 864e5) + 1;
      return { ok: true, text: drrText({ rev: g.v, units: u.v, days, scope, start: range.start, end: range.end, source: `${g.page || 'Sales'} · data as of ${istTime(g.asOf)}` }), metric: 'drr', scope, range, entry: g, key };
    }
  }
  if (!grid) return { ok: false, needsGrid: true, reason: `not in snapshot: ${key} (needs the sales grid)`, metric: 'drr', scope, range };
  const a = gridAnswer({ metric: 'drr', scope, range, grid });
  return a.ok ? { ok: true, text: withGridAsOf(a.text, grid), metric: 'drr', scope, range, entry: { source: 'sales-grid', asOf: grid.builtAt }, key: `${key}|grid`, grid: true } : { ok: false, reason: a.reason, metric: 'drr', scope, range };
}

// criticalLowAnswer lives in lib/inventoryProducts.js (the stock tool uses it too, item E2); re-exported here.
export { criticalLowAnswer };
