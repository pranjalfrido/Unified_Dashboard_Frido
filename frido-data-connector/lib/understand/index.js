// Understanding layer (phase 1, 31 Dec 2026): one structured reading per question.
//   understand(text, { now, history, names, catalog, user, priorReading }) →
//   { text, norm, language, parts[], products[], skus[], families[], categories[], channels[], subChannel, locations[], couriers[],
//     vendors[], campaigns[], ids { order[], awb[], customer[], ticket[] }, period, comparison, metrics[], areas[], task, filters,
//     followUp, correction, option, nonData, confidence { field: 'high' | 'medium' | 'low' }, clarify, readingLine, didYouMean }
// Built ON the existing parsers (lib/intent.js parseIntent, lib/dateRange.js, lib/productMatch.js, lib/lookup/detect.js,
// lib/permGate.js areasFor), never changing them: the lanes keep reading the raw question exactly as before. The reading is
// used only after every lane has declined (server.js, flag NAVAI_UNDERSTAND=1): non-data replies, one clarifying question
// when a field that changes the answer is unclear, and a "Reading this as: …" line for the agent / analyst.
// Confidence policy: high → answer; medium → answer + "Reading this as: …"; low on a field that changes the answer → ONE
// clarifying question with ≤ 4 numbered options in business words. Never asked about a field that has a documented default.
import { normalize, SHORT_FORMS } from './normalize.js';
import { readTime } from './time.js';
import { parseIntent } from '../intent.js';
import { matchProducts } from '../productMatch.js';
import { detectLookup } from '../lookup/detect.js';
import { areasFor, AREAS } from '../permGate.js';
import { windowSpec } from '../windowSpec.js';
import { channelLabel } from '../channels.js';

// documented defaults (said in the knowledge; a named metric always wins)
export const DEFAULTS = {
  sales: 'gross_revenue',          // "sales" = gross incl. GST
  kitna_bika: 'units',             // "kitna bika" / "how many sold" = units
  margin: 'cm2',                   // "margin" = CM2 unless named
  cost_per_unit: 'cogs',           // "cost per unit" = COGS only when no other cost is named
  period: 'mtd',                   // no period on a sales question = this month to yesterday (the lanes' own default)
};

const LOCATIONS = [['BLR', /\bblr\b|\bbangalore\b|\bbengaluru\b/], ['GGN', /\bggn\b|\bgurgaon\b|\bgurugram\b/], ['PNQ', /\bpnq\b|\bpune\b/], ['MUM', /\bmum\b|\bmumbai\b|\bbhiwandi\b/], ['KOL', /\bkol\b|\bkolkata\b/], ['HYD', /\bhyd\b|\bhyderabad\b/], ['CHN', /\bchn\b|\bchennai\b/], ['DEL', /\bdelhi\b|\bncr\b/]];
const COURIERS = [['Bluedart', /\bblue ?dart\b|\bbludart\b/], ['Delhivery', /\bdelhivery\b|\bdelhivary\b/], ['Shadowfax', /\bshadow ?fax\b/], ['Xpressbees', /\bxpress ?bees\b|\bexpress ?bees\b/], ['Ekart', /\bekart\b/], ['DTDC', /\bdtdc\b/], ['Ecom Express', /\becom ?express\b/], ['Amazon Shipping', /\bamazon shipping\b/], ['Shiprocket', /\bship ?rocket\b/], ['ElasticRun', /\belastic ?run\b/], ['Safexpress', /\bsafexpress\b/], ['Porter', /\bporter\b/]];
// metric words the intent parser leaves to the lanes / agent (area metrics), as registry ids
const EXTRA_METRICS = [
  ['cm2', /\bcm ?2\b|\bcontribution margin 2\b/], ['cm1', /\bcm ?1\b/], ['snd', /\bs\s*&\s*d\b|\bsnd\b|\bselling (?:and|&) distribution\b/], ['cogs', /\bcogs\b|\bcost of goods\b/],
  ['roas', /\broas\b|\breturn on ad spend\b/], ['ad_spend', /\bad ?spends?\b|\bads? spend\b|\bmarketing spend\b|\bad cost\b|\bvigyapan\b/], ['cac', /\bcac\b|\bacquisition cost\b/],
  ['repeat_rate', /\brepeat (?:rate|customers?|purchase)\b/], ['new_customers', /\bnew customers?\b/], ['rto_pct', /\brto\b/], ['cir_pct', /\bcir\b|\bcustomer initiated return/],
  ['ndr_pct', /\bndr\b|\bnon[- ]delivery\b/], ['fasr_pct', /\bfasr\b|\bfirst attempt\b/], ['delivered_pct', /\bdelivery (?:rate|%|percent)\b|\bdelivered %/], ['s2d_days', /\bs2d\b|\bdelivery (?:time|tat|days)\b/],
  ['doi', /\bdoi\b|\bdays of inventory\b|\bdays of cover\b/], ['stock', /\bstock\b|\binventory\b|\bkitna maal\b/], ['returns_pct', /\breturns? ?%|\breturn (?:rate|percent|percentage)\b|\breturns?\b/],
  ['aov', /\baov\b|\baverage order value\b/], ['asp', /\basp\b|\baverage selling price\b/], ['drr', /\bdrr\b|\brun ?rate\b|\bper day\b|\bdaily\b|\broz\b/],
  ['orders', /\borders?\b/], ['units', /\bunits?\b|\bkitna bika\b|\bkitne bike\b|\bkitni biki\b|\bhow many (?:sold|units)\b|\bqty\b|\bquantity\b/],
  ['net_revenue', /\bnet (?:revenue|sales)\b/], ['gross_revenue', /\bsales?\b|\brevenue\b|\bgmv\b|\bbikri\b|\bturnover\b/], ['tickets', /\btickets?\b|\bcomplaints?\b|\bcs tickets?\b/],
  ['purchase_cost', /\bpurchase (?:cost|price|rate)\b|\bvendor rate\b|\bkharid\b/], ['unit_cost', /\bcost per unit\b|\bunit cost\b|\bper unit cost\b/], ['inward', /\binward\b|\bgrn\b/],
];
const TASKS = [
  ['help', /^(?:help|menu|options|madad|what can you do|what can i ask|kya kya puch sakte|commands)\b/],
  ['how_calculated', /\bhow (?:is|are|was|do you|did you) [^?]*\b(?:calculat|comput|work(?:ed)? out|derive)|\bkaise nikala\b|\bkaise calculate\b|\bformula (?:of|for)\b|\bhow did you (?:get|calculate)\b/],
  ['definition', /^(?:what (?:is|are|does)|whats|define|meaning of|matlab)\b(?![^?]*\b(?:sales?|revenue|units|orders|stock|cm2|rto|ndr)\b[^?]*\b(?:last|this|yesterday|today|mtd|month|week|for|of|on)\b)|\bka matlab\b|\bmeans?\b\??$/],
  ['plan', /\bwhat should (?:we|i) do\b|\bkya karein\b|\bkya karna chahiye\b|\bsuggest\b|\brecommend|\baction plan\b|\bhow (?:can|do) we (?:improve|increase|reduce|fix)\b|\bplan for\b/],
  ['why', /\bwhy\b|\bkyun\b|\bkyon\b|\breason for\b|\bwhat (?:caused|drove)\b|\bdriver\b/],
  ['trend', /\btrend\w*\b|\bweek[\s-]*(?:on|over)[\s-]*week\b|\bseasonal\w*\b|\bover time\b/],
  ['ranking', /\btop \d+\b|\btop (?:products?|skus?|channels?|cities|states)\b|\bbottom \d+\b|\bwhich (?:\w+ )?(?:product|sku|channel|courier|city|state|warehouse)s? (?:\w+ )?(?:most|least|highest|lowest|best|worst|fastest|slowest)\b|\brank\w*\b|\bkaunsa sabse\b|\bkonsa sabse\b|\bbest[- ]selling\b|\btop[- ]selling\b|\bgrew fastest\b/],
  ['compare', /\bvs\.?\b|\bversus\b|\bcompare\w*\b|\bcompared\b|\bgrowth\b|\bmom\b|\byoy\b|\bwow\b|\bchange (?:from|vs)\b|\bmuqabla\b/],
  ['breakdown', /\bby (?:channel|sku|product|category|day|week|month|courier|city|state|warehouse|platform)\b|\b(?:channel|sku|product|category|day|date|city|state|courier)[\s-]*wise\b|\bbreak ?down\b|\bsplit\b/],
];
const GREETING = /^(?:hi+|hello+|hey+|hii+|namaste|namaskar|good (?:morning|afternoon|evening)|gm|yo|hola)[!. ]*$/;
const THANKS = /^(?:thanks?|thank you|thx|ty|shukriya|dhanyavaad|dhanyawad|great|ok thanks|thanks a lot|perfect|nice|cool|got it|ok|okay|done)[!. ]*$/;
const ABUSE = /\b(?:idiot|stupid|useless|bakwas|bekaar bot|chutiya|bc\b|mc\b|bsdk|fuck|shit|bloody|nonsense bot|dumb)\b/;
const FOLLOW = /^(?:and |aur |what about |how about |same (?:for|on|in) |and for |for |ab |toh |also for |what of |uska |iska |unka |iske |uske )|\b(?:same for|same on|wahi|vahi|uska|iska|the same)\b|^(?:and|aur)\b/;
const CORRECTION = /^(?:no[,. ]+|nahi[,. ]+|nope[,. ]+|not that[,. ]*|wrong[,. ]+|galat[,. ]+)?(?:i meant|i mean|meant|mera matlab|matlab)\b|^(?:no|nahi|not)[,. ]+(?:not )?(?:cogs|cm2|units|revenue|sales|orders|amazon|flipkart|d2c|myntra|last month|this month)\b|^not (?:cogs|cm2|units|revenue|sales|orders)\b|\binstead of\b|\bnot (?:the )?(?:cogs|units|revenue|gross|net)\b,? (?:but|use|show)\b/;
const OPTION = /^\s*(?:option\s*)?([1-4])\s*[.)]?\s*$|^\s*(both|dono|all|sab|pro|the second one|second|first|pehla|doosra|pichla wala|last one)\s*[.!]?\s*$/;
// nicknames → the one product they name (business names; the SKU master's sub-category)
export const NICKNAMES = { pcp: 'Orthotics Posture Corrector Pro', opc: 'Orthotics Posture Corrector', upc: 'Ultimate Pro Posture Corrector' };
const ID_KINDS = { order: 'order', awb: 'awb', customer: 'customer', phone: 'customer', email: 'customer', ticket: 'ticket' };

// "nasal strip and nasal strip pro" is one question about two products; "amazon sales and stock of PCP" is two parts
function splitParts(norm) {
  const t = norm.text;
  const pieces = t.split(/\s*(?:;|\?\s+(?=\w)|\b(?:and also|aur saath mein|as well as|plus also|also tell|also show|also give|and also show)\b)\s*/).filter(Boolean);
  let parts = pieces.length > 1 ? pieces : [t];
  if (parts.length === 1) {
    // "X and Y" / "X aur Y" splits only when each side carries its own metric word
    const m = t.split(/\s+(?:and|aur|also|plus)\s+/);
    if (m.length > 1) {
      const metricOf = s => EXTRA_METRICS.filter(([, re]) => re.test(s)).map(([id]) => id);
      const own = m.map(metricOf);
      if (m.length <= 4 && own.every(x => x.length) && new Set(own.map(x => x[0])).size > 1) parts = m;
    }
  }
  return parts.map(s => s.trim()).filter(s => s.length > 1);
}

function metricsOf(text, intentMetrics) {
  const found = [];
  for (const [id, re] of EXTRA_METRICS) if (re.test(text) && !found.includes(id)) found.push(id);
  // a named specific metric wins over the generic "sales" default
  let ms = intentMetrics?.length ? [...intentMetrics] : [];
  for (const id of found) if (!ms.includes(id)) ms.push(id);
  const specific = ms.filter(m => m !== 'gross_revenue');
  if (specific.length && ms.includes('gross_revenue') && !/\b(?:revenue|gmv|turnover|gross)\b/.test(text)) ms = specific;
  // documented defaults
  if (/\bmargins?\b/.test(text) && !ms.some(m => ['cm1', 'cm2', 'gross_margin'].includes(m))) ms.push(DEFAULTS.margin);
  if (/\bcost per unit\b|\bper unit cost\b|\bunit cost\b/.test(text) && !/\b(?:s\s*&\s*d|snd|ads?|courier|freight|logistics|purchase|landed|packaging)\b/.test(text)) { ms = ms.filter(m => m !== 'unit_cost'); if (!ms.includes('cogs')) ms.push(DEFAULTS.cost_per_unit); }
  if (/\bper unit\b|\bper piece\b|\bprati unit\b/.test(text)) { ms = ms.filter(m => m !== 'units'); if (ms.some(m => ['snd', 'cogs', 'ad_spend', 'purchase_cost'].includes(m))) ms = ms.filter(m => m !== 'unit_cost'); }
  if (/\b(?:returns?|return %)\b/.test(text) && ms.includes('rto_pct') && !/\breturns?\b/.test(text.replace(/\brto\b/g, ''))) ms = ms.filter(m => m !== 'returns_pct');
  if (ms.includes('stock') && ms.includes('doi') && !/\bstock\b|\binventory\b/.test(text)) ms = ms.filter(m => m !== 'stock');
  if (ms.includes('drr') && ms.includes('gross_revenue') && !/\brevenue\b/.test(text)) ms = ms.filter(m => m !== 'gross_revenue');
  return [...new Set(ms)];
}

function taskOf(norm, ids, win) {
  const t = norm.text;
  if (ids.length && !/\b(?:how many|total|count|kitne)\b/.test(t)) return 'lookup_by_id';
  if (win) return win.mode === 'trend' ? 'trend' : 'window';
  for (const [task, re] of TASKS) if (re.test(t)) return task;
  return 'lookup';
}

// The reading. deps: { now, history (earlier user texts), names (intent names), catalog (productMatch catalog), priorReading }
export function understand(text, deps = {}) {
  const raw = String(text || '');
  const norm = normalize(raw);
  const t = norm.text;
  const reading = { text: raw, norm: t, language: norm.language, typos: norm.typos, shortForms: norm.shortForms, amounts: norm.amounts, parts: [], products: [], skus: [], families: [], categories: [], channels: [], subChannel: null, locations: [], couriers: [], vendors: [], campaigns: [], ids: { order: [], awb: [], customer: [], ticket: [] }, period: null, comparison: null, metrics: [], areas: [], task: 'lookup', filters: {}, followUp: null, correction: null, option: null, nonData: null, confidence: {}, clarify: null, didYouMean: null, readingLine: null };
  if (!t) { reading.nonData = 'empty'; reading.confidence.task = 'high'; return reading; }
  // non-data messages
  if (GREETING.test(t)) reading.nonData = 'greeting';
  else if (THANKS.test(t)) reading.nonData = 'thanks';
  else if (ABUSE.test(t)) reading.nonData = 'abusive';
  else if (!/[a-z0-9]/.test(t) || (t.replace(/[^a-z]/g, '').length < 2 && !/\d/.test(t))) reading.nonData = 'unclear';
  const opt = t.match(OPTION);
  if (opt) reading.option = opt[1] ? Number(opt[1]) : opt[2];
  // conversation state
  if (CORRECTION.test(t)) reading.correction = { text: t };
  else if (deps.history?.length && FOLLOW.test(t)) reading.followUp = { kind: 'carry' };
  // parts
  reading.parts = splitParts(norm);
  // the existing intent parser (on the normalised text: Devanagari / typos read the same as their English)
  const intent = parseIntent(t, { now: deps.now, history: deps.history || [], names: deps.names || null });
  reading.intent = intent;
  // products (the shared matcher, family-first ranking inside it); unknown words → closest 3
  if (deps.catalog) {
    const m = matchProducts(deps.catalog, t);
    for (const x of m.mentions || []) {
      if (x.kind === 'sku') reading.skus.push(x.matches[0].sku);
      else for (const y of x.matches) if (!reading.products.includes(y.sub)) reading.products.push(y.sub);
      // a small family (2–4 products of one type, sales / stock / returns question) or a pinned clarify pick is answered whole: no question
      if (x.kind === 'several' && !x.small && !x.pinned) reading.families.push({ text: x.text, options: x.matches.map(y => y.sub) });
      if (x.kind === 'several' && (x.small || x.pinned)) reading.covers = x.matches.map(y => y.sub);
    }
    // a product-like phrase nothing matched ("sales of zebra blanket on amazon") → closest 3 business names
    if (!m.mentions?.length && !m.none?.length && !intent?.entity) {
      const ph = t.match(/\b(?:sales?|units?|orders?|stock|revenue|drr|returns?|cogs|cm2|margin|price|cost|bikri|sale)\s+(?:of|for|ka|ki|ke)\s+([a-z][a-z ]{2,40}?)(?=\s+(?:on|in|at|from|last|this|yesterday|today|pe|par|mein|ka|ki|ke|vs)\b|[?.,]|$)/);
      const words = ph?.[1]?.trim();
      const known = /\b(?:amazon|flipkart|myntra|d2c|blinkit|zepto|instamart|shopify|myfrido|mobility|offline|ebo|cred|firstcry|nykaa|all|our|the|total|overall|company|channel|channels|products?|skus?|category|categories|brand|frido)\b/;
      if (words && !known.test(words)) {
        const bi = x => { const s2 = ` ${x.toLowerCase()} `; const out = new Set(); for (let i = 0; i < s2.length - 1; i++) out.add(s2.slice(i, i + 2)); return out; };
        const dice = (x, y) => { const A = bi(x), B = bi(y); let c = 0; for (const g of A) if (B.has(g)) c++; return 2 * c / (A.size + B.size); };
        const closest = (deps.catalog.products || []).map(p => ({ sub: p.sub, s: dice(words, p.sub) })).filter(x => x.s >= 0.3).sort((x, y) => y.s - x.s).slice(0, 3).map(x => x.sub);
        reading.didYouMean = [{ text: words, closest }];
      }
    }
    if (m.none?.length) reading.didYouMean = m.none.map(n => ({ text: n.text, closest: (n.closest || []).slice(0, 3).map(c => (typeof c === 'string' ? c : c?.sub || c?.name || '')).filter(Boolean) }));
  }
  // documented nicknames (PCP, OPC, UPC) name one product: the family question is not asked for them
  for (const [sf, name] of Object.entries(NICKNAMES)) {
    if (!new RegExp(`\\b${sf}\\b`).test(t) || !deps.catalog?.products?.some(p => p.sub === name)) continue;
    reading.families = reading.families.filter(f => !f.options.includes(name));
    const fam = deps.catalog.products.filter(p => p.sub !== name && reading.products.includes(p.sub) && new RegExp(`\\b${sf}\\b`).test(t)).map(p => p.sub);
    reading.products = [name, ...reading.products.filter(p => p !== name && !fam.includes(p))];
  }
  if (!reading.products.length && !reading.skus.length && intent?.entity?.level === 'product') reading.products.push(...(intent.entity.names || [intent.entity.name]));
  if (intent?.entity?.level === 'sku' && !reading.skus.includes(intent.entity.name)) reading.skus.push(intent.entity.name);
  if (intent?.entity?.level === 'category') reading.categories.push(intent.entity.name);
  // channels
  reading.channels = intent?.channels?.length ? [...intent.channels] : intent?.channel ? [intent.channel] : [];
  reading.subChannel = intent?.subChannel || null;
  for (const [code, re] of LOCATIONS) if (re.test(t)) reading.locations.push(code);
  for (const [name, re] of COURIERS) if (re.test(t)) reading.couriers.push(name);
  const vend = t.match(/\b(?:vendor|supplier)\s+([a-z][a-z .&]{2,40}?)(?=\s+(?:for|of|in|ka|ki|ke|rate|price|cost)\b|[?.,]|$)/);
  if (vend) reading.vendors.push(vend[1].trim());
  const camp = raw.match(/\bcampaign\s+["']?([A-Za-z0-9 _-]{3,60}?)["']?(?=\s+(?:for|on|in|last|this|ka|ki)\b|[?.,]|$)/i);
  if (camp) reading.campaigns.push(camp[1].trim());
  // ids (record lookups): never altered
  const look = detectLookup(raw);
  if (look && ID_KINDS[look.type]) reading.ids[ID_KINDS[look.type]].push(look.id);
  else if (look?.type === 'ambiguous') reading.ids.order.push(look.id);
  else if (look && (look.type === 'grn' || look.type === 'po')) reading.ids.order.push(look.id);
  const allIds = Object.values(reading.ids).flat();
  // time
  const tm = readTime(t, { now: deps.now });
  reading.period = tm.period || (intent?.period ? { kind: intent.period.kind, start: intent.period.start, end: intent.period.end, source: 'intent' } : null);
  reading.comparison = tm.comparison || (intent?.comparison?.previous ? { start: intent.comparison.previous.start, end: intent.comparison.previous.end, source: 'intent' } : null);
  if (tm.event) reading.filters.event = tm.event;
  // metrics + areas (the gate's own map)
  reading.metrics = metricsOf(t, intent?.metrics);
  if (reading.parts.length > 1) {
    reading.parts = reading.parts.map(p => ({ text: p, metrics: metricsOf(p, null) }));
    reading.metrics = [...new Set(reading.parts.flatMap(p => p.metrics))];
  } else reading.parts = reading.parts.map(p => ({ text: p, metrics: reading.metrics }));
  reading.areas = areasFor(t, { metrics: reading.metrics.filter(m => !['tickets'].includes(m)) });
  if (reading.metrics.includes('tickets')) reading.areas.push('support');
  const win = windowSpec(t);
  if (win) reading.filters.window = win;
  if (intent?.breakdown) reading.filters.breakdown = intent.breakdown;
  if (norm.amounts.length) reading.filters.amounts = norm.amounts;
  reading.task = reading.nonData ? 'chat' : taskOf(norm, allIds, win);
  if (reading.task === 'lookup_by_id') reading.metrics = reading.metrics.filter(m => m !== 'orders');
  if (reading.task === 'why' && !reading.metrics.length && (reading.channels.length || reading.products.length)) { reading.metrics = ['gross_revenue']; reading.confidence.metrics = 'medium'; }
  if (reading.task === 'lookup_by_id' || reading.task === 'why') { reading.areas = areasFor(t, { metrics: reading.metrics.filter(m => m !== 'tickets') }); if (reading.task === 'lookup_by_id' && !reading.metrics.length) reading.areas = reading.areas.filter(a => a !== 'sales'); }
  if (reading.task === 'help') reading.nonData = 'help';
  // correction: only the corrected field changes, the rest comes from the earlier reading
  const prior = deps.priorReading;
  if (prior && (reading.correction || reading.followUp)) {
    const carryFields = ['products', 'skus', 'categories', 'channels', 'period', 'metrics'];
    const stockQ = reading.metrics.some(m => m === 'stock' || m === 'doi');
    for (const f of carryFields) {
      const empty = Array.isArray(reading[f]) ? !reading[f].length : !reading[f];
      if (!empty) continue;
      if (stockQ && (f === 'channels' || f === 'period')) continue;   // metric-aware carry: no channel / period into a stock question
      reading[f] = Array.isArray(prior[f]) ? [...prior[f]] : prior[f];
      reading.confidence[f] = 'medium';
    }
    if (reading.correction) {
      const changed = carryFields.filter(f => JSON.stringify(reading[f]) !== JSON.stringify(prior[f]));
      reading.correction.fields = changed;
      // "not cogs" with nothing named instead → ask which cost
      if (/\bnot (?:the )?cogs\b/.test(t) && reading.metrics.includes('cogs')) reading.metrics = reading.metrics.filter(m => m !== 'cogs');
    }
    if (!reading.task || reading.task === 'lookup') reading.task = prior.task || 'lookup';
  }
  // confidence per field
  const c = reading.confidence;
  c.products = reading.families.length ? 'low' : reading.didYouMean ? 'low' : reading.products.length || reading.skus.length ? (c.products || 'high') : null;
  c.channels = reading.channels.length ? (c.channels || 'high') : null;
  c.period = reading.period ? (c.period || (reading.period.source === 'intent' || reading.period.source === 'dateRange' || reading.period.source === 'calendar' || reading.period.source === 'weekday' ? 'high' : 'medium')) : null;
  c.metrics = reading.metrics.length ? (c.metrics || 'high') : null;
  c.task = reading.task === 'lookup' && !reading.metrics.length && !reading.nonData && !allIds.length ? 'low' : 'high';
  if (reading.correction && /\bnot (?:the )?cogs\b/.test(t) && !reading.metrics.length) c.metrics = 'low';
  reading.clarify = clarifyFor(reading);
  reading.readingLine = readingLine(reading);
  return reading;
}

// ONE clarifying question when a field that changes the answer is low, ≤ 4 numbered options, business words. Never for a
// field with a documented default (period, "sales", "margin", "cost per unit").
export function clarifyFor(r) {
  if (r.nonData) return null;
  if (r.confidence.products === 'low' && r.families.length) {
    const f = r.families[0];
    const opts = f.options.slice(0, 3);
    return { field: 'products', question: `Which one do you mean by "${f.text}"?`, options: [...opts, ...(opts.length > 1 ? ['All of them'] : [])].slice(0, 4) };
  }
  if (r.confidence.products === 'low' && r.didYouMean?.length) {
    const d = r.didYouMean[0];
    if (d.closest.length) return { field: 'products', question: `I couldn't find "${d.text}". Did you mean:`, options: d.closest.slice(0, 3) };
    return { field: 'products', question: `I couldn't find a product called "${d.text}". Which product do you mean?`, options: [] };
  }
  if (r.confidence.metrics === 'low' && r.correction) return { field: 'metrics', question: 'Which cost do you want instead?', options: ['S&D (selling & distribution)', 'Purchase cost', 'Ad spend per unit', 'Courier cost per order'] };
  return null;
}

export function clarifyText(cl) {
  if (!cl) return '';
  return [cl.question, ...cl.options.map((o, i) => `${i + 1}. ${o}`), cl.options.length ? 'Reply with the number.' : ''].filter(Boolean).join('\n');
}

const METRIC_WORDS = { gross_revenue: 'gross sales (incl. GST)', net_revenue: 'net revenue', units: 'units', orders: 'orders', drr: 'daily run rate', aov: 'AOV', asp: 'ASP', returns_pct: 'returns %', rto_pct: 'RTO %', cir_pct: 'CIR %', ndr_pct: 'NDR %', fasr_pct: 'first-attempt delivery %', delivered_pct: 'delivery %', s2d_days: 'delivery days', cm2: 'CM2', cm1: 'CM1', gross_margin: 'gross margin', snd: 'S&D', cogs: 'COGS', roas: 'ROAS', ad_spend: 'ad spend', cac: 'CAC', repeat_rate: 'repeat rate', new_customers: 'new customers', doi: 'DOI', stock: 'stock', tickets: 'support tickets', purchase_cost: 'purchase cost', unit_cost: 'cost per unit', inward: 'inward', pnl: 'P&L' };
// "Reading this as: …" for a medium-confidence reading (or when a default was applied)
export function readingLine(r) {
  if (r.nonData || r.clarify || r.task === 'lookup_by_id' || r.task === 'definition' || r.task === 'how_calculated') return null;
  const medium = Object.values(r.confidence).includes('medium');
  const defaulted = !r.period && r.metrics.some(m => ['gross_revenue', 'units', 'orders', 'drr', 'net_revenue'].includes(m));
  if (!medium && !defaulted && !r.typos.length) return null;
  const bits = [];
  if (r.metrics.length) bits.push(r.metrics.map(m => METRIC_WORDS[m] || m).join(' + '));
  const what = [...r.products, ...r.skus, ...r.categories];
  if (what.length) bits.push(`for ${what.join(' + ')}`);
  if (r.channels.length) bits.push(`on ${r.channels.map(channelLabel).join(' + ')}`);
  if (r.period) bits.push(r.period.label ? `(${r.period.label}: ${r.period.start} to ${r.period.end})` : `(${r.period.start} to ${r.period.end})`);
  else if (defaulted) bits.push('(this month to yesterday, the default)');
  return bits.length ? `Reading this as: ${bits.join(' ')}.` : null;
}

// Which areas of the reading the person cannot open (the gate's own rules) → [{ area, label }]
export function blockedAreas(reading, user) {
  return (reading.areas || []).filter(a => AREAS[a] && !AREAS[a].ok(user)).map(a => ({ area: a, label: AREAS[a].label }));
}

export { normalize, SHORT_FORMS };
