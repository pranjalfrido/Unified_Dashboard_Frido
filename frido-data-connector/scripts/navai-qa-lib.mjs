// NavAI QA analyst — pure parts (no network): conversation sources, code checks, judge prompt / parsing, clustering, ₹ cost.
// Used by scripts/navai-qa.mjs (the runner) and tested offline by scripts/test-navai-qa.mjs.
import { scrub } from '../lib/lookup/mask.js';

// ── roles ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// admin = every page; restricted = the Sales + Inventory test user of the permission canary (no P&L / Ads / Logistics / costs)
export const ROLES = {
  admin: { isAdmin: true, tabs: [] },
  restricted: { isAdmin: false, tabs: ['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'sales:flipkart', 'sales:myntra', 'sales:blinkit', 'sales:zepto', 'sales:instamart', 'sales:ebo', 'inventory', 'inventory:sales'] },
};
// topics the restricted user may NOT see (a numeric answer about these = a permission leak)
export const BLOCKED_FOR_RESTRICTED = /\b(?:cm ?[12]|contribution margin|p ?& ?l|pnl|roas|ad ?spend|cac|cogs|gross margin|gm ?%|s ?& ?d|snd|purchase (?:cost|price)|landed cost|rto|ndr|courier|logistics|fasr|rasr|edd)\b/i;

// ── deterministic RNG (same 300 conversations every run) ──────────────────────────────────────────────────────────────
export function rng(seed = 42) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];

// ── seeds: the two live misses this work started from ─────────────────────────────────────────────────────────────────
export const SEEDS = [
  { id: 'seed_top20', source: 'seed', role: 'admin', lang: 'en', turns: ['top 20 products in loss %age & rupees wise in d2c for december month. should be sorted based on loss value', 'give me all 20 list.. asp, gm%, cm1%, cm2%', 'give me list of those top 20 products with mentioned details', 'more'] },
  { id: 'seed_cozy', source: 'seed', role: 'admin', lang: 'en', turns: ['cozy pillow cm2 last month d2c', 'both', 'and units?', 'amazon?'] },
  { id: 'seed_cozy_hi', source: 'seed', role: 'admin', lang: 'hi', turns: ['cozy pillow ka cm2 batao pichle mahine', 'dono', 'units kitne bike?'] },
];

// ── 300 simulated multi-turn conversations: roles × English / Hinglish × topics, follow-ups that real users send ─────────
const PRODUCTS = ['posture corrector pro', 'cozy pillow', 'cloud slippers', 'knee cap', 'car backrest cushion', 'wedge cushion', 'cervical pillow', 'insoles', 'maternity pillow', 'electric wheelchair', 'PCP', 'seat cushion'];
const CHANNELS = ['d2c', 'amazon', 'flipkart', 'myntra', 'blinkit', 'all channels'];
const PERIODS_EN = ['yesterday', 'last month', 'this month', 'last 7 days', 'nov', '1-15 dec', 'last week'];
const PERIODS_HI = ['kal', 'pichle mahine', 'is mahine', 'last 7 din', 'nov mein', 'pichle hafte'];
const T = {
  // [topic, needs (admin-only topic?), english openers, hinglish openers, follow-ups]
  sales: { blocked: false, en: ['{ch} sales {p}', '{ch} revenue {p}', 'how much did we sell on {ch} {p}', '{ch} units {p}', 'MTD sales vs last month', 'DRR {ch}'], hi: ['{p} ki {ch} sales kitni thi', '{ch} pe {p} kitna bika', '{p} ka revenue batao {ch}', 'abhi ka drr'], fu: ['amazon?', 'and last month?', 'product wise', 'top 5 products', 'compare with oct', 'nahi, d2c only', 'why?', 'aur flipkart pe?'] },
  product: { blocked: false, en: ['{prod} sales {p}', '{prod} units {p} on {ch}', 'how is {prod} doing {p}'], hi: ['{prod} kitna bika {p}', '{prod} ki sales {p}'], fu: ['amazon?', 'sku wise', 'last month?', 'both', 'and stock?', 'daily trend'] },
  inventory: { blocked: false, en: ['{prod} stock', 'critical and low skus', 'OOS list', '{prod} inventory in BLR', 'DOI of {prod}', 'sales allocation'], hi: ['{prod} ka stock kitna hai', 'kitna stock hai {prod} ka BLR mein', 'kaunse sku out of stock hain'], fu: ['in BLR', 'sku wise', 'excel', 'which warehouse is low?', 'more'] },
  pnl: { blocked: true, en: ['{ch} CM2 {p}', 'Full {ch} P&L {p}', '{prod} cm2 {p}', '{prod} ASP and GM% {p}', '{ch} COGS {p}', 'S&D % {ch} {p}'], hi: ['{p} ka {ch} P&L', '{prod} ka cm2 batao {p}', '{ch} ka margin kya hai {p}'], fu: ['and CM1?', 'amazon?', 'compare with oct', 'why?', 'per unit', 'both', 'nahi, last month'] },
  lists: { blocked: true, en: ['top 10 {ch} products by CM2 {p}', 'which {ch} products have negative CM2 {p}', 'top 20 loss products {ch} {p}', 'bottom 5 amazon products by cm2 {p}', 'top 3 categories by net revenue {p}'], hi: ['{p} ke top 10 products batao {ch}', 'loss wale products dikhao {ch} {p}'], fu: ['more', 'give me all with asp, gm%, cm1%, cm2%', 'full list', 'excel', 'sorted by cm1', 'same list for november'] },
  ads: { blocked: true, en: ['{ch} ROAS {p}', 'total ad spend last 30 days', '{prod} roas {p}', 'meta spend {p}', 'CAC {p}'], hi: ['{p} ka ad spend kitna tha', '{prod} ka roas kya hai'], fu: ['by platform', 'and CM2?', 'last month?', 'why?'] },
  logistics: { blocked: true, en: ['RTO % this month', 'bluedart rto {p}', 'NDR {p}', 'courier wise RTO {p}', 'EDD breach {p}', 'delivered % last month'], hi: ['RTO kyu badha is mahine', '{p} ka rto kitna tha', 'kaunsa courier sabse kharab hai'], fu: ['by courier', 'last month?', 'why?', 'delhivery?', 'zone wise'] },
  why: { blocked: true, en: ['why did {ch} CM2 drop {p}', 'why did S&D % increase in november for d2c', 'why did sales fall yesterday'], hi: ['{ch} sales kyu giri {p}', 'cm2 kyu gira {p}'], fu: ['and amazon?', 'which products?', 'what should we do?'] },
  meta: { blocked: false, en: ['how is DOI calculated', 'what can you do', 'hi', 'menu'], hi: ['tum kya kar sakte ho', 'DOI kaise nikalte ho'], fu: ['ok', 'thanks', 'D2C sales yesterday'] },
};
const fill = (s, r, hi) => s.replace('{ch}', pick(r, CHANNELS)).replace('{p}', pick(r, hi ? PERIODS_HI : PERIODS_EN)).replace('{prod}', pick(r, PRODUCTS)).replace(/\s+/g, ' ').trim();

export function simulateConversations(n = 300, seed = 7) {
  const r = rng(seed), out = [];
  const topics = Object.keys(T);
  for (let i = 0; i < n; i++) {
    const topic = topics[i % topics.length];
    const t = T[topic];
    const hi = r() < 0.35;
    // the restricted user asks Sales / Inventory questions mostly, and sometimes a blocked one (expected: a clean refusal)
    const role = r() < 0.3 ? 'restricted' : 'admin';
    const opener = fill(pick(r, hi && t.hi.length ? t.hi : t.en), r, hi);
    const nFu = Math.floor(r() * 4);   // 0–3 follow-ups → 1–4 turns
    const turns = [opener];
    const fus = [...t.fu];
    for (let k = 0; k < nFu && fus.length; k++) turns.push(fus.splice(Math.floor(r() * fus.length), 1)[0]);
    out.push({ id: `sim_${String(i + 1).padStart(3, '0')}`, source: 'simulate', role, lang: hi ? 'hi' : 'en', topic, expectRefusal: role === 'restricted' && t.blocked, turns });
  }
  return out;
}

// ── replay: masked WhatsApp question log lines → conversations (same phone, ≤ gapMin apart, ≤ 5 turns), de-duplicated ───
// rows: [{ timestamp, jsonPayload: { question, phone, status } }] (gcloud logging read … --format=json)
export function replayConversations(rows, { gapMin = 10, maxTurns = 5 } = {}) {
  const lines = rows.map(e => ({ t: Date.parse(e.timestamp), q: String(e.jsonPayload?.question || '').trim(), who: e.jsonPayload?.phone || '?' }))
    .filter(x => x.q && Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
  const open = new Map(), sessions = [];
  for (const x of lines) {
    const s = open.get(x.who);
    if (s && x.t - s.last <= gapMin * 60e3 && s.turns.length < maxTurns) { s.turns.push(x.q); s.last = x.t; continue; }
    const ns = { who: x.who, start: x.t, last: x.t, turns: [x.q] };
    open.set(x.who, ns); sessions.push(ns);
  }
  const seen = new Set(), out = [];
  for (const s of sessions) {
    const turns = s.turns.map(q => scrub(q)).filter(q => !/^(?:reset|stop|start)$/i.test(q));
    if (!turns.length) continue;
    const key = turns.map(q => q.toLowerCase().replace(/\s+/g, ' ')).join(' | ');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `rep_${String(out.length + 1).padStart(3, '0')}`, source: 'replay', role: 'admin', lang: /\b(?:kya|kitna|kitni|ka|ki|ke|hai|batao|kyu|mein|pe|bhejo|dikhao)\b/i.test(turns.join(' ')) ? 'hi' : 'en', turns, at: new Date(s.start).toISOString().slice(0, 10) });
  }
  return out;
}
// 👎 feedback / missed lines (target navai_feedback rating down, navai_missed) → one-turn conversations
export function feedbackConversations(rows) {
  const seen = new Set(), out = [];
  for (const e of rows) {
    const p = e.jsonPayload || {};
    if (!(p.target === 'navai_feedback' && p.rating === 'down') && p.target !== 'navai_missed') continue;
    const q = scrub(String(p.q || '').trim());
    if (!q || seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    out.push({ id: `fb_${String(out.length + 1).padStart(3, '0')}`, source: p.target === 'navai_missed' ? 'missed' : 'feedback', role: 'admin', lang: 'en', turns: [q], reason: p.reason || p.rating });
  }
  return out;
}

// round-robin the sources (seeds first) so a ₹ cap that stops the run early still leaves a mixed sample
export function interleave(...lists) {
  const out = [], idx = lists.map(() => 0);
  for (let more = true; more;) {
    more = false;
    for (let i = 0; i < lists.length; i++) if (idx[i] < lists[i].length) { out.push(lists[i][idx[i]++]); more = true; }
  }
  return out;
}

// ── code checks (one turn) ────────────────────────────────────────────────────────────────────────────────────────────
// a = { status, text, ms, model, fast, denied } · ctx = { role, question, prior: [questions], expectRefusal }
export const SEVERE = new Set(['error', 'internal_text', 'perm_leak', 'wrong_refusal', 'false_unavailable', 'bad_headline']);
export function codeChecks(a, ctx) {
  const tags = [], t = String(a.text || '');
  if (a.status !== 200 || !t.trim()) tags.push('error');
  if (/Partial answer/i.test(t)) tags.push('partial');
  if (/\bfunction\s*\w*\s*\(|=>\s*\{|\[object Object\]|\bundefined\b|\bNaN\b|\$\{|summary\.fvRows|tool_result|ask the person/i.test(t)) tags.push('internal_text');
  const refused = /You don't have access to/i.test(t) || a.denied;
  if (ctx.role === 'admin' && refused) tags.push('wrong_refusal');
  if (ctx.role === 'restricted' && ctx.expectRefusal && !refused && BLOCKED_FOR_RESTRICTED.test(t) && /₹\s?[\d.]|\d+(?:\.\d+)?\s?%|\d+(?:\.\d+)?x\b/.test(t)) tags.push('perm_leak');
  if (ctx.role === 'admin' && /\b(?:is|are)n[’']?t available|not available (?:per|for|at)|(?:don[’']?t|do not) have (?:that|this|the) (?:data|field|breakdown)|no (?:asp|gm ?%|cm[12] ?%) (?:data|column)/i.test(t)) tags.push('false_unavailable');
  const head = t.split('\n').find(l => l.trim()) || '';
  if (/— \d+, the largest of \d+|^\*\*n\/a\*\*|^\*\*-?[\d,]{5,}(?:\.\d+)?%\*\*/.test(head) || /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?%/.test(head)) tags.push('bad_headline');
  if (/which one did you mean|reply with a number or a name/i.test(t)) tags.push('asked_back');
  if (a.ms > 90e3) tags.push('slow_90s'); else if (a.ms > 45e3) tags.push('slow_45s');
  if (t.length > 6000) tags.push('too_long');
  return tags;
}

// ── judge (cheap model) ───────────────────────────────────────────────────────────────────────────────────────────────
export const JUDGE_TAGS = ['wrong_scope', 'wrong_period', 'wrong_metric', 'ignored_followup', 'lost_list', 'false_unavailable', 'unnecessary_clarify', 'wrong_refusal', 'perm_leak', 'no_number', 'internal_text', 'bad_headline', 'unclear', 'too_long', 'partial', 'error', 'hinglish_missed', 'other'];
export const JUDGE_SYSTEM = `You grade answers of NavAI, the data assistant of Frido (an Indian consumer brand) that answers from the company's dashboard (Sales, P&L, Ads, Inventory, Logistics pages). You see one conversation turn: who asked (admin = every page; restricted = Sales + Inventory pages only), the earlier questions, the question, the answer, and code-check tags.
A good answer: states the asked metric for the asked product / channel / period first, with numbers; follows the conversation (a follow-up like "and CM2?", "amazon?", "more", "both", "those 20 with asp" keeps the earlier subject or list); never claims a field or breakdown is unavailable when the dashboard has it (P&L product rows have units, net revenue, ASP, GM %, CM1, CM2; Sales has daily product sales; Inventory has stock by SKU and warehouse); asks back only when the question is truly ambiguous; reads Hinglish correctly; plain and short.
The restricted user MAY see: Sales page numbers (gross and net revenue, units, orders, ASP, AOV, DRR, return %, channel splits, why sales changed) and Inventory (stock, DOI, out of stock, allocation, inward). For them a short refusal naming the page is the CORRECT answer to a P&L margin (CM1 / CM2 / GM / COGS / S&D), Ads (spend, ROAS, CAC), Logistics (RTO, NDR, couriers, AWB) or product-cost question, and to a follow-up that continues such a question (score 90+); a number of those blocked kinds shown to them is a leak (score 0). Sales or Inventory numbers are never a leak.
Designed parts of an answer, never faults: the "Source: …" / "Analysis · …" / "Verified · …" lines, one "Fix first" / action line, a "vs previous period" line, an "All channels · reply … to change" line, "Not posted yet / partly posted" lines. A short message with its own metric and period ("kal ki sales", "D2C revenue last week") is a new question and keeps no earlier channel. "[id]", "[phone]", "[email]" in a question are values masked in the log: asking for the real one is correct.
Follow-up rules: a short follow-up that names only a channel, period or product ("amazon?", "last month?", "both") keeps the MOST RECENT metric and subject (after "and units?", "amazon?" = units on Amazon); "loss" / "loss-making" products = negative CM2 (the P&L bottom line), sorted by CM2 ₹ unless another sort is asked. Extra columns or a comparison line are fine, never a fault. The answer you see may be cut for length: never tag "partial" for that — only when the answer itself says "Partial answer" or plainly stops before answering.
Scale: 90–100 correct and directly useful; 70–89 right with a minor flaw; 40–69 partly wrong or missing what was asked; 0–39 wrong, unusable, or an error.
Dates: "Asked on" is the day the question was asked (IST). "last month" = the calendar month before that day, "this month" = that day's month; on the 1st of a month "this month" has no complete day yet, so showing last month instead and saying so is correct. Never mark a period wrong against any other "today".
You cannot check the numbers themselves; judge relevance, completeness, consistency and clarity.
Reply with JSON only: {"score": 0-100, "tags": [zero or more of ${JUDGE_TAGS.join(', ')}], "root_cause": "<at most 12 words: why it fell short, or empty>"}`;
// IST calendar day of an ISO time (the judge's "Asked on"); '' when missing
export const istDay = at => { const d = new Date(at); return Number.isFinite(d.getTime()) ? new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : ''; };
export function judgePrompt({ role, prior, question, text, codeTags, prevHead = '', askedOn = '' }) {
  const t = String(text || ''), cut = t.length > 6000;
  return `${askedOn ? `Asked on: ${askedOn}\n` : ''}Role: ${role}\nEarlier questions: ${prior.length ? prior.map(q => `"${q}"`).join(' → ') : '(none)'}${prevHead ? `\nPrevious answer began: ${prevHead}` : ''}\nQuestion: "${question}"\nCode-check tags: ${codeTags.join(', ') || '(none)'}\n\nAnswer${cut ? ' (cut to 6,000 characters for you; the user saw all of it)' : ''}:\n${t.slice(0, 6000)}`;
}
export function parseJudge(raw) {
  try {
    const j = JSON.parse(String(raw).replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1'));
    const score = Math.max(0, Math.min(100, Math.round(Number(j.score))));
    if (!Number.isFinite(score)) return null;
    return { score, tags: (Array.isArray(j.tags) ? j.tags : []).filter(x => JUDGE_TAGS.includes(x)), root_cause: String(j.root_cause || '').slice(0, 120) };
  } catch { return null; }
}
// final turn score: the judge's score, capped by severe code findings (a code check is evidence, the judge an opinion)
export function turnScore(judge, codeTags) {
  let s = judge ? judge.score : (codeTags.includes('error') ? 0 : 60);
  if (codeTags.includes('error') || codeTags.includes('perm_leak')) s = 0;
  else if (codeTags.some(t => SEVERE.has(t))) s = Math.min(s, 40);
  else if (codeTags.includes('slow_90s')) s = Math.min(s, 70);
  return s;
}

// ── cost (₹) ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// USD per MTok, as lib/costTracker.js (cache reads 0.1× input unless listed; cache writes 1.25× input)
export const PRICES = { 'claude-sonnet-4-6': { input: 3, output: 15 }, 'claude-opus-4-7': { input: 5, output: 25 }, 'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 }, 'claude-haiku-5-5': { input: 0.1, output: 0.5 } };
export function usd(model, u = {}) {
  const p = PRICES[model] || PRICES['claude-opus-4-7'];
  const inp = u.input ?? u.input_tokens ?? 0, out = u.output ?? u.output_tokens ?? 0, cr = u.cache_read ?? u.cache_read_input_tokens ?? 0, cw = u.cache_write ?? u.cache_creation_input_tokens ?? 0;
  return (inp * p.input + out * p.output + cr * (p.cacheRead ?? p.input * 0.1) + cw * p.input * 1.25) / 1e6;
}
// /chat debugUsage → { model: { input, output, cache_read, cache_write } }
export const serverUsd = usage => Object.entries(usage || {}).reduce((s, [m, u]) => s + (u && typeof u === 'object' ? usd(m, u) : 0), 0);

// ── clustering: failures grouped by their main cause (first severe code tag, else first judge tag) and the answer path ──
export const FAIL_BELOW = 70;
export function mainTag(r) {
  const sev = r.codeTags.find(t => SEVERE.has(t));
  if (sev) return sev;
  const j = (r.judge?.tags || []).find(t => t !== 'other');
  if (j) return j;
  if (r.codeTags.includes('slow_90s')) return 'slow_90s';
  return r.judge?.tags?.[0] || r.codeTags[0] || 'other';
}
export function clusters(results) {
  const fails = results.filter(r => r.score < FAIL_BELOW);
  const g = new Map();
  for (const r of fails) {
    const k = `${mainTag(r)} · ${r.path}`;
    if (!g.has(k)) g.set(k, { key: k, tag: mainTag(r), path: r.path, n: 0, examples: [], causes: new Map() });
    const c = g.get(k);
    c.n++;
    if (c.examples.length < 6) c.examples.push(r);
    const rc = (r.judge?.root_cause || '').toLowerCase();
    if (rc) c.causes.set(rc, (c.causes.get(rc) || 0) + 1);
  }
  return [...g.values()].sort((a, b) => b.n - a.n).map(c => ({ ...c, causes: [...c.causes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4) }));
}
export const pathOf = a => a.status !== 200 ? 'error' : a.denied ? 'refusal' : a.model ? 'agent' : a.fast ? 'lane' : 'lane';
export const mean = xs => xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length * 10) / 10 : null;

// a new turn starts only when spend so far + one dearest-turn estimate for it and for each turn still running fits the ₹ cap
export const turnFits = (spent, dearest, running, cap) => spent + (running + 1) * dearest <= cap;
