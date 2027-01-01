// One shared product-matching step for NavAI (every tool uses the result; the model never decides which product a word means).
//
// Problem (26 Nov 2026): "Posture corrector inward this month" answered 66,074 / 60,734 / 0 / 33,181 on different runs, because the
// words match several sub-categories and the model picked a different set each time.
//
// Rules (all in code, so the same question gives the same product set every time):
//   * Words are matched, case-insensitively, against the product master: Sub_category (the product), Name and Product_Code (SKU).
//   * A SKU code (e.g. FR-OPC-L1) matches exactly that SKU, and says which product it belongs to.
//   * A sub-category name typed in full (e.g. "Orthotics Posture Corrector") is one clear match, even when a longer name contains it.
//   * Words that fit several products ("posture corrector" -> 3 sub-categories) are NOT guessed: all matches are returned with
//     their SKUs, and the answer must be a per-product breakdown plus the total, ending with one numbered "Which one did you mean?" question only when the matches are clearly different products (variants / combos of one product need no question).
//   * Nothing matches -> say so and offer the closest names; never answer 0 because a match failed.
// Pure functions (buildCatalog, matchProducts, describeMatch) are unit-tested with a fixture; loadCatalog reads the master from BigQuery.
import { getBQ, guardSql } from './bigquery.js';
import { normalizeText, isCodeToken } from './normalize.js';

const TTL_MS = 60 * 60 * 1000;
const MANY = 8; // more matching products than this: names only, filter by sub-category, top 10 + total
let cache = null; // { at, catalog }

const SQL = 'SELECT Product_Code, Name, Sub_category, Category_Name FROM `frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master` WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != \'\'';

export async function loadCatalog() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.catalog;
  guardSql(SQL);
  const [rows] = await getBQ().query({ query: SQL, maximumBytesBilled: String(1024 ** 3) });
  const catalog = buildCatalog(rows);
  cache = { at: Date.now(), catalog };
  return catalog;
}
export function resetCatalogCache() { cache = null; }
// Sub-category + category of every SKU-master product, if the catalog is loaded (never waits for BigQuery; lib/intent.js).
export const cachedCatalogProducts = () => (cache ? cache.catalog.products.map(p => ({ sub: p.sub, category: p.category })) : []);
// SKU code → SKU master name, from the hourly catalog cache if it is loaded (never waits for BigQuery). Used for colour words.
let namesMemo = { at: 0, map: null };
export function cachedSkuNames() {
  if (!cache) return null;
  if (namesMemo.at === cache.at) return namesMemo.map;
  const map = new Map();
  for (const v of cache.catalog.codes.values()) if (v.name) map.set(v.code, v.name);
  namesMemo = { at: cache.at, map };
  return map;
}

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────
// Words that describe the question, not the product. A product word is never in this list.
const STOP = new Set(('a an and any are as at be by can could did do does for from get give has have how i in is it its last list me my of on or our ' +
  'please show tell that the their them there these this those to us was we were what when which who why will with you your about across all also ' +
  'both dono donon sab sabhi saare sare teeno tino everything ' +
  'compare comparison data details detail latest current currently now new old per than then up down vs versus ' +
  'inward inwarded inwards grn grns received receive receipt receipts stock inventory doi days day week weeks month months year years quarter ytd mtd wtd ' +
  'today yesterday tomorrow previous prev next first second third top bottom best worst highest lowest most least many much total totals overall ' +
  'sale sales sold selling sell revenue revenues units unit qty quantity quantities orders order value amount number numbers count average avg daily ' +
  'return returns rto cancel cancelled cancellation margin profit loss cogs price mrp asp ads ad spend roas cac ' +
  'd2c amazon flipkart myntra blinkit zepto instamart shopify ebo offline retail b2b b2c channel channels platform platforms ' +
  'category categories sub subcategory product products item items sku skus name names code codes ' +
  'jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december ' +
  'q1 q2 q3 q4 fy rs inr lakh lakhs cr crore crores percent pct rate ratio share by between within during after before since until till into over under ' +
  'out of oos low critical excess dead slow moving status location warehouse vendor vendors supplier suppliers rejected rejection rejections ' +
  'wise level split breakup break variant variants size sizes facility facilities ' +
  // 20 Dec 2026 live: "Full D2C P&L" began "Full Finger With Touch Screen Finger Sport Gloves, 4 SKUs". Question-shape words never name a product
  // (only words that are not part of a real product name, because one stop word blocks the whole span).
  'full complete entire whole every each some only just still yet ever more less same other another pnl p l statement report reports summary overview ' +
  'trend trends change changes changed drop drops dropped fall fell rise rose increase decrease growth difference different reason reasons cause causes ' +
  'driver drivers explain where does did done being been had having plan planning target targets goal goals forecast estimate expected actual ' +
  'against among rank ranking ranked basis based bucket buckets band bands range ranges cm cm1 cm2 gm nr snd tat positive negative ' +
  // 20 Dec 2026 live: "Need arch support sleepers inventory"
  'need needs needed want wants wanted kindly pls plz please check available availability remaining position level levels ' +
  // 22 Dec 2026: "… full month projection" fuzzy-matched "Protector". Comparison / projection words never name a product.
  'projection projections projected project pace runrate run variance variances delta mom yoy wow qoq breakeven contribution ' +
  // 23 Dec 2026: cost words ("actual cost of slippers", "landed cost", "purchase price") never name a product
  'cost costs costing landed purchase purchasing buying exact real').split(/\s+/));

// Short names and common misspellings people type for product words (20 Dec 2026). Applied word by word, before matching.
const ALIASES = { sleeper: 'slipper', sliper: 'slipper', slipr: 'slipper', chappal: 'slipper', insol: 'insole', inosle: 'insole', insloe: 'insole', cusion: 'cushion', cushon: 'cushion', corector: 'corrector', posure: 'posture' };
const PHRASE_ALIASES = [[/\bpcp\b/gi, 'posture corrector pro']];

// Generic and metric words (15 Dec 2026 canary: "zero-attempt RTO" matched "Napa Zero Sneakers", "non-delivery report" matched
// "Spare Parts"). Unlike STOP they may sit inside a longer product name ("napa zero sneakers" still matches), but a span made
// only of these words, or of words under 4 letters, never matches a product on its own.
const GENERIC = new Set(('zero non one two three rate rates report reports reporting attempt attempted attempts reattempt reattempts return returned ' +
  'delivery deliveries delivered deliver undelivered non-delivery success successful successfully fail failed failure failures share shares ' +
  'month monthly weekly yearly till so far trend trends performance analysis summary breakdown percentage percent average median mean ' +
  'shipment shipments shipped ship courier couriers pickup picked transit dispatch dispatched ofd ndr fasr rasr rto zrto tat sla edd ' +
  'breach breaches time timely late early delay delayed pending stuck lost damaged reverse forward cod prepaid payment mode zone ' +
  'first last second repeat new customer customers acquisition retention exchange refund refunds cir net gross good bad high low ' +
  'net revenue spend cost costs price prices value left hand').split(/\s+/));
const isGeneric = w => GENERIC.has(w) || GENERIC.has(w + 's') || w.length < 4 || /^\d+$/.test(w);

// Questions about a shipment-level metric (Logistics page: FASR, RASR, Z-RTO, NDR, RTO %, delivery %, TAT, EDD / SLA breach,
// courier performance). That page cannot be filtered by product, so the connector does not run product matching for them at all
// (server.js productMatchBlock), and an earlier question's product is not carried over either.
const SHIPMENT_METRIC = /\b(?:fasr|rasr|z[\s-]?rto|zero[\s-]?attempt|ndrs?|non[\s-]?delivery|first[\s-]?attempt|attempt[\s-]?success|reattempts?|multi[\s-]?attempt|out[\s-]?for[\s-]?delivery|ofd|rto|delivery\s+(?:rate|%|percent(?:age)?|success|tat|time)|delivered\s*%|tat|turn[\s-]?around|edd|sla[\s-]?breach|in[\s-]?transit|pickup\s+(?:tat|time|delay)|courier(?:s|\s+performance)?|shipments?|awb)\b/i;
export const isShipmentMetricQuestion = text => SHIPMENT_METRIC.test(String(text || ''));

function singular(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}
// "Knee Cap" and "kneecap" are the same product word.
const squash = ws => ws.join('');
export const tokens = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(singular);

const cleanCode = x => String(x).toUpperCase().replace(/[^A-Z0-9-]/g, '');

// catalog = { products: [{ sub, category, skus:[{code,name}], toks:Set, key }], codes: Map(cleanCode -> {code, sub, category, name}), vocab: Set }
export function buildCatalog(rows) {
  const byName = new Map();
  const codes = new Map();
  for (const r of rows) {
    const sub = String(r.Sub_category || '').trim();
    const code = String(r.Product_Code || '').trim();
    if (!code) continue;
    const cat = String(r.Category_Name || '').trim();
    const nm = String(r.Name || '').trim();
    codes.set(cleanCode(code), { code, sub, category: cat, name: nm });
    if (!sub) continue;
    const k = sub.toLowerCase();
    let p = byName.get(k);
    if (!p) { p = { sub, category: cat, skus: [], names: new Set(), toks: new Set(tokens(sub)), key: tokens(sub).join(' '), squashed: squash(tokens(sub)) }; byName.set(k, p); }
    if (!p.skus.some(s => s.code === code)) p.skus.push({ code, name: nm });
    if (nm) for (const t of tokens(nm)) p.names.add(t);
  }
  const products = [...byName.values()].sort((a, b) => a.sub.localeCompare(b.sub));
  const vocab = new Set();
  const pairs = new Set(); // two words next to each other in a product name ("knee cap"): context for short-word typo fixes
  for (const p of products) { for (const t of p.toks) vocab.add(t); const k = p.key.split(' '); for (let i = 1; i < k.length; i++) pairs.add(`${k[i - 1]} ${k[i]}`); }
  return { products, codes, vocab, pairs };
}

export function shortFix(catalog, w, prev, next) {
  if (!catalog.pairs || w.length < 3 || w.length > 4 || isStop(w) || catalog.vocab.has(w) || !/^[a-z]+$/.test(w)) return w;
  const hits = new Set();
  for (let i = 0; i + 1 < w.length; i++) {
    if (w[i] === w[i + 1]) continue;
    const v = w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
    if (catalog.vocab.has(v) && ((prev && catalog.pairs.has(`${prev} ${v}`)) || (next && catalog.pairs.has(`${v} ${next}`)))) hits.add(v);
  }
  return hits.size === 1 ? [...hits][0] : w;
}

// All n-grams (longest first) of the question's words.
function spans(toks) {
  const out = [];
  for (let n = Math.min(6, toks.length); n >= 1; n--) for (let i = 0; i + n <= toks.length; i++) out.push({ i, n, words: toks.slice(i, i + n) });
  return out;
}
const isStop = w => STOP.has(w) || STOP.has(w + 's');

// Products whose sub-category name contains every word of the span; exact = the span IS the whole name.
// Only when no sub-category fits, the product Names (SKU level) are tried, so a stray word in a SKU name never widens a clear match.
function productsFor(catalog, words) {
  const key = words.join(' '), sq = squash(words);
  const tryWith = useNames => {
    const hits = [];
    for (const p of catalog.products) {
      const have = useNames ? new Set([...p.toks, ...p.names]) : p.toks;
      const all = words.every(w => have.has(w));
      const joined = !all && (words.length > 1 || sq.length >= 6) && p.squashed.includes(sq); // "knee cap" vs "kneecap"
      if (!(all || joined)) continue;
      const exact = !useNames && (p.key === key || p.squashed === sq);
      hits.push({ sub: p.sub, category: p.category, skus: p.skus.map(s => s.code), score: exact ? 1 : Math.round((words.length / p.toks.size) * 100) / 100, exact, via: useNames ? 'name' : 'sub-category' });
    }
    return hits;
  };
  const bySub = tryWith(false);
  // SKU-name words are looser than product names: only a span with a real word of 5+ letters may match on them
  return bySub.length || !words.some(w => !isGeneric(w) && w.length >= 5) ? bySub : tryWith(true);
}

// Closest product names for a word that matched nothing (small typos: "posture correctr", "sandle").
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length);
const CODE_WORD = /(?<![A-Za-z0-9-])[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)+(?![A-Za-z0-9-])/g;
// The SKU codes nearest to a code that is not in the master, as "CODE (product)" (27 Dec 2026: "FR-PCP-M1" offered Cuddle Sleep Pillow codes).
// Product family first: a code segment that names a product, by the short-name aliases ("PCP" = posture corrector pro), as a product word
// ("INSOLE"), or as letters in a row of a product name's initials ("PCP" in O-P-C-P = Orthotics Posture Corrector Pro; "P-C-N-R-P" does not
// count), puts that product's codes first, one code per product (the one spelled most like the asked code, so the size carries over).
// A segment that is a real code family ("FR-OPPC-XXL1": OPPC exists, the size does not) lists that family's other sizes first.
// Then the other codes of the matched products, then spelling-only matches, which must also be spelled like the middle segment (a shared
// "FR-" and "-M1" alone made "FR-ZZZQ-M1" offer Active Socks).
const SIZE_SEG = /^(?:\d*(?:xs|s|m|l|xl|xxl)?\d*|[a-z]\d+)$/i;
const initialsOf = p => (p.key || '').split(' ').filter(Boolean).map(w => w[0]).join('');
export function codeFamilyScore(p, segs) {
  let best = 0;
  for (const seg of segs) {
    let sc = 0;
    const alias = PHRASE_ALIASES.find(([re]) => new RegExp(re.source, 'i').test(seg));
    if (alias) {
      const words = tokens(alias[1]);
      const share = words.filter(w => p.toks.has(w)).length / words.length;
      if (share >= 2 / 3) sc += 2 * share; // a known short name outranks initials that only happen to match ("PCP" vs Premium Cervical Pillow)
    }
    const w = singular(ALIASES[seg] || seg);
    if (seg.length >= 4 && p.toks.has(w)) sc = Math.max(sc, 1);
    const ini = initialsOf(p);
    if (seg.length >= 3 && /^[a-z]+$/.test(seg) && ini.includes(seg)) sc += 0.5 + 0.5 * seg.length / ini.length;
    best = Math.max(best, sc);
  }
  return best;
}
export function closestCodes(catalog, code, limit = 3) {
  const c = cleanCode(code.replace(/_/g, '-')), head = c.split('-')[0];
  const spell = x => sim(c, cleanCode(x.code)) + (cleanCode(x.code).split('-')[0] === head ? 0.05 : 0);
  const fmt = x => `${x.code} (${x.sub || x.name || 'no product'})`;
  const segs = c.toLowerCase().split('-').slice(1).filter(g => g && !SIZE_SEG.test(g));
  const fam = segs.length ? (catalog.products || []).map(p => ({ p, f: codeFamilyScore(p, segs) })).filter(r => r.f > 0)
    .sort((a, b) => b.f - a.f || a.p.toks.size - b.p.toks.size || a.p.sub.localeCompare(b.p.sub)) : [];
  const codesOf = p => p.skus.map(k => catalog.codes.get(cleanCode(k.code))).filter(Boolean).sort((a, b) => spell(b) - spell(a) || a.code.localeCompare(b.code));
  const familySeg = x => cleanCode(x.code).split('-').slice(1, -1).join('-').toLowerCase();
  const out = [];
  const add = x => { if (x && out.length < limit && !out.includes(x)) out.push(x); };
  const sameFamily = segs.length ? [...catalog.codes.values()].filter(x => segs.includes(familySeg(x))).sort((a, b) => spell(b) - spell(a) || a.code.localeCompare(b.code)) : [];
  for (const x of sameFamily) add(x);
  for (const { p } of fam) add(codesOf(p)[0]);
  for (const { p } of fam) for (const x of codesOf(p)) add(x);
  const rest = [...catalog.codes.values()].filter(x => !out.includes(x)).map(x => ({ x, s: spell(x) }))
    .filter(r => r.s >= 0.6 && (!segs.length || segs.some(g => sim(g, familySeg(r.x)) >= 0.5))).sort((a, b) => b.s - a.s || a.x.code.localeCompare(b.x.code));
  for (const r of rest) add(r.x);
  return out.map(fmt);
}
// everyday words that are never a product name, however close they are spelt to one (QA fix F1)
export const COMMON_WORDS = new Set(('came come comes coming went go goes going track tracking tracked trace status phone mobile number numbers customer customers ' +
  'order orders awb awbs shipment kahan kaha kidhar kaise kaisa kaisi kaun kya kyu kyun kab nikalte nikalo nikal nikala hota hoti hote hain hai tha thi ' +
  'batao bata btao dikhao dikha bhejo bhej inward inwards grn received receive require required requirement need needed want wanted detail details ' +
  'complete actual actually exactly tell show send please pls much many what when where which who why update latest current previous trend issue ' +
  'issues problem problems complaint complaints reason reasons happen happened doing done make made take taken calculate calculated calculation ' +
  'formula mean means meaning define definition explain work works working check checked report reports data info information summary today ' +
  'yesterday week weeks month months year years daily weekly monthly number value values amount count total overall breakdown split compare ' +
  'comparison versus against since till until upto between during average avg growth change changes increase decrease drop dropped fell rise ' +
  'rose higher lower highest lowest best worst good bad more less full list lists table excel download file sheet').split(' '));
// a leftover word is a possible typo of a product word: not an everyday word, ≥ 3 letters, and spelt within 1 in 4 letters of a
// product-name word, whole or as its start ("cozi" → cozy, "pilo" → pillow; "track" ≠ travel, "came" is everyday)
export function typoOfProductWord(catalog, w) {
  if (!w || w.length < 3 || COMMON_WORDS.has(w) || /^\d+$/.test(w)) return false;
  const th = w.length >= 7 ? 0.7 : 0.75;   // as the matcher's own typo step (long words may be two letters off)
  for (const v of catalog.vocab) {
    if (sim(w, v) >= th) return true;
    if (v.length > w.length && v.startsWith(w.slice(0, 3)) && sim(w, v.slice(0, w.length)) >= th) return true;
  }
  return false;
}
function closest(catalog, words, limit = 4) {
  const scored = [];
  for (const p of catalog.products) {
    let best = 0;
    for (const w of words) for (const t of p.toks) best = Math.max(best, sim(w, t));
    scored.push({ sub: p.sub, score: best });
  }
  return scored.filter(s => s.score >= 0.6).sort((a, b) => b.score - a.score || a.sub.localeCompare(b.sub)).slice(0, limit).map(s => s.sub);
}

// Variants of one product (Pro / Plus / Combo / Pack / size / colour ...) are one "family"; "Posture Corrector" and "Posture Corrector Seat" are not.
// The numbered "Which one did you mean?" question is only asked when the matches span more than one family.
const VARIANT_WORDS = new Set(['pro', 'plus', 'max', 'lite', 'mini', 'combo', 'pack', 'set', 'kit', 'pair', 'with', 'without', 'case', 'cover', 'small', 'medium', 'large', 'xl', 'black', 'blue', 'grey', 'gray', 'white', 'red', 'green', 'pink', 'beige', 'brown', 'kids', 'kid', 'men', 'mens', 'women', 'womens', 'unisex', 'of', 'and']);
export function familiesOf(matches) {
  const keys = new Set();
  for (const m of matches || []) {
    const k = tokens(m.sub || '').filter(w => !VARIANT_WORDS.has(w) && !/^\d+$/.test(w)).join(' ');
    keys.add(k || String(m.sub || '').toLowerCase());
  }
  return keys.size;
}

// The product TYPE is the last word of the name that is not a variant word: "Ultimate Cozy Pillow" and "Ultimate Cozy Classic
// Pillow" are both pillows; "Posture Corrector" and "Posture Corrector Seat" are a corrector and a seat (31 Dec 2026).
export function typesOf(matches) {
  const keys = new Set();
  for (const m of matches || []) { const w = tokens(m.sub || '').filter(x => !VARIANT_WORDS.has(x) && !/^\d+$/.test(x)); keys.add(w.at(-1) || String(m.sub || '').toLowerCase()); }
  return keys.size;
}
// Sales / units / DRR / stock / returns and P&L (CM1 / CM2 / S&D / COGS / ASP / GM %) questions about 2–4 products of one type are answered for each product + combined with
// one "Covers: A, B" line; no "which one?" question (31 Dec 2026 live miss: "current drr of cozy pillow in d2c" asked, then looped).
// A match across clearly different product types, or more than 4 products, still asks.
export const SIMPLE_METRIC_Q = /\b(?:sales?|sold|sell(?:ing)?|units?|drr|run ?rate|daily run|revenue|gmv|orders?|stock|inventory|doi|returns?|rto|bikri|bika|bike|becha|maal|cm ?[12]|contribution margin|s ?& ?d|snd|s and d|selling (?:and|&) distribution|cogs|asp|gm|gross margin|margins?|p ?& ?l|pnl|profit(?:ability)?|loss)\b/i;
// NAVAI_AGENT_FIXES (1 Jan 2027): a STOCK question whose typed words are in every matched name ("posture corrector" →
// Posture Corrector, … Pro, … Seat) is one family too — stock adds up, so each product + the total is shown, no "which one?".
export const STOCK_Q = /\b(?:stock|inventory|doi|days of inventory|oos|out of stock|maal|kitna (?:stock|maal)|warehouse)\b/i;
const typedInAll = (matches, words) => words?.length > 0 && matches.every(m => { const t = new Set(tokens(m.sub || '')); return words.every(w => t.has(w)); });
export function isSmallFamily(matches, text, words = null) {
  const n = (matches || []).length;
  if (!(n >= 2 && n <= 4 && SIMPLE_METRIC_Q.test(String(text || '')))) return false;
  if (typesOf(matches) === 1) return true;
  return process.env.NAVAI_AGENT_FIXES === '1' && STOCK_Q.test(String(text || '')) && typedInAll(matches, words);
}
export const coversLine = subs => `Covers: ${subs.join(', ')}`;

// A clarify reply pins the product set of ONE mention (lib/conversation.js resolveClarifyReply): the original question is re-run
// and that mention matches exactly the picked products — the option text is never added to the question. catalog.pin =
// { options: [every option offered], subs: [the picked ones], text? }.
export const withPin = (catalog, pin) => (catalog && pin?.subs?.length ? { ...catalog, pin } : catalog);
function applyPin(catalog, result) {
  const pin = catalog?.pin;
  const real = new Set((catalog?.products || []).map(p => p.sub));
  const subs = (pin?.subs || []).filter(x => real.has(x));   // an option that is not a product name (agent-written) pins nothing
  if (!subs.length) return result;
  const opts = new Set([...(pin.options || []), ...subs]);
  const objOf = sub => { const p = (catalog.products || []).find(x => x.sub === sub); return { sub, category: p?.category || null, skus: (p?.skus || []).map(x => x.code || x), score: 1, exact: true }; };
  const pinned = m => { const matches = subs.map(sub => m?.matches?.find(x => x.sub === sub) || objOf(sub)); return { text: m?.text || pin.text || subs.join(' / '), kind: subs.length === 1 ? 'one' : 'several', distinct: false, small: subs.length > 1, pinned: true, matches, also: [] }; };
  let hit = false;
  const mentions = result.mentions.map(m => { if (hit || m.kind === 'sku' || !m.matches.some(x => opts.has(x.sub))) return m; hit = true; return pinned(m); });
  if (!hit) mentions.push(pinned(null));
  return { ...result, mentions, none: hit ? result.none : [] };
}

// ── facility names ───────────────────────────────────────────────────────────────────────────────────────────
// A facility / warehouse name is never a product (10 Dec 2026: "stock in Vadgaon Mobility" matched "Cruise Mobility Scooter" and
// "Mobility Transfer Lift" and answered 328 units for 2 products instead of the whole facility). These phrases are blanked before
// product matching; a product named next to them still matches ("mobility scooter stock at Vadgaon Mobility").
const FACILITY_PATTERNS = [
  /\bvadgaon(?:[\s_-]*(?:mobility|ops|fc|store|ebo|ebu|heavy|surface|warehouse|facility))*\b/gi,
  /\bmyfrido[\s_-]*vadgaon\b/gi,
  /\bmobility[\s_-]*(?:facility|facilities|warehouse|warehouses|fc|plant|unit|workshop)\b/gi,
  /\barcatron[\s_-]*mobility(?:[\s_.-]*(?:pvt|ltd|plant|workshop))*\b/gi,
  /\b(?:frido[\s_-]*)?sudhawadi\b/gi, /\btalawade\b/gi, /\bchakan\b/gi,
  /\b(?:gurgaon[\s_-]*|myfrido[\s_-]*blr[\s_-]*)?hexalog(?:[\s_-]*(?:ggn2?|gurgaon|blr|bangalore))?\b/gi,
  /\bbeyond[\s_-]*(?:mum|mumbai)\b/gi, /\baaj[\s_-]*(?:kol(?:kata)?(?:[\s_-]*item)?)\b/gi, /\blosung(?:[\s_-]*(?:hyderabad|chennai))?\b/gi,
];
export function stripFacilities(text) {
  let out = String(text || ''), found = false;
  for (const re of FACILITY_PATTERNS) out = out.replace(re, () => { found = true; return ' '; });
  return { text: out, found };
}
export const namesFacility = text => stripFacilities(text).found;

// "Product" means the sub-category (one row per product); SKU rows only when the question asks for SKUs (user rule, 11 Dec 2026).
export const wantsSkuDetail = text => /\bskus?\b|\bsku[\s_-]*(?:wise|level|detail|details|breakup|break[\s-]?up|split)\b|\b(?:variant|size|colou?r)[\s_-]*wise\b|\bby\s+(?:variant|size|colou?r)s?\b/i.test(String(text || ''));

// A bare acknowledgement ("ok", "thanks", "got it") is not a question: it must never re-run the product of an earlier question.
export const isAcknowledgement = text => /^\s*(ok(ay)?|k|kk|okk+|thanks?|thank\s*you|thx|ty|got\s*it|cool|great|fine|noted|alright|all\s*right|nice|perfect|👍|🙏|✅)(\s+(ok(ay)?|thanks?|thank\s*you|got\s*it|noted|cool|great))*[\s.!👍🙏]*$/iu.test(String(text || ''));

// text -> { mentions: [{ text, kind: 'sku'|'one'|'several', matches: [{sub, category, skus, score, exact, sku?}] }], none: [{ text, closest: [] }] }
export function matchProducts(catalog, text0) {
  // short forms / Hinglish / typos (lib/normalize.js): "PCP ka stock" = "posture corrector pro stock"
  const text = normalizeText(text0);
  // "right now" / "right away" are time words, not the product word "right" (Right wrist brace)
  // a code token (FR-PCP-M, FR-OPC-M1) is never rewritten by the aliases ("pcp" inside it is not the product word; 27 Dec 2026)
  const held = [];
  const masked = String(text || '').replace(CODE_WORD, c => (isCodeToken(c) ? `\u0000${held.push(c) - 1}\u0000` : c));
  const raw = PHRASE_ALIASES.reduce((t, [re, to]) => t.replace(re, to), stripFacilities(masked.replace(/\b(right|just)\s+(now|away)\b/gi, ' $2 ')).text)
    .replace(/\u0000(\d+)\u0000/g, (_, i) => held[Number(i)]);
  const mentions = [];
  const taken = new Set(); // indexes of question words already explained by a SKU code or a product span

  // 1. SKU codes: FR-OPC-L1, fr-opc-l1, FR_OPC_L1 (tried as written and with "_" read as "-")
  const wordsRaw = raw.split(/[\s,;:()?!"']+/).filter(Boolean);
  const seen = new Set();
  for (const w of wordsRaw) {
    const c = cleanCode(w.replace(/_/g, '-').replace(/\.$/, ''));
    if (c.length < 4 || seen.has(c)) continue;
    const hit = catalog.codes.get(c);
    if (hit) { seen.add(c); mentions.push({ text: hit.code, kind: 'sku', matches: [{ sub: hit.sub, category: hit.category, skus: [hit.code], score: 1, exact: true, sku: hit.code, name: hit.name }] }); }
  }
  const codeWords = new Set(mentions.map(m => m.text.toLowerCase()));
  // a code that is not in the SKU master is "no such SKU" (with the closest codes), never split into product words:
  // "FR-PCP-M1 stock" used to answer Orthotics Posture Corrector Pro stock
  const unknownCodes = [...new Set((raw.match(CODE_WORD) || []).filter(c => isCodeToken(c) && /[a-z]/i.test(c) && !catalog.codes.has(cleanCode(c.replace(/_/g, '-').replace(/\.$/, '')))).map(c => c.toUpperCase().replace(/_/g, '-')))];

  // 2. product words: longest span first, never overlapping, never made only of question words
  // a word that is not a known word but is one letter or so away from one ("correctr", "sandle") is read as that word
  // (an alias first: "sleepers" → slipper; long words may be two letters off: 0.7 from 7 letters, else 0.8)
  const fix = w0 => {
    const w = ALIASES[w0] && catalog.vocab.has(ALIASES[w0]) ? ALIASES[w0] : w0;
    if (isStop(w) || catalog.vocab.has(w) || w.length < 5) return w;
    let best = null, bs = 0;
    for (const v of catalog.vocab) { if (v[0] !== w[0] || Math.abs(v.length - w.length) > 2) continue; const x = sim(w, v); if (x > bs) { bs = x; best = v; } }
    return bs >= (w.length >= 7 ? 0.7 : 0.8) ? best : w;
  };
  const toks0 = tokens(raw.replace(/[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)+/g, m => (catalog.codes.has(cleanCode(m.replace(/_/g, '-'))) || isCodeToken(m) ? ' ' : m)));
  // a short word (3-4 letters, e.g. "cpa") is read as a product word only by swapping two letters next to each other, and only
  // when the result sits next to its neighbour in a product name ("knee cpa" → "knee cap"; 26 Dec 2026 paraphrase test: the
  // typo fell back to "knee" and pulled in Knee Pillow and the knee wrap)
  const toks = toks0.map(fix).map((w, i, a) => shortFix(catalog, w, a[i - 1], a[i + 1]));
  for (const s of spans(toks)) {
    if (s.words.some(w => isStop(w)) || s.words.every(w => isGeneric(w))) continue;
    if ([...Array(s.n).keys()].some(k => taken.has(s.i + k))) continue;
    const hits = productsFor(catalog, s.words);
    if (!hits.length) continue;
    for (let k = 0; k < s.n; k++) taken.add(s.i + k);
    const exact = hits.filter(h => h.exact);
    const matches = (exact.length ? exact : hits).sort((a, b) => b.score - a.score || a.sub.localeCompare(b.sub));
    const sameSet = mentions.find(m => m.kind !== 'sku' && m.matches.map(x => x.sub).join('|') === matches.map(x => x.sub).join('|'));
    if (sameSet) continue;
    const small = isSmallFamily(matches, raw, s.words);
    mentions.push({ text: s.words.join(' '), kind: matches.length === 1 ? 'one' : 'several', distinct: familiesOf(matches) > 1 && !small, small, matches, also: exact.length && hits.length > exact.length ? hits.filter(h => !h.exact).map(h => h.sub) : [] });
  }

  // 3. leftover product-looking words that resemble a product name: a typo -> "no match", with the closest names
  const none = [];
  let left = toks.filter((w, i) => !taken.has(i) && !isStop(w) && !isGeneric(w) && !catalog.vocab.has(w));
  // QA fix F1 (31 Dec 2026, NAVAI_QA_FIXES=1): only a word that looks like a misspelt product word asks "did you mean" — not
  // an everyday English / Hinglish word ("kaise nikalte", "inward came", "track awb", "customer phone" asked about products)
  if (process.env.NAVAI_QA_FIXES === '1') left = left.filter(w => typoOfProductWord(catalog, w));
  if (!mentions.length && left.length) {
    const c = closest(catalog, left);
    if (c.length) none.push({ text: left.join(' '), closest: c });
  }
  for (const c of unknownCodes) none.push({ text: c, code: true, closest: closestCodes(catalog, c) });
  return applyPin(catalog, { mentions, none, codeWords: [...codeWords], unknownCodes });
}

// The block that goes in front of the model's question. Empty string = no product in the question.
export function describeMatch(result, { skuDetail = false } = {}) {
  const { mentions, none } = result;
  if (!mentions.length && !none.length) return '';
  const lines = ['[Product match, decided by the connector from product words the person typed. It is authoritative: do not re-match product words yourself and do not pick a subset. Never mention a product match when the person did not name a product.]'];
  for (const m of mentions) {
    if (m.kind === 'sku') {
      const x = m.matches[0];
      lines.push(`- "${m.text}" is the SKU ${x.sku} (${x.name || 'no name'}), product "${x.sub || 'not in SKU master'}", category ${x.category || '-'}. Use exactly this SKU (masterskucode = '${x.sku}'); say which product it belongs to.`);
    } else if (m.kind === 'one') {
      const x = m.matches[0];
      lines.push(`- "${m.text}" matches ONE product: "${x.sub}" (${x.category || '-'}), ${x.skus.length} SKU${x.skus.length === 1 ? '' : 's'}: ${x.skus.join(', ')}. Use exactly these SKUs (or Sub_category = '${x.sub.replace(/'/g, "''")}') in every query, and, because the person named this product, say in the first line which product you used, e.g. "${x.sub}, ${x.skus.length} SKU${x.skus.length === 1 ? '' : 's'}".${m.also?.length ? ` (Longer names that also contain these words are NOT included: ${m.also.join('; ')}.)` : ''}`);
    } else {
      lines.push(`- "${m.text}" matches ${m.matches.length} products. Do NOT guess one. Use ALL of them, in this order:`);
      if (m.matches.length <= MANY) {
        for (const x of m.matches) lines.push(`    * "${x.sub}" (${x.category || '-'}), ${x.skus.length} SKU${x.skus.length === 1 ? '' : 's'}: ${x.skus.join(', ')}`);
        lines.push(`  Answer with the TOTAL across all of them first, then a short table with one row per product above (same order, same columns, a Total row)${m.distinct ? ', and end with ONE question: the line "Which one did you mean? Reply with a number or a name:" then up to 3 of these products numbered 1. 2. 3. (full names) and a last numbered line "Both" (2 products) or "All of them"' : (m.pinned ? `. The person already picked exactly these products in reply to a "which one" question: do NOT ask again; add one line "${coversLine(m.matches.map(x => x.sub))}"` : m.small ? `. These are products of one type: do NOT ask which one they meant; add one line "${coversLine(m.matches.map(x => x.sub))}"` : '. These are variants / combos of the same product, so do NOT ask which one they meant')}. Never drop a product and never add one.`);
      } else {
        for (const x of m.matches) lines.push(`    * "${x.sub}" (${x.category || '-'}), ${x.skus.length} SKUs`);
        lines.push(`  That is a long list, so filter by the master Sub_category (join the SKU master) with exactly these ${m.matches.length} names, never by a SKU list you write yourself. Answer with the TOTAL across all of them first, then a table of the TOP 10 products by the metric asked (ties: name A to Z) plus an "Other ${m.matches.length - 10} products" row and a Total row${m.distinct ? ', and end with ONE question: the line "Which one did you mean? Reply with a number or a name:" then the 3 biggest of these products numbered 1. 2. 3. (full names) and a last numbered line "All of them"' : (m.pinned ? `. The person already picked exactly these products in reply to a "which one" question: do NOT ask again; add one line "${coversLine(m.matches.map(x => x.sub))}"` : m.small ? `. These are products of one type: do NOT ask which one they meant; add one line "${coversLine(m.matches.map(x => x.sub))}"` : '. These are variants / combos of the same product, so do NOT ask which one they meant')}. Never drop a product and never add one.`);
      }
    }
  }
  for (const n of none) {
    lines.push(n.code
      ? `- "${n.text}" is not a SKU code in the SKU master. Say so plainly, do not run data queries for it, never answer 0 and never answer for a product instead.${n.closest.length ? ` Closest SKU codes: ${n.closest.join('; ')}. Ask which one they meant.` : ''}`
      : `- "${n.text}" matches no product. Say so plainly, do not run data queries for it, never answer 0. Closest names: ${n.closest.join('; ')}. Ask which one they meant.`);
  }
  if (skuDetail !== null && mentions.some(m => m.kind !== 'sku')) {
    lines.push(skuDetail
      ? 'Level: the question asks for SKU detail, so give one row per SKU (SKU code + SKU name, under its product), a subtotal per product when there is more than one product, and a Total row.'
      : 'Level: answer at PRODUCT level (product = Sub_category): one row per product above, NEVER one row per SKU, even for a single product (then just the product total). The SKU codes are only for the WHERE filter. End with: "Ask \'SKU wise\' for the SKU split."');
  }
  lines.push('Same question, same answer: use these exact product sets, the page figures, and the same column order every time.');
  return lines.join('\n');
}

// What the model's `find_product` tool returns (same logic, as text).
export async function findProductText(query) {
  const catalog = await loadCatalog();
  const r = matchProducts(catalog, query);
  const d = describeMatch(r, { skuDetail: null }); // the tool sees product words only: the level comes from the question (knowledge rule)
  if (d) return d;
  const c = closest(catalog, tokens(query).filter(w => !isStop(w)));
  return `No product matches "${query}".${c.length ? ` Closest names: ${c.join('; ')}.` : ''} Say so; never answer 0 because of a failed match.`;
}
