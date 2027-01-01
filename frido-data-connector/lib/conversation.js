// Conversation layer (Batch B, 24 Dec 2026): pure helpers that make a chat read like talking to a person. No I/O.
//   assumptionLine({ question, history, intent, used })  → "_All channels · reply \"D2C only\" to change_" | null   (item 2, B8)
//   withAssumption(text, line)                             → the line under the headline, once                 (item 2)
//   suggestFollowUps({ question, text, intent, meta })     → up to 3 next questions (chips / WhatsApp buttons) (items 4, 5, 7)
//   clarifyBlock(question, options)                        → numbered options, max 4, one question             (item 3)
//   resolveClarifyReply(messages)                          → the original question + the picked option(s) pinned (item 3)
import { resolveDateRange, previousPeriod } from './dateRange.js';
import { isEmptyAnswer } from './chatContext.js';
import { normalizeText } from './normalize.js';

import { CHANNEL_LABEL, CHANNEL_SAID } from './channels.js';   // one channel list (lib/channels.js)
const METRIC_LABEL = { gross_revenue: 'gross revenue', gross_revenue_ex_gst: 'gross revenue ex GST', net_revenue: 'net revenue', orders: 'orders', units: 'units', aov: 'AOV', asp: 'ASP', drr: 'daily run rate', cm1: 'CM1', cm2: 'CM2', cm3: 'CM3', gm: 'gross margin', cogs: 'COGS', snd: 'SnD', roas: 'ROAS', ad_spend: 'ad spend', total_ad_spend: 'ad spend', returns: 'returns', return_pct: 'return %', rto_pct: 'RTO %', revenue: 'revenue', net: 'net revenue', gross: 'gross revenue' };
const metricLabel = m => METRIC_LABEL[m] || String(m || '').replace(/_/g, ' ');
const periodLabel = p => p?.label || null;

// ── item 2: what NavAI filled in (rules tightened 24 Dec 2026, item B8) ──
// used = { channel, period: { label }, metric } as the answering lane APPLIED them (never the parsed intent alone). A part is
// shown only when the person did not say it AND it changes the number: a default channel ("All channels"), a channel or
// period carried from an earlier turn, a default period. Never what they typed, never a metric they named in other words,
// never "(from earlier)" unless an earlier question really named it. Short: _All channels · reply "D2C only" to change_.
import { CHANNEL_WORDS } from './channels.js';
const namedIn = (id, texts) => { const re = CHANNEL_WORDS.find(([k]) => k === id)?.[1]; return !!re && texts.some(t => re.test(normalizeText(t).toLowerCase())); };
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
export const ASSUME_RE = /^_.+ · reply ".+" to change_$/;
export function assumptionLine({ question = '', history = [], intent = null, used = {} } = {}) {
  const q = normalizeText(question);
  const parts = [];
  const ch = used.channel ?? null;
  const per = used.period ?? null;
  let alt = null;
  if (ch && !CHANNEL_SAID.test(q)) {
    const earlier = ch !== 'all' && intent?.followUp && namedIn(ch, history);
    if (ch === 'all' || earlier) { parts.push(`${CHANNEL_LABEL[ch] || ch}${earlier ? ' (from earlier)' : ''}`); alt = ch === 'all' ? 'D2C only' : 'all channels'; }
  }
  if (per && periodLabel(per) && !resolveDateRange(q)) {
    const earlier = intent?.followUp && history.some(h => resolveDateRange(normalizeText(h)));
    parts.push(`${periodLabel(per)}${earlier ? ' (from earlier)' : ''}`);
    alt = alt || (per.kind === 'last_month' ? 'this month' : 'last month');
  }
  if (!parts.length) return null;
  return `_${cap1(parts.join(' · '))} · reply "${alt}" to change_`;
}
export function withAssumption(text, line) {
  if (!line || !text || String(text).split('\n').some(l => ASSUME_RE.test(l.trim()))) return text;
  const lines = String(text).split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0) return text;
  lines.splice(i + 1, 0, line);
  return lines.join('\n');
}

// ── suggested next questions (Batch B items 4 / 5 / 7; tightened 24 Dec 2026, Batch C item A2–A4) ──
// Only a clearly useful, non-obvious next step: the reason behind a big change, a transfer when stock is uneven across
// warehouses, the closest question with data after an empty answer, a comparison when a P&L card has none. Never a generic
// date hop ("Same for 14 Dec"), never something the answer already shows (a channel table → no "by channel"; a SKU list → no
// "SKU wise"), never a suggestion of the previous turn or a question already asked in the chat.
// → [{ label, q, score }]: label = the short words shown (chip / WhatsApp "_Next: …_" line), q = the question sent on a pick.
// channel 'whatsapp' → max 2 and only score ≥ 2 (clearly useful); dashboard → max 3, score ≥ 2 too (same rules).
const BIG_PCT = 10, BIG_PP = 1;
const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
// "CM2 33.0% → 32.6% (▼0.4 pp)" / "net revenue ▲12.5%" / "RTO % 9.1% → 7.0% (▼2.1 pp)" → [{ label, dir, size, unit }]
export function changesIn(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) for (const seg of line.split(/\s·\s|;\s/)) {
    const m = /^\W*(?:vs [^:]{1,40}:\s*)?([A-Za-z][A-Za-z0-9]*(?:\s+[A-Za-z%&][A-Za-z0-9%&./-]*)*?)\s*(?=[₹\d▲▼(−+])[^▲▼\n]{0,40}?\(?([▲▼])\s?([\d.]+)\s?(pp|%)/.exec(seg.replace(/\*\*/g, ''));
    if (m) out.push({ label: m[1].replace(/\s+%$/, ' %').trim(), dir: m[2] === '▼' ? 'down' : 'up', size: Number(m[3]), unit: m[4] });
  }
  return out;
}
const isBig = c => (c.unit === 'pp' ? c.size >= BIG_PP : c.size >= BIG_PCT);
const hasReason = t => /\b(?:because|driven by|due to|drivers?\b|mainly from|the reason|explained by|top movers?)\b/i.test(t);
const tableHeads = t => String(t || '').split('\n').filter(l => /^\s*\|/.test(l)).slice(0, 40).join(' ').toLowerCase();
export function suggestFollowUps({ question = '', text = '', intent = null, meta = {}, recent = [], history = [], channel = 'dashboard' } = {}) {
  if (meta.path === 'lookup' || meta.denied || /which one did you mean/i.test(text)) return [];
  const m = meta.metric || intent?.metrics?.[0] || null;
  const ch = meta.scope && !String(meta.scope).startsWith('courier:') ? meta.scope : intent?.channel || null;
  const range = meta.range || intent?.period || null;
  const ent = intent?.entity?.name || null;
  const heads = tableHeads(text);
  const shows = { channel: /\|\s*channel\s*\|/.test(heads), sku: /\|\s*sku\s*\|/.test(heads), product: /\|\s*product\s*\|/.test(heads), courier: /\|\s*courier\s*\|/.test(heads), warehouse: /\|\s*(?:warehouse|location|facility|city)\s*\|/.test(heads) };
  const C = [];
  const add = (label, q, score) => C.push({ label, q, score });
  const asked = /\bwhy\b|\bkyu|\bkyon\b/i.test(question);
  if (isEmptyAnswer(text)) {
    // honesty: the closest questions that do have data
    if (ch && ch !== 'd2c' && ch !== 'all') add('D2C instead', 'Same for D2C', 3);
    else if (ch === 'd2c') add('all channels', 'Same for all channels', 3);
    if (range && !['mtd', 'month'].includes(range.kind)) add('this month', 'Same for this month', 3);
    else if (range) add('last month', 'Same for last month', 3);
  } else {
    // 1. a big change with no reason given → why
    const big = changesIn(text).filter(isBig).sort((a, b) => (b.unit === 'pp' ? b.size * 10 : b.size) - (a.unit === 'pp' ? a.size * 10 : a.size))[0];
    if (big && !asked && !hasReason(text)) {
      const what = big.label.replace(/^(?:gross|net)\s+revenue$/i, x => x.toLowerCase());
      add(`why ${what} ${big.dir === 'down' ? 'fell' : 'rose'}`, `Why did ${ent ? `${ent} ` : ''}${what} ${big.dir === 'down' ? 'fall' : 'rise'}${ch && ch !== 'all' ? ` on ${CHANNEL_LABEL[ch] || ch}` : ''}?`, 3);
    }
    // 2. stock uneven across warehouses → transfer plan (the answer flags it; lib/inventoryProducts.js)
    if (/consider a transfer|\blow\b[^.\n]{0,80}\b(?:has|have)\s+\d+\s*days/i.test(text) && !/\btransfer plan\b|\bsend\b[^.\n]{0,40}units/i.test(text))
      add('transfer plan', `Transfer plan for ${ent || 'these SKUs'}`, 3);
    // 3. a P&L card with no comparison → vs last month (the card normally carries one, C13)
    const pnl = /^pnl/.test(meta.path || '') || ['cm1', 'cm2', 'cm3', 'gm', 'cogs', 'snd', 'net_revenue'].includes(m);
    if (pnl && !/[▲▼]|\bvs\b/.test(text)) add('vs last month', 'Compare with last month', 2);
    // 4. weaker ideas (shown only when nothing better and not already in the answer) — score 1, never sent today
    if (m && !shows.channel && (!ch || ch === 'all')) add('by channel', `${metricLabel(m)} by channel`, 1);
  }
  const seen = new Set([...recent, ...history, question].map(norm));
  const max = channel === 'whatsapp' ? 2 : 3;
  const out = [];
  for (const c of C.filter(c => c.score >= 2).sort((a, b) => b.score - a.score)) {
    if (seen.has(norm(c.q)) || seen.has(norm(c.label)) || out.some(o => norm(o.q) === norm(c.q))) continue;
    if (/^same for \d|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(c.q)) continue;   // never a date hop
    out.push({ label: c.label.length > 28 ? `${c.label.slice(0, 27).trimEnd()}…` : c.label, q: c.q });
    if (out.length >= max) break;
  }
  return out;
}
// WhatsApp: ONE short italic line at the end — "_Next: why CM2 fell · vs last month_" (reply with the words or 1 / 2)
export const nextLine = fus => (fus?.length ? `_Next: ${fus.map(f => f.label || f).join(' · ')}_` : '');
// a reply that picks a suggestion: "1" / "2", or the label's words ("why cm2 fell") → its question; else null
export function pickFollowUp(reply, fus = []) {
  const r = norm(reply);
  if (!r || !fus.length) return null;
  if (/^[1-3]$/.test(r)) return fus[Number(r) - 1]?.q || fus[Number(r) - 1] || null;
  const hit = fus.find(f => norm(f.label || f) === r || norm(f.q || f) === r);
  return hit ? hit.q || hit : null;
}

// ── item 3: clarify only when the answer would differ ──
const ALL_WORDS = /^(?:both|both of them|all|all of them|all of these|all three|all 3|everything|every one|dono|donon|dono ka|dono ki|dono ke|sab|sabhi|saare|sare|sab ka|sab ki|teeno|teeno ka|tino)$/i;
export const CLARIFY_HEAD = 'Which one did you mean? Reply with a number or a name:';
export function clarifyBlock(question, options) {
  const opts = options.slice(0, 3);
  const all = options.length === 2 ? 'Both' : 'All of them';
  return [CLARIFY_HEAD, ...opts.map((o, i) => `${i + 1}. ${o}`), `${opts.length + 1}. ${all}`].join('\n');
}
// A numbered "which one" question → { opts (as numbered, incl. Both / All of them), real (the product options), text (the
// words it was about: 'by "cozy pillow"'), head (its first line) } | null.
export function clarifyOptions(asked) {
  const t = String(asked || '');
  if (!/which one|did you mean/i.test(t)) return null;
  const opts = [];
  for (const l of t.split('\n')) { const m = /^\s*(\d)[.)]\s+(.+?)\s*$/.exec(l); if (m) opts[Number(m[1]) - 1] = m[2].replace(/\*\*/g, ''); }
  const real = opts.filter(o => o && !/^(?:both|all of them)$/i.test(o));
  if (real.length < 2) return null;
  const head = (t.split('\n').find(l => /which one|did you mean/i.test(l)) || '').trim();
  return { opts, real, text: (/\bby "([^"]+)"/.exec(t) || [])[1] || null, head };
}
// A reply that is its own question ("D2C sales yesterday", "what is the weather?") is not a reply to the clarification.
const NEW_QUESTION = /\?|\b(?:what|how|why|show|give|tell|sales?|revenue|stock|drr|units?|orders?|returns?|rto|cm[12]|margin|roas|spend|yesterday|today|last|this|month|week)\b/i;
const isUser = m => m?.role === 'user';
const textOf = m => String(m?.content ?? m?.text ?? '');

// The last assistant message asked a numbered "which one" question; the user replied "2", "pro", "both", "dono", "All of them" or
// an option's name. → { question, picked, pin, all, unresolved } | null (not a reply to a clarification).
// The ORIGINAL question is re-run unchanged and `pin` = { options, subs, text } makes its product words match exactly the picked
// option(s) (lib/productMatch.js withPin) — option text is never added to the question (31 Dec 2026 live loop: "3" turned "current
// drr of cozy pillow" into "drr of cozy Ultimate Cozy Pillow and Ultimate Cozy Classic Pillow", which asked the same question again).
// Loop guard: a short reply that matches no option (and is not a new question) answers for ALL the options (unresolved: true).
export function resolveClarifyReply(messages = []) {
  if (messages.length < 3) return null;
  const reply = textOf(messages.at(-1)).trim();
  if (!isUser(messages.at(-1)) || messages.at(-2)?.role !== 'assistant' || reply.length > 60) return null;
  const c = clarifyOptions(textOf(messages.at(-2)));
  if (!c) return null;
  const { opts, real } = c;
  const r = reply.toLowerCase().replace(/[.!?]+$/, '').trim();
  let picked = null;
  if (/^\d$/.test(r)) { const o = opts[Number(r) - 1]; picked = !o ? null : /^(?:both|all of them)$/i.test(o) ? real : [o]; }
  else if (ALL_WORDS.test(r)) picked = real;
  else if (r) {
    const exact = real.filter(o => o.toLowerCase() === r);
    const hits = real.filter(o => o.toLowerCase().split(/\s+/).some(w => w.length >= 2 && w === r) || o.toLowerCase().includes(r) && r.length >= 3);
    // "pro" fits only "…Corrector Pro"; a word in every option is not a pick
    const strict = real.filter(o => new RegExp(`\\b${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(o));
    picked = exact.length === 1 ? exact : strict.length === 1 ? strict : hits.length === 1 ? hits : null;
  }
  // the original question: the user message before the clarification (past an earlier clarify reply, if the question was asked twice)
  let i = messages.length - 3;
  while (i >= 2 && isUser(messages[i]) && textOf(messages[i]).trim().length <= 60 && clarifyOptions(textOf(messages[i - 1]))) i -= 2;
  if (!isUser(messages[i])) return null;
  const question = textOf(messages[i]);
  const unresolved = !picked;
  if (unresolved && (NEW_QUESTION.test(r) || r.split(/\s+/).length > 3)) return null;
  const subs = picked || real;
  return { question, picked: subs, pin: { options: real, subs, text: c.text }, all: subs.length === real.length && real.length > 1, unresolved };
}

// A lone "both" / "dono" / "all" / "sab" after a normal answer (not a "which one" question) = the products of the previous question,
// all of them (31 Dec 2026 canary: "both" after a one-product CM2 answer went to the matcher as a product name and came back as
// "I couldn't find \"both\""). → { question (the previous user question, re-run unchanged), covers (names from the last answer's
// "Covers: A, B" line, else null: the caller pins every product the question's words match) } | null.
export function resolveAllFollowUp(messages = []) {
  if (messages.length < 3) return null;
  const reply = textOf(messages.at(-1)).trim().toLowerCase().replace(/[.!?]+$/, '').trim();
  if (!isUser(messages.at(-1)) || messages.at(-2)?.role !== 'assistant' || !ALL_WORDS.test(reply)) return null;
  const prev = textOf(messages.at(-2));
  if (clarifyOptions(prev)) return null;   // a reply to a "which one" question: resolveClarifyReply
  let i = messages.length - 3;
  while (i >= 0 && !(isUser(messages[i]) && !ALL_WORDS.test(textOf(messages[i]).trim().toLowerCase().replace(/[.!?]+$/, '').trim()))) i--;
  if (i < 0) return null;
  const cov = /^\s*_?Covers: (.+?)\.?_?\s*$/m.exec(prev);
  const covers = cov ? cov[1].split(/,\s*/).map(x => x.trim()).filter(Boolean) : null;
  return { question: textOf(messages[i]), covers: covers && covers.length > 1 ? covers : null };
}

// The note under an answer that came from a clarify reply covering several options (or a reply that matched none).
export function clarifyNote(pick) {
  if (!pick || pick.picked.length < 2) return null;
  return pick.unresolved ? `I couldn't match your reply to one option, so this covers all of them: ${pick.picked.join(', ')}.` : null;
}

// The intent of the re-run question names exactly the picked products (lanes that read intent.entity).
export function pinIntent(intent, pin) {
  if (!intent || !pin?.subs?.length) return intent;
  const subs = pin.subs;
  return { ...intent, entity: { ...(intent.entity || {}), level: 'product', name: subs[0], names: subs, several: subs.length > 1, pinned: true, text: pin.text || intent.entity?.text || subs.join(' / ') } };
}

// Loop guard for answers: never the same clarifying question twice in a row. When an answer ends with a numbered "which one"
// question with the same options as the previous assistant message, the question is dropped and "Covers: …" is said instead
// (the answer above it is already for all of them: the matcher's rule is total + one row per product, then the question).
export function dropRepeatClarify(text, prevAssistant) {
  const was = clarifyOptions(prevAssistant);
  const now = clarifyOptions(text);
  if (!was || !now || typeof text !== 'string') return text;
  const same = now.real.length === was.real.length && now.real.every(o => was.real.includes(o));
  if (!same) return text;
  const lines = text.split('\n');
  const at = lines.findIndex(l => /which one|did you mean/i.test(l));
  const kept = lines.slice(0, at).join('\n').trim();
  return `${kept ? `${kept}\n\n` : ''}Covers: ${now.real.join(', ')}.`;
}

// Same numbered options as the previous assistant message (the same clarifying question again).
export function sameClarify(text, prevAssistant) {
  const a = clarifyOptions(text), b = clarifyOptions(prevAssistant);
  return !!(a && b && a.real.length === b.real.length && a.real.every(o => b.real.includes(o)));
}

// Every /chat answer body passes here: a repeated "which one" question is dropped (dropRepeatClarify) and the clarify note is added
// once ({ text, waText } bodies; anything else is returned as it is).
export function clarifyFinish(body, prevAssistant, pick, extra = null) {
  if (!body || typeof body.text !== 'string' || body.error) return body;
  const note = extra || clarifyNote(pick);
  const fix = t => { if (typeof t !== 'string') return t; let x = prevAssistant ? dropRepeatClarify(t, prevAssistant) : t; if (note && !x.includes(note)) x = `${x}\n\n_${note}_`; return x; };
  return { ...body, text: fix(body.text), ...(typeof body.waText === 'string' ? { waText: fix(body.waText) } : {}) };
}
