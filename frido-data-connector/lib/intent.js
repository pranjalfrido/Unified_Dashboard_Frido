// Question understanding in code (22 Dec 2026, fix 1): every question → { metrics, entity, channel, period, comparison,
// breakdown } BEFORE any tool call. The parse goes to the model (intentBlock), to the source checks (lib/metricRegistry.js
// checkToolSource), to the product P&L card (lib/pnlProduct.js) and to the answer checks (headlineGuard below). It is logged
// as counts / ids, never with answer text. Follow-ups ("and CM2?", "Amazon?", "last 3 months", "Do it") take the chat's
// earlier metric, entity, channel and period. Pure: no I/O.
//
//   parseIntent(text, { now, history, names }) → intent
//     history: earlier user messages of this chat, oldest first (strings)
//     names:   { products: [{ sub, category }], categories: [name] } — the P&L / SKU-master product names; without it
//              product and category entities are not recognised (the agent's own product match still runs)
//   intentBlock(intent) → the text put in front of the question for the model
//   intentLog(intent)   → a small object for chat_timing (ids and kinds only)
//   headlineGuard(text, intent, opts) → { text, fixed: reason | null }
import { resolveDateRange, rangeLabel, previousPeriod } from './dateRange.js';
import { normalizeText } from './normalize.js';
import { METRICS, PNL_CHANNELS, periodType, sourcesFor } from './metricRegistry.js';
import { fixTypo } from './questionNormalize.js';
import { buildCatalog, matchProducts, tokens } from './productMatch.js';
import { nowInstant } from './dates.js';
import { productCogsToPnl } from './agent2Cogs.js';

const lower = s => ' ' + String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim() + ' ';

// metric phrases, longest match wins where two overlap ("net revenue" is not "net" + "revenue")
const PHRASES = Object.entries(METRICS).map(([id, m]) => [id, new RegExp(`(?<![\\w-])(?:${m.words})(?![\\w])`, 'g')]);
export function findMetrics(text) {
  const t = lower(text);
  const found = [];
  for (const [id, re] of PHRASES) { re.lastIndex = 0; let m; while ((m = re.exec(t))) { found.push({ id, i: m.index, n: m[0].length }); if (!m[0].length) re.lastIndex++; } }
  found.sort((a, b) => b.n - a.n || a.i - b.i);
  const taken = [];
  for (const f of found) if (!taken.some(g => f.i < g.i + g.n && g.i < f.i + f.n)) taken.push(f);
  taken.sort((a, b) => a.i - b.i);
  // a metric the person rules out ("S&D detail not cogs", "instead of COGS", "rather than ad spend") is not asked (30 Dec 2026)
  const negated = [...new Set(taken.filter(f => NEGATED_BEFORE.test(t.slice(Math.max(0, f.i - 24), f.i))).map(f => f.id))];
  // "per unit" / "per order" after a metric is how that metric is shown, not the units / orders metric ("S&D per unit")
  const kept = taken.filter(f => !(['units', 'orders'].includes(f.id) && /(?:\bper|\/)\s*$/.test(t.slice(Math.max(0, f.i - 6), f.i))) && !negated.includes(f.id));
  let ids = [...new Set(kept.map(f => f.id))];
  // A named cost metric decides the metric (30 Dec 2026, live WhatsApp: "Blended S&d cost per unit for lapdesk pillow" answered
  // COGS): "cost per unit" alone means the COGS rate card only when no other metric is named. S&D, ad spend / marketing, CM1 / CM2,
  // gross margin, ROAS, or freight / shipping / courier / logistics / packaging words → never the COGS rate card.
  if (ids.includes('unit_cost') && (ids.some(id => NOT_COGS.has(id)) || NOT_COGS_WORDS.test(t))) ids = ids.filter(id => id !== 'unit_cost');
  // cause 4 (NAVAI_AGENT2): "actual / product COGS of <product>" = the P&L's booked COGS, not the Product Cost rate card
  ids = productCogsToPnl(t, ids);
  // "P&L" with named P&L lines keeps only the named lines; "sales" next to a more specific sales metric is dropped
  const out = ids.length > 1 ? ids.filter(id => !(id === 'gross_revenue' && kept.find(f => f.id === id && /^ ?sales ?$/.test(t.slice(f.i, f.i + f.n))) && ids.some(x => x !== id && METRICS[x].family !== 'inventory'))) : ids;
  return { ids: out, spans: kept, negated };
}
const NEGATED_BEFORE = /\b(?:not|no|instead of|rather than|other than|except|without|n't want|dont want|don't need|dont need)\s+(?:the\s+|a\s+|any\s+)?$/;
const NOT_COGS = new Set(['snd', 'ad_spend', 'cm1', 'cm2', 'gross_margin', 'roas', 'breakeven_roas']);
const NOT_COGS_WORDS = /\b(?:freight|shipping|courier|logistics?|packaging|packing|marketing)\b/;
// "Blended" = all channels combined, weighted by units (30 Dec 2026); "per unit" P&L metrics with no channel named are blended too
export const BLENDED_Q = /\bblended\b|\b(?:all|every|across(?: all)?)\s+(?:the\s+)?(?:channels?|platforms?|marketplaces?)\b|\bchannels?\s+combined\b|\bcombined\s+(?:across|for all|all)\b/i;
// QA fix F3 (31 Dec 2026, NAVAI_QA_FIXES=1): "all channels" with only additive sales metrics (revenue, units, orders, net revenue,
// DRR, stock, shipments) is the ordinary all-channel total, not the blended per-unit P&L card ("kal ka revenue batao all channels"
// answered "Blended Gross revenue … weighted by units" with a COGS warning). The word "blended" itself still asks for it.
const ADDITIVE = new Set(['gross_revenue', 'gross_revenue_ex_gst', 'net_revenue', 'units', 'orders', 'drr', 'stock', 'shipments', 'inward', 'new_customers']);
export const additiveAllChannels = (ids, t) => process.env.NAVAI_QA_FIXES === '1' && !/\bblended\b/i.test(t) && ids.length > 0 && ids.every(id => ADDITIVE.has(id));
export const PER_UNIT_Q = /\bper\s*(?:unit|piece|pc|pcs|qty)\b|\/\s*unit\b|\bunit\s+(?:economics|level)\b/i;

import { CHANNEL_WORDS, CHANNEL_LABEL as CH_LABEL } from './channels.js';   // one channel list (lib/channels.js)
export const CHANNELS = CHANNEL_WORDS;
export const CHANNEL_LABEL = Object.fromEntries(Object.entries(CH_LABEL).filter(([k]) => k !== 'all'));
// Sub-channels (22 Dec 2026 canary: "How did MyFrido revenue change …" was answered for D2C = MyFrido + Mobility). Kept in
// the parse; they scope the answer (period_compare scope, labels) and keep the question off the channel-level lanes.
// [id, words, parent channel, label]
export const SUBCHANNELS = [
  ['myfrido', /\bmy\s?frido\b/, 'd2c', 'MyFrido'],
  ['mobility', /\bmobility\b/, 'd2c', 'Mobility'],
  ['amazon_sc', /\bseller central\b|\bamazon\s+sc\b|\bsc\b(?=[^.?]*\bamazon\b)/, 'amazon', 'Amazon SC (Seller Central)'],
  ['amazon_vc', /\bvendor central\b|\bamazon\s+vc\b|\bvc\b(?=[^.?]*\bamazon\b)/, 'amazon', 'Amazon VC (Vendor Central)'],
  ['quick_commerce', /\bquick[- ]?comm?(?:erce)?\b|\bq-?comm?\b/, null, 'Quick commerce (Blinkit + Zepto + Instamart)'],
];
export const SUBCHANNEL_LABEL = Object.fromEntries(SUBCHANNELS.map(x => [x[0], x[3]]));
// A list / ranking question ("Which D2C products have negative CM2", "top 10 …", "products with ROAS below 2"): never a
// single-entity card (22 Dec 2026 canary: answered with the D2C channel card).
export const LIST_Q = /\b(?:which|what)\b(?:\s+[\w&-]+){0,4}?\s+(?:products?|skus?|items?|categor(?:y|ies)|sub-?categor(?:y|ies)|channels?|couriers?|warehouses?|campaigns?|states?|cities)\b|\b(?:top|bottom)\b|\b(?:negative|loss[- ]making|losing|unprofitable)\b|\b(?:below|above|under|over|less than|more than|greater than)\s+(?:₹|rs\.?|\d|zero|breakeven|break-even)|\b(?:worst|best|highest|lowest|least)\b|\bmost\s+(?!recent\b)\w|\blist\b|\b(?:products?|skus?|items?)\s+(?:with|that|where|having|whose)\b|\bhow many (?:products?|skus?)\b|\brank(?:ing|ed)?\b/i;
const COURIERS = [['Bluedart', /\bblue ?dart\b|\bbludart\b/], ['Delhivery', /\bdelhivery\b/], ['Shadowfax', /\bshadowfax\b/], ['Xpressbees', /\bxpress ?bees\b/], ['Ekart', /\bekart\b/], ['DTDC', /\bdtdc\b/], ['ElasticRun', /\belastic ?run\b/], ['Safexpress', /\bsafexpress\b/]];
const WAREHOUSES = [['BLR', /\bblr\b|\bbangalore\b|\bbengaluru\b/], ['GGN', /\bggn\b|\bgurgaon\b|\bgurugram\b/], ['PNQ', /\bpnq\b|\bpune\b/], ['MUM', /\bmum\b|\bmumbai\b|\bbhiwandi\b/], ['KOL', /\bkol\b|\bkolkata\b/], ['HYD', /\bhyd\b|\bhyderabad\b/], ['CHN', /\bchn\b|\bchennai\b/]];
const SKU_CODE = /\b(fr-[a-z0-9]+(?:-[a-z0-9]+)+)\b/i;
const BREAKDOWN = /\b(?:by|per|across)\s+(channels?|couriers?|categor(?:y|ies)|products?|sub-?categor(?:y|ies)|skus?|warehouses?|locations?|platforms?|days?|weeks?|months?|states?)\b|\b(channel|courier|category|product|sku|warehouse|location|platform|day|week|month|state)[- ]?wise\b|\b(breakdown|break ?down|split|top \d+|bottom \d+)\b/;

// A follow-up that only changes one thing ("and CM2?", "Amazon?", "last 3 months", "for Nov") or asks to go on ("Do it").
const GO_ON = /^\s*(?:(?:yes|yeah|yep|ok(?:ay)?|sure|please|pls)[\s,.!]*)*(?:do it|do that|go ahead|proceed|continue|fetch it|fetch (?:it|that|them|the data)|get it|pull it|run it|please do|yes please|go on|carry on|try again|retry)?[\s.!]*$/i;
const FOLLOW_START = /^\s*(?:and|also|what about|how about|same for|same|now|then|ok(?:ay)?,?|for|in|on|plus|only|vs\.?|versus|compared? (?:to|with))\b/i;

function catalogOf(names) {
  if (!names?.products?.length) return null;
  if (names._catalog) return names._catalog;
  const rows = names.products.map((p, i) => ({ Sub_category: p.sub, Category_Name: p.category || '', Product_Code: `X${i}`, Name: '' }));
  const cat = buildCatalog(rows);
  Object.defineProperty(names, '_catalog', { value: cat, enumerable: false });
  return cat;
}

function findEntity(text, names) {
  const t = lower(text);
  const sku = SKU_CODE.exec(t);
  if (sku) return { level: 'sku', name: sku[1].toUpperCase(), names: [sku[1].toUpperCase()] };
  const wh = WAREHOUSES.find(([, re]) => re.test(t));
  const cour = COURIERS.filter(([, re]) => re.test(t));
  const cat = catalogOf(names);
  if (cat) {
    // a category named on its own ("orthotics roas", "footwear CM2") is the category, not every product with that word
    const cats = [...new Set((names.categories?.length ? names.categories : names.products.map(p => p.category)).filter(Boolean))];
    const r = matchProducts(cat, text);
    const m = r.mentions.find(x => x.kind !== 'sku');
    if (m) {
      const words = tokens(m.text).join(' ');
      const asCat = cats.find(c => tokens(c).join(' ') === words);
      if (asCat) return { level: 'category', name: asCat, names: [asCat] };
      // the words in the order asked win over a word-set match: "posture corrector pro" is Orthotics Posture Corrector Pro,
      // not also Ultimate Pro Posture Corrector (22 Dec 2026). "posture corrector" is still all four (each has it in order).
      // In order, gaps allowed (31 Dec 2026): "cozy pillow" is Ultimate Cozy Pillow AND Ultimate Cozy Classic Pillow (cozy … pillow),
      // while "posture corrector pro" still excludes Ultimate Pro Posture Corrector (pro comes first there).
      const want = tokens(m.text);
      const inSeq = sub => { const have = tokens(sub); let k = 0; for (const w of have) if (w === want[k]) k++; return k === want.length; };
      const all = m.matches;
      const inOrder = all.filter(x => inSeq(x.sub));
      const picked = inOrder.length && inOrder.length < all.length ? inOrder : all;
      const subs = picked.map(x => x.sub);
      return { level: 'product', name: subs[0], names: subs, category: picked[0].category, several: subs.length > 1, text: m.text };
    }
    const bare = cats.find(c => new RegExp(`(?<![a-z])${c.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`).test(t));
    if (bare) return { level: 'category', name: bare, names: [bare] };
  }
  if (cour.length === 1) return { level: 'courier', name: cour[0][0], names: [cour[0][0]] };
  if (wh) return { level: 'warehouse', name: wh[0], names: [wh[0]] };
  return null;
}

// "Why did <metric> rise / fall / change in <period>" is a comparison even without "vs": the period against its like-for-like
// previous period (a month against the previous month, MTD against the same days, any range against the same length before), so
// both sides come from the same page code and the answer states the change first (23 Dec 2026: "Why did D2C S&D % increase in
// Nov" went to the agent with no comparison and quoted an Oct S&D % of 5.0% taken from another table).
export const WHY_CHANGE = /\b(?:why|what (?:drove|caused|made|explains?)|reasons? (?:for|behind)|explain|how come|driver)\b[^?]*?\b(?:increas\w*|decreas\w*|rise|rising|rose|risen|fall\w*|fell|drop\w*|jump\w*|spik\w*|declin\w*|grow\w*|grew|(?:go|gone|went|going) (?:up|down)|chang\w*|mov\w*|improv\w*|worsen\w*|dip\w*|higher|lower|up|down)\b|\b(?:up|down|increas\w*|decreas\w*|fell|drop\w*|rose|jump\w*)\s+why\b/i;
// A typo in a metric or date word ("last mnth", "oders", "Novmber") lost the metric / period while the fast lane's own
// normaliser fixed it (25 Dec 2026, paraphrase test). Same rule as lib/questionNormalize.js: a word within 1-2 edits of exactly
// one lane word is replaced — but never a word of a catalogue name ("rest" in Car Neck Rest Pillow is not "best"), and the
// fixed text is used only when it understands more than the original.
function catalogWords(names) {
  const set = new Set();
  for (const p of names?.products || []) for (const w of `${p.sub || ''} ${p.category || ''}`.toLowerCase().split(/[^a-z]+/)) if (w) set.add(w);
  return set;
}
const understood = p => (p.metrics.length ? 2 : 0) + (p.period ? 1 : 0) + (p.comparison ? 1 : 0) + (p.entity ? 1 : 0) + (p.channels.length ? 1 : 0);
function parseOne(text0, opts) {
  const a = parseOneRaw(text0, opts);
  const keep = catalogWords(opts.names);
  let changed = false;
  const fixed = String(text0 || '').replace(/[A-Za-z][a-z]{3,}/g, w => { if (keep.has(w.toLowerCase())) return w; const f = fixTypo(w); if (f) { changed = true; return f; } return w; });
  if (!changed) return a;
  const b = parseOneRaw(fixed, opts);
  // a fix never swaps a product / category already found for another one
  if (a.entity && b.entity && ['product', 'category', 'sku'].includes(a.entity.level) && b.entity.name !== a.entity.name) return a;
  return understood(b) > understood(a) ? b : a;
}
function parseOneRaw(text0, { now, names }) {
  // loose phrasing (Hinglish, short forms, typos) → the words below know (lib/normalize.js); unchanged text keeps its case
  const text = normalizeText(text0);
  const t = lower(text);
  const { ids } = findMetrics(text);
  const chans = CHANNELS.filter(([, re]) => re.test(t)).map(([c]) => c);
  let entity = findEntity(text, names);
  let sub = SUBCHANNELS.find(([, re]) => re.test(t)) || null;
  // "Mobility" is also an Amazon / P&L category: it is the D2C sub-channel unless another channel or the word category is named
  if (sub?.[0] === 'mobility' && (/\bcategor(?:y|ies)\b/.test(t) || CHANNELS.some(([c, re]) => c !== 'd2c' && re.test(t)))) sub = null;
  if (sub && entity?.level === 'category' && new RegExp(`\\b${sub[0]}\\b`, 'i').test(entity.name)) entity = null;
  const range = resolveDateRange(text, now);
  let period = null, comparison = null;
  if (range && range.kind !== 'all') {
    period = { kind: range.base_kind || range.kind, start: range.start, end: range.end, label: range.label, ...(range.days ? { days: range.days } : {}), ...(range.months ? { months: range.months } : {}), ...(range.toDate ? { toDate: true } : {}), ...(range.empty ? { empty: true } : {}) };
    if (range.kind === 'compare' && range.compare) {
      const d = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1;
      comparison = { current: { start: range.start, end: range.end, label: range.label }, previous: { start: range.compare.start, end: range.compare.end, label: range.compare.label }, days: d(range.start, range.end), previousDays: d(range.compare.start, range.compare.end) };
      comparison.likeForLike = comparison.days === comparison.previousDays || (period.kind === 'month' && range.compare.kind === 'month');
    } else if (WHY_CHANGE.test(t) && !range.empty && ['month', 'last_month', 'mtd', 'range', 'last_week', 'wtd', 'last_n_days'].includes(range.base_kind || range.kind)) {
      const prev = previousPeriod({ kind: range.base_kind || range.kind, start: range.start, end: range.end });
      const d = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1;
      comparison = { current: { start: range.start, end: range.end, label: range.label }, previous: { start: prev.start, end: prev.end, label: prev.label }, days: d(range.start, range.end), previousDays: d(prev.start, prev.end), implied: true };
      comparison.likeForLike = comparison.days === comparison.previousDays || ['month', 'last_month'].includes(range.base_kind || range.kind);
    }
  }
  const b = BREAKDOWN.exec(t);
  const breakdown = b ? (b[1] || b[2] || b[3]).replace(/ies$/, 'y').replace(/s$/, '').replace(/^sub-?category$/, 'product') : null;
  let channels = chans;
  if (sub?.[2] && !channels.includes(sub[2])) channels = [...channels, sub[2]];
  if (sub?.[0] === 'quick_commerce' && !channels.length) channels = ['blinkit', 'zepto', 'instamart'];
  const wh = entity?.level === 'warehouse' ? null : WAREHOUSES.find(([, re]) => re.test(t));
  const negated = findMetrics(text).negated || [];
  return { metrics: ids, negated, blended: (BLENDED_Q.test(t) && !additiveAllChannels(ids, t)) || undefined, perUnit: PER_UNIT_Q.test(t) || undefined, entity, location: entity?.level === 'warehouse' ? entity.name : wh ? wh[0] : null, channel: channels.length === 1 ? channels[0] : null, channels, subChannel: sub ? sub[0] : null, period, comparison, breakdown, list: LIST_Q.test(t), whyChange: WHY_CHANGE.test(t) || undefined };
}

// a breakdown alone ("product-wise", "by channel") is a short follow-up on the last question too (Batch B item 1)
const isEmpty = p => !p.metrics.length && !p.entity && !p.channels.length && !p.period && !p.subChannel && !p.breakdown;
export function isFollowUp(text, cur) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (GO_ON.test(s)) return true;
  const words = s.split(/\s+/).length;
  if (FOLLOW_START.test(s) && words <= 10) return true;
  // a short message that names only some of metric / entity / channel / period ("Amazon?", "last 3 months", "CM2?").
  // Item B12 (24 Dec 2026): a metric WITH a period or a product is a complete new question even when short ("Amazon sales
  // yesterday", "D2C ROAS last month", "PCP returns") — it starts fresh and never inherits an earlier product or breakdown.
  // a correction that rules a metric out and names no period / product ("Require S&d detail not cogs") changes only the metric
  if (cur.negated?.length && cur.metrics.length && !cur.period && !cur.entity && words <= 14) return true;
  return words <= 5 && !isEmpty(cur) && !(cur.metrics.length && (cur.period || cur.entity));
}

function merge(prior, cur) {
  if (!prior) return cur;
  return {
    metrics: cur.metrics.length ? cur.metrics : prior.metrics.filter(m => !(cur.negated || []).includes(m)),
    negated: cur.negated || [],
    // the earlier question's scope stays on a follow-up / correction (30 Dec 2026: "Require S&d detail not cogs" after a blended
    // Oct + Nov question kept D2C + Oct): blended stays unless a channel is named now; per unit stays
    blended: cur.channels.length ? undefined : (cur.blended || prior.blended || undefined),
    perUnit: cur.perUnit || prior.perUnit || undefined,
    // "in BLR?" after a product stock question: the product stays, BLR is where (25 Dec 2026, paraphrase test)
    entity: cur.entity?.level === 'warehouse' && prior.entity && ['product', 'category', 'sku'].includes(prior.entity.level) ? prior.entity
      : cur.entity || (cur.channels.length && prior.entity && ['courier', 'warehouse'].includes(prior.entity.level) ? null : prior.entity),
    location: cur.location || (cur.entity?.level === 'warehouse' ? cur.entity.name : (cur.entity && cur.entity.level !== 'warehouse' && !['product', 'category', 'sku'].includes(cur.entity.level) ? null : prior.location || null)),
    channel: cur.channels.length ? cur.channel : prior.channel,
    channels: cur.channels.length ? cur.channels : prior.channels,
    subChannel: cur.channels.length || cur.subChannel ? cur.subChannel : prior.subChannel,
    list: cur.list || (!cur.entity && prior.list),
    period: cur.period || prior.period,
    comparison: cur.period ? cur.comparison : prior.comparison,
    breakdown: cur.breakdown || (cur.metrics.length || cur.entity ? null : prior.breakdown),
  };
}

// Follow-ups about the previous answer (24 Dec 2026, WhatsApp + dashboard chat):
//   "why?" / "kyu?" / "why is that" → the same metric / entity / period, why-mode, compared with the like-for-like previous
//   period (or the earlier turn's own comparison);
//   "compare with Oct" / "vs last month" / "against the week before" → the earlier period stays current, compared with the
//   named one.
const WHY_ALONE = /^\s*(?:why|why so|why is that|why that|how come|reason|reasons|what drove (?:it|that|this)|what caused (?:it|that|this)|why did (?:it|that|this) (?:\w+\s*){0,3})\s*[?.!]*\s*$/i;
const COMPARE_WITH = /^\s*(?:and\s+)?(?:compare(?:d)?\s+(?:it\s+|this\s+|that\s+)?(?:with|to|against)|vs\.?|versus|against)\s+(.+?)\s*[?.!]*\s*$/i;
const dayCount = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1;
function comparisonOf(cur, prev, implied = false) {
  const c = { current: { start: cur.start, end: cur.end, label: cur.label }, previous: { start: prev.start, end: prev.end, label: prev.label }, days: dayCount(cur.start, cur.end), previousDays: dayCount(prev.start, prev.end), ...(implied ? { implied: true } : {}) };
  c.likeForLike = c.days === c.previousDays || (['month', 'last_month'].includes(cur.kind) && ['month', 'last_month'].includes(prev.kind || 'month'));
  return c;
}

// Context carry is topic-aware (hotfix 24 Dec 2026): a follow-up carries only what applies to the new question.
//   - topics: money (sales, P&L, ads, cost, customers, returns), logistics, inventory. A new question in another topic starts
//     fresh: only a product / category / SKU named earlier carries over (it applies everywhere); never a channel or a period.
//   - inventory / stock has no channel and no period (it is stock now): a carried channel or period is dropped; only what the
//     person typed in the inventory question itself stays.
const TOPIC_OF_FAMILY = f => (f === 'inventory' ? 'inventory' : f === 'logistics' ? 'logistics' : f ? 'money' : null);
export function topicOf(p) { const t = new Set((p?.metrics || []).map(id => TOPIC_OF_FAMILY(METRICS[id]?.family)).filter(Boolean)); return t.size === 1 ? [...t][0] : null; }
const CARRY_ENTITY = new Set(['product', 'category', 'sku']);
function carry(prior, cur) {
  const tp = topicOf(prior), tc = topicOf(cur);
  if (tp && tc && tp !== tc) return { ...cur, entity: cur.entity || (prior.entity && CARRY_ENTITY.has(prior.entity.level) ? prior.entity : null), topicChange: true };
  return merge(prior, cur);
}
function inventoryScope(out, cur) {
  if (topicOf(out) !== 'inventory') return out;
  return { ...out, channel: cur.channels.length ? cur.channel : null, channels: cur.channels.length ? cur.channels : [], subChannel: cur.subChannel || null, period: cur.period || null, comparison: cur.period ? cur.comparison : null };
}
export function parseIntent(text, { now = nowInstant(), history = [], names = null } = {}) {
  let prior = null;
  for (const h of history.slice(-4)) {
    const p = parseOne(h, { now, names });
    prior = prior && isFollowUp(h, p) ? inventoryScope(carry(prior, p), p) : (isEmpty(p) ? prior : p);
  }
  const cur = parseOne(text, { now, names });
  const norm = normalizeText(String(text || ''));
  let followUp = !!prior && isFollowUp(text, cur);
  let out = followUp ? carry(prior, cur) : cur;
  if (out.topicChange) followUp = false;
  if (prior && WHY_ALONE.test(norm) && !cur.metrics.length && !cur.entity) {
    const p = prior.period && !prior.period.empty ? prior.period : null;
    const prev = !prior.comparison && p && ['month', 'last_month', 'mtd', 'range', 'last_week', 'wtd', 'last_n_days', 'day', 'yesterday'].includes(p.kind) ? previousPeriod(p) : null;
    out = { ...prior, whyChange: true, comparison: prior.comparison || (prev ? comparisonOf(p, prev, true) : null) };
    followUp = true;
  } else if (prior?.period && COMPARE_WITH.test(norm) && !cur.metrics.length) {
    // "compare with the week before / previous month / pichle wale" = the like-for-like previous period; a named month against
    // a month-to-date is cut to the same days ("this month" vs "compare with last month" = 1–24 Nov, as "this month vs last
    // month" gives) — 25 Dec 2026, paraphrase test
    const said = COMPARE_WITH.exec(norm)[1];
    const p0 = prior.period;
    let target = /^(?:the\s+)?(?:(?:week|month|day|period)\s+before|previous(?:\s+(?:week|month|day|period))?|prior\s+(?:week|month|period)|pichl[ae](?:\s+wal[ae])?)$/i.test(said.trim()) && p0?.start ? previousPeriod(p0) : resolveDateRange(said, now);
    if (target?.start && ['mtd', 'wtd'].includes(p0?.kind) && ['month', 'last_month', 'last_week', 'week'].includes(target.base_kind || target.kind)) {
      const len = dayCount(p0.start, p0.end), e = new Date(`${target.start}T00:00:00Z`); e.setUTCDate(e.getUTCDate() + len - 1);
      const cut = e.toISOString().slice(0, 10);
      if (cut < target.end) target = { ...target, end: cut, kind: 'range', base_kind: 'range' };
    }
    if (target && target.start && target.kind !== 'compare') {
      out = { ...merge(prior, { ...cur, period: null, comparison: null }), period: prior.period, comparison: comparisonOf(prior.period, { ...target, kind: target.base_kind || target.kind }) };
      followUp = true;
    }
  }
  out = inventoryScope(out, cur);
  const level = out.entity?.level || (out.subChannel ? 'sub_channel' : out.channel ? 'channel' : 'company');
  const pt = periodType(out);
  const sources = [...new Set(out.metrics.flatMap(m => sourcesFor(m, level, pt).map(r => `${r.source} (${r.page})`)))];
  return { ...out, level, periodType: pt, followUp, goOn: followUp && GO_ON.test(String(text || '').trim()), sources };
}

// Item B12 (24 Dec 2026): a short follow-up ("aur amazon pe?" after "kal ki sales") is understood here, but the fast lane only
// read the raw words and sent it to the agent (10-20 s). For a simple follow-up — one metric, at most one channel, a known
// period, no product / breakdown / comparison — this is the merged question in words the lane reads; null otherwise.
// 25 Dec 2026 (analyst framework D3, paraphrase test): every snapshot metric, not only sales totals — "and this month?" after
// "Bluedart RTO % last month" / "D2C CAC last month" went to the agent while the full question took the lane. Logistics
// metrics keep a named courier (the lane's courier scope); D2C-only metrics carry the D2C channel.
const LANE_WORDS = { gross_revenue: 'gross revenue', gross_revenue_ex_gst: 'gross revenue ex gst', net_revenue: 'net revenue', orders: 'orders', units: 'units', aov: 'aov', asp: 'asp', drr: 'drr', total_ad_spend: 'total ad spend',
  returns_pct: 'returns %', roas: 'roas', cac: 'cac', new_customers: 'new customers', repeat_rate: 'repeat rate', ltv_cac: 'ltv to cac', cir_pct: 'cir %',
  rto_pct: 'rto %', delivered_pct: 'delivered %', ndr_pct: 'ndr %', fasr_pct: 'first attempt success rate', s2d_days: 's2d', shipments: 'shipments' };
const LANE_LOGISTICS = new Set(['rto_pct', 'delivered_pct', 'ndr_pct', 'fasr_pct', 's2d_days', 'shipments']);
export function laneQuestion(intent) {
  if (!intent?.followUp || intent.whyChange || intent.comparison || intent.subChannel || intent.list || intent.goOn) return null;
  if (intent.breakdown && !['channel', 'courier', 'platform'].includes(intent.breakdown)) return null;
  if (intent.metrics?.length !== 1 || (intent.channels?.length || 0) > 1) return null;
  const m = intent.metrics[0], p = intent.period;
  // "by platform" ad spend is the Ads page's total (the lane's total ad spend), not a P&L channel row
  const w = m === 'ad_spend' && intent.breakdown === 'platform' ? LANE_WORDS.total_ad_spend : LANE_WORDS[m];
  if (!w || !p?.start || !p.end || p.empty || p.kind === 'today') return null;   // today is live-only, never the files
  const courier = intent.entity?.level === 'courier' && LANE_LOGISTICS.has(m) ? intent.entity.name : null;
  const by = intent.breakdown && ['channel', 'courier', 'platform'].includes(intent.breakdown) ? ` by ${intent.breakdown}` : '';
  if (intent.entity && !courier) return null;
  if (LANE_LOGISTICS.has(m) && intent.channel) return null;   // logistics in the snapshot is forward / courier, not per channel
  return `${courier ? `${courier} ` : intent.channel ? `${CHANNEL_LABEL[intent.channel] || intent.channel} ` : ''}${w}${by} from ${p.start} to ${p.end}`;
}

const fmtMetrics = ms => ms.map(m => METRICS[m]?.label || m).join(', ');
export function intentLabel(intent) {
  const parts = [];
  if (intent.metrics.length) parts.push(fmtMetrics(intent.metrics));
  if (intent.entity) parts.push(intent.entity.level === 'category' ? `${intent.entity.name} (category)` : intent.entity.several ? `${intent.entity.names.length} products matching "${intent.entity.text}"` : intent.entity.name);
  if (intent.channel) parts.push(CHANNEL_LABEL[intent.channel] || intent.channel);
  if (intent.comparison) parts.push(`${intent.comparison.current.label} vs ${intent.comparison.previous.label}`);
  else if (intent.period) parts.push(intent.period.label);
  return parts.join(' · ');
}

// The block for the model: what was asked, where each number must come from, what the headline must say.
export function intentBlock(intent) {
  if (!intent || (!intent.metrics.length && !intent.entity)) return '';
  const L = ['QUESTION (parsed in code; answer exactly this):'];
  L.push(`- metric: ${intent.metrics.length ? fmtMetrics(intent.metrics) : 'not named (use the topic of the chat)'}`);
  L.push(`- entity: ${intent.entity ? `${intent.entity.level} ${intent.entity.several ? intent.entity.names.slice(0, 10).join(' | ') : intent.entity.name}${intent.entity.category ? ` (category ${intent.entity.category})` : ''}` : intent.subChannel ? `sub-channel ${SUBCHANNEL_LABEL[intent.subChannel]}` : intent.channel ? `channel ${CHANNEL_LABEL[intent.channel]}` : 'company (all channels)'}`);
  if (intent.channel) L.push(`- channel: ${CHANNEL_LABEL[intent.channel] || intent.channel}`);
  if (intent.subChannel) L.push(`- sub-channel: ${SUBCHANNEL_LABEL[intent.subChannel]} ONLY — every number and label is for ${SUBCHANNEL_LABEL[intent.subChannel]}, never the whole channel (D2C = MyFrido + Mobility; Amazon = SC + VC). If the data read has no ${SUBCHANNEL_LABEL[intent.subChannel]}-only figure, say so and label the figure with its real scope — never put a whole-channel number under the ${SUBCHANNEL_LABEL[intent.subChannel]} label. ${['myfrido', 'mobility'].includes(intent.subChannel) ? `period_compare / category_totals scope "${intent.subChannel}"; the P&L tool has no ${SUBCHANNEL_LABEL[intent.subChannel]}-only P&L: say P&L numbers are for D2C (MyFrido + Mobility).` : ''}`.trim());
  if (intent.list) L.push('- answer shape: a LIST / ranking across the products (or items) that match, never one channel total: how many match out of how many (e.g. "52 of 234 products"), the top 10 with their numbers, then "N more — ask for the full list". For product P&L lists use the pnl tool with breakdown.');
  if (intent.comparison) {
    const c = intent.comparison;
    L.push(`- comparison: ${c.current.label} (start=${c.current.start} end=${c.current.end}) vs ${c.previous.label} (start=${c.previous.start} end=${c.previous.end}) — ${c.likeForLike ? `like for like, ${c.days} complete days each` : 'different lengths'}. Use exactly these two ranges for every source; never compare a full period with a partial one. Show a % change column (pp for percentages).`);
  } else if (intent.period) L.push(`- period: ${intent.period.label} (start=${intent.period.start} end=${intent.period.end})`);
  if (intent.breakdown) L.push(`- breakdown: by ${intent.breakdown}`);
  if (intent.sources.length) L.push(`- source (metric registry, the only allowed one): ${intent.sources.slice(0, 3).join('; ')}`);
  if ((intent.level === 'product' || intent.level === 'category') && intent.metrics.some(m => METRICS[m]?.family === 'pnl' || ['units', 'asp', 'returns_pct', 'net_revenue'].includes(m))) {
    L.push(`- product / category P&L numbers (ROAS, ad spend, CM1, CM2, returns, ASP) come ONLY from the pnl tool with product=${JSON.stringify(intent.entity.level === 'category' ? `category:${intent.entity.name}` : intent.entity.names.join('|'))} (the P&L drawer rows). Never use the 90-day ads file or a channel / company total for them, and never put a company or channel total in a product table's Total row.`);
  }
  L.push('- headline (first line): the asked metric for the asked entity and period, as a sentence with the number. Fetch any data you still need in this turn; never ask permission to fetch.');
  return L.join('\n');
}

// What the question asked for, as one RegExp (lib/promiseCheck.js): the months / ranges of its periods, "compare", its
// channel, its product's words and its metrics. A "Shall I fetch …?" that names one of them is an unfinished answer.
const MON_FULL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function askedRe(intent) {
  if (!intent) return null;
  const alt = [];
  const monthsOf = p => { if (!p?.start) return; for (const d of [p.start, p.end]) { const m = Number(d.slice(5, 7)) - 1; alt.push(MON_FULL[m], MON[m]); } };
  if (intent.comparison) { monthsOf(intent.comparison.current); monthsOf(intent.comparison.previous); alt.push('compar\\w*', 'variance', 'previous', 'last month', 'last week', 'same days'); }
  else monthsOf(intent.period);
  // (channel and metric words are left out: "Shall I break the same D2C P&L down by product?" is an offer, not a gap)
  if (intent.entity?.name && !intent.entity.several) alt.push(...tokens(intent.entity.name).filter(w => w.length >= 4 && w !== 'orthotic'));
  return alt.length ? new RegExp(`(?<![\\w])(?:${[...new Set(alt)].join('|')})(?![\\w])`, 'i') : null;
}

export const intentLog = intent => intent ? {
  m: intent.metrics.slice(0, 4), lvl: intent.level, ch: intent.channel || null, ent: intent.entity ? (intent.entity.several ? `${intent.entity.names.length} products` : intent.entity.name).slice(0, 60) : null,
  ...(intent.subChannel ? { sub: intent.subChannel } : {}), ...(intent.list ? { list: true } : {}),
  per: intent.periodType, cmp: intent.comparison ? `${intent.comparison.days}v${intent.comparison.previousDays}` : null, br: intent.breakdown, fu: intent.followUp || undefined,
} : null;

// ── answer guard (fixes 1 + 6): the first line states the asked metric for the asked entity and period ─────────────────
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_T = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "nov 2026", "november 2026" → "Nov 2026"; lower-case month words are never right in a headline
export const fixMonthNames = s => String(s).replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?=\s*(?:'|’)?\d{2,4}\b|\s*\(|\s+mtd\b)/g, (m, a) => MON_T[MON.indexOf(a.slice(0, 3))]);
const plain = s => String(s || '').replace(/\*\*|__|`/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
const isSep = l => /^\s*\|?\s*:?-{2,}/.test(l);
const metricRe = id => new RegExp(`(?<![\\w-])(?:${METRICS[id]?.words || id})(?![\\w])`, 'i');
const entityRe = e => { const w = tokens(e.name).filter(x => x.length >= 3 && !['orthotic', 'frido'].includes(x)); return w.length ? new RegExp(w.slice(-2).map(x => x.replace(/y$/, '(?:y|ie)')).join('[\\s\\S]{0,40}'), 'i') : null; };

const COL_ALIAS = { ad_spend: /\bspend\b/i, gross_revenue: /\b(?:gross|revenue|sales|gmv)\b/i, net_revenue: /\bnet\b/i, orders: /\borders\b/i, units: /\bunits\b/i, shipments: /\bshipments\b/i };
// Where the answer itself states the asked metric: a metric-per-row table (Metric | Current | … ) or a column named like it.
function valueFromTables(text, intent) {
  const lines = String(text).split('\n');
  for (const id of intent.metrics) {
    if (id === 'pnl') continue;
    const re = metricRe(id);
    for (let i = 0; i + 2 < lines.length; i++) {
      if (!/^\s*\|/.test(lines[i]) || !isSep(lines[i + 1])) continue;
      const head = cells(lines[i]).map(plain);
      let j = i + 2;
      const body = [];
      while (j < lines.length && /^\s*\|/.test(lines[j])) body.push(cells(lines[j++]));
      // metric rows
      const row = body.find(r => re.test(plain(r[0])) && !/breakeven|break-even/i.test(plain(r[0])) === !/breakeven/.test(id));
      if (row && row[1] && /\d/.test(row[1])) return { id, value: plain(row[1]), col: head[1], change: head.length > 3 ? plain(row[head.length - 1]) : null, prev: head.length > 3 ? plain(row[2]) : null, prevCol: head[2] };
      // metric column, entity row
      const k = head.findIndex((h, n) => n > 0 && (re.test(h) || COL_ALIAS[id]?.test(h)));
      if (k > 0 && body.length) {
        const er = intent.entity ? entityRe(intent.entity) : null;
        const r = er ? body.find(x => er.test(plain(x[0]))) : null;
        if (r && /\d/.test(r[k] || '')) return { id, value: plain(r[k]), col: head[k] };
        // no entity asked: the table's own Total row ("Total ad spend last 90 days" → the platform table's Total)
        const tot = !intent.entity ? body.find(x => /^total\b/i.test(plain(x[0]))) : null;
        if (tot && /\d/.test(tot[k] || '')) return { id, value: plain(tot[k]), col: head[k], total: true };
      }
    }
  }
  return null;
}

export function headlineGuard(text, intent, opts = {}) {
  const sc = subChannelFix(text, intent, opts.sources);
  const r0 = headlineGuard0(sc.text, intent, opts);
  const r = sc.fixed && !r0.fixed ? { text: r0.text, fixed: sc.fixed } : r0;
  const c = compareChangeFix(r.text, intent);
  return c.fixed ? { text: c.text, fixed: r.fixed ? `${r.fixed}+${c.fixed}` : c.fixed } : r;
}
// A comparison headline always carries the change (item B10, 24 Dec 2026: "Bluedart RTO % is 6.9% for 1–23 Dec, vs 12.3% in
// 1–23 Nov" lost its −5.4 pp). Two values of one unit in the headline and no change → the change is added from those two
// numbers: rates in pp, ₹ and counts in %. The first value is the current period (the order every compare template uses).
const CHANGE_SAID = /[▲▼]|\bpp\b|[+−-]\s?\d+(?:\.\d+)?\s?%|\b(?:up|down|rose|fell|grew|dropped|declined|increased|decreased)\s+(?:by\s+)?[+−-]?[₹\d]/i;
const NUM = { pct: /(-?\d+(?:\.\d+)?)\s?%/g, inr: /₹\s?(\d[\d,]*(?:\.\d+)?)\s?(Cr|L|K)?\b/g };
const inrVal = (n, u) => Number(String(n).replace(/,/g, '')) * ({ Cr: 1e7, L: 1e5, K: 1e3 }[u] || 1);
export function compareChangeFix(text, intent) {
  if (!text || !intent?.comparison) return { text, fixed: null };
  const lines = String(text).split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0 || /^\s*\|/.test(lines[i])) return { text, fixed: null };
  const head = lines[i], p = plain(head);
  if (CHANGE_SAID.test(p)) return { text, fixed: null };
  let add = null;
  const pc = [...p.matchAll(NUM.pct)].map(m => Number(m[1]));
  const rs = [...p.matchAll(NUM.inr)].map(m => inrVal(m[1], m[2]));
  if (pc.length >= 2 && rs.length < 2) { const d = pc[0] - pc[1]; if (Number.isFinite(d)) add = `${d < 0 ? '▼' : d > 0 ? '▲' : ''}${Math.abs(d).toFixed(1)} pp`; }
  else if (rs.length >= 2 && rs[1]) { const d = (rs[0] - rs[1]) / rs[1] * 100; if (Number.isFinite(d)) add = `${d < 0 ? '▼' : d > 0 ? '▲' : ''}${Math.abs(d).toFixed(1)}%`; }
  if (!add) return { text, fixed: null };
  // right after the clause that holds the second value ("… vs 12.3% in 1–23 Nov 2026 (▼5.4 pp), but …"), else at the end
  const re = pc.length >= 2 && rs.length < 2 ? /-?\d+(?:\.\d+)?\s?%/g : /₹\s?\d[\d,]*(?:\.\d+)?\s?(?:Cr|L|K)?\b/g;
  const ms = [...head.matchAll(re)];
  const after = ms[1] ? ms[1].index + ms[1][0].length : -1;
  const rest = after >= 0 ? head.slice(after) : '';
  const stop = rest.search(/,\s|\s[—–-]\s|\*\*|\.\s|\.$|$/);
  const at = after >= 0 ? after + (stop < 0 ? rest.length : stop) : head.replace(/\*\*\s*$/, '').replace(/[.\s]+$/, '').length;
  lines[i] = `${head.slice(0, at).replace(/\s+$/, '')} (${add})${head.slice(at)}`;
  return { text: lines.join('\n'), fixed: 'compare_change' };
}
// A MyFrido / Mobility question: the headline's label must match the scope its NUMBER comes from (canary 00124: never relabel a
// number to a narrower scope). The headline's first ₹ figure is looked up in the tool texts this answer used:
//   - found in a sub-channel source (a text scoped to MyFrido / Mobility, or a "MyFrido" row of a D2C breakdown) → the label
//     names the sub-channel (a "D2C" headline is relabelled);
//   - found only in a D2C-wide source → the label says D2C (MyFrido + Mobility) and a note says the sub-channel figure is not in
//     the data read;
//   - not found, or no sources given → no change.
const figureOf = s => (plain(s).match(/₹\s?[\d,]+(?:\.\d+)?\s?(?:Cr|L|K)?\b/) || [null])[0];
function scopeEvidence(sources, L) {
  const sub = [], d2c = [];
  for (const t of [].concat(sources || []).filter(Boolean)) {
    const ls = String(t).split('\n');
    const head = ls.find(l => l.trim()) || '';
    const scoped = new RegExp(`\\b${L}\\b`, 'i').test(head.split('·')[0]);
    for (const l of ls) (scoped || new RegExp(`^\\s*\\|?\\s*${L}\\b`, 'i').test(l) ? sub : d2c).push(l);
  }
  return { sub: sub.join('\n'), d2c: d2c.join('\n') };
}
function subChannelFix(text, intent, sources) {
  if (!text || !['myfrido', 'mobility'].includes(intent?.subChannel) || !sources) return { text, fixed: null };
  const L = SUBCHANNEL_LABEL[intent.subChannel];
  const lines = String(text).split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0) return { text, fixed: null };
  const fig = figureOf(lines[i]);
  if (!fig) return { text, fixed: null };
  const ev = scopeEvidence(sources, L);
  const inSub = ev.sub.includes(fig), inD2c = !inSub && ev.d2c.includes(fig);
  const namesSub = new RegExp(`\\b${L}\\b`, 'i').test(lines[i]);
  let fixed = null;
  if (inSub && !namesSub && /\bD2C\b/.test(lines[i])) { lines[i] = lines[i].replace(/\bD2C\b(?:\s*\(MyFrido \+ Mobility\))?/, L); fixed = 'sub_channel_label'; }
  if (inSub) for (let k = 0; k < lines.length; k++) if (/^\s*_?Sources?:/i.test(lines[k]) && /D2C \(MyFrido \+ Mobility\)/.test(lines[k])) { lines[k] = lines[k].replace(/D2C \(MyFrido \+ Mobility\)/, `${L} (D2C)`); fixed = 'sub_channel_label'; }
  if (inD2c) {
    if (namesSub) lines[i] = lines[i].replace(new RegExp(`\\b${L}\\b(?:\\s*\\(D2C\\))?`, 'i'), 'D2C (MyFrido + Mobility)');
    lines.splice(i + 1, 0, '', `_${L} on its own is not in the data I read for this period — the figure above is D2C (MyFrido + Mobility)._`);
    for (let k = 0; k < lines.length; k++) if (/^\s*_?Sources?:/i.test(lines[k])) lines[k] = lines[k].replace(new RegExp(`${L} \\(D2C\\)`, 'i'), 'D2C (MyFrido + Mobility)');
    fixed = 'sub_channel_scope';
  }
  return { text: lines.join('\n'), fixed };
}
function headlineGuard0(text, intent, { hasRanked = false } = {}) {
  if (!text || !intent || !intent.metrics.length || intent.metrics.includes('pnl') && intent.metrics.length === 1) return { text, fixed: null };
  const lines = String(text).split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0 || /^\s*\|/.test(lines[i])) return { text, fixed: null };
  let head = lines[i];
  let fixed = null;
  const months = fixMonthNames(head);
  if (months !== head) { head = months; fixed = 'month_names'; }
  // a table template ("— X (col), top of 12.") on a table that is not a ranked list
  if (!hasRanked && /,\s*top of \d+\.\s*$/.test(plain(head))) { head = head.replace(/,\s*top of \d+\.\s*$/, '.'); fixed = 'top_of_n'; }
  const p = plain(head);
  const hasMetric = intent.metrics.some(id => metricRe(id).test(p)) || (intent.metrics.includes('cm2') && /cm2|profit after ads/i.test(p));
  const er = intent.entity && !intent.entity.several && ['product', 'category', 'sku'].includes(intent.entity.level) ? entityRe(intent.entity) : null;
  const hasEntity = !er || er.test(p);
  if (hasMetric && hasEntity && /\d/.test(p)) { lines[i] = head; return { text: lines.join('\n'), fixed }; }
  // rebuild the headline from the answer's own table (the numbers there passed the number check)
  const v = valueFromTables(text, intent);
  if (!v) { lines[i] = head; return { text: lines.join('\n'), fixed: fixed || 'headline_unfixed' }; }
  const who = intent.entity && !intent.entity.several ? intent.entity.name : intent.subChannel ? SUBCHANNEL_LABEL[intent.subChannel] : intent.channel ? CHANNEL_LABEL[intent.channel] : v.total && intent.metrics.includes('ad_spend') ? 'all platforms' : null;
  // "last 90 days": the rolling file's own window may end a day earlier than the parsed range, so the words, not dates
  const when = intent.comparison ? `${intent.comparison.current.label}` : intent.periodType === 'last_90_days' ? 'last 90 days' : intent.period ? intent.period.label : '';
  const label = METRICS[v.id]?.label || v.id;
  const tail = v.change && /\d/.test(v.change) ? ` vs ${v.prev} (${intent.comparison?.previous?.label || v.prevCol}), ${v.change}` : '';
  const line = `**${label} ${v.value}**${who ? ` · ${who}` : ''}${intent.channel && who !== CHANNEL_LABEL[intent.channel] && !intent.subChannel ? ` · ${CHANNEL_LABEL[intent.channel]}` : ''}${when ? ` · ${when}` : ''}${tail}.`;
  // the old first line stays under the new headline only when it says something besides a number template
  const keep = !/^\*\*[^*]+\*\*\s*[—-]/.test(head.trim()) && !/top of \d+/.test(head);
  lines.splice(i, 1, line, ...(keep ? ['', head] : []));
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), fixed: 'headline_rebuilt' };
}

export const P_CHANNELS = PNL_CHANNELS;
export { rangeLabel };
