// Conversation layer (Batch B, 24 Dec 2026): pure helpers that make a chat read like talking to a person. No I/O.
//   assumptionLine({ question, history, intent, used })  → "Assuming: D2C · Nov 2026 · net revenue" | null   (item 2)
//   withAssumption(text, line)                             → the line under the headline, once                 (item 2)
//   suggestFollowUps({ question, text, intent, meta })     → up to 3 next questions (chips / WhatsApp buttons) (items 4, 5, 7)
//   clarifyBlock(question, options)                        → numbered options, max 4, one question             (item 3)
//   resolveClarifyReply(messages)                          → the question rewritten with the picked option(s)  (item 3)
import { resolveDateRange, previousPeriod } from './dateRange.js';
import { isEmptyAnswer } from './chatContext.js';
import { normalizeText } from './normalize.js';

const CHANNEL_LABEL = { all: 'all channels', d2c: 'D2C', amazon: 'Amazon', flipkart: 'Flipkart', myntra: 'Myntra', blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart', ebo: 'EBO', cred: 'CRED', firstcry: 'Firstcry', offline: 'Offline', international: 'International' };
const CHANNEL_SAID = /\b(?:d2c|website|shopify|myfrido|mobility|amazon|amz|flipkart|fk|myntra|blinkit|zepto|instamart|ebo|cred|firstcry|offline|international|all channels|overall|quick commerce|qc)\b/i;
const METRIC_LABEL = { gross_revenue: 'gross revenue', gross_revenue_ex_gst: 'gross revenue ex GST', net_revenue: 'net revenue', orders: 'orders', units: 'units', aov: 'AOV', asp: 'ASP', drr: 'daily run rate', cm1: 'CM1', cm2: 'CM2', cm3: 'CM3', gm: 'gross margin', cogs: 'COGS', snd: 'SnD', roas: 'ROAS', ad_spend: 'ad spend', total_ad_spend: 'ad spend', returns: 'returns', return_pct: 'return %', rto_pct: 'RTO %', revenue: 'revenue', net: 'net revenue', gross: 'gross revenue' };
const METRIC_SAID = /\b(?:revenue|sales|gmv|orders?|units?|aov|asp|drr|run rate|cm ?[123]|margin|cogs|snd|s&d|roas|spend|returns?|rto|ndr|fasr|stock|inventory|doi|cac|ltv|p&l|pnl|profit|loss)\b/i;
const metricLabel = m => METRIC_LABEL[m] || String(m || '').replace(/_/g, ' ');
const periodLabel = p => p?.label || null;

// ── item 2: what NavAI filled in ──
// used = { channel, period: { label }, metric } as the answer used them. A part is "assumed" when the question did not say it
// (it came from an earlier turn or a default). Nothing assumed → null. Never for record lookups or refusals (caller decides).
export function assumptionLine({ question = '', history = [], intent = null, used = {} } = {}) {
  const q = normalizeText(question);
  const parts = [];
  // only what the answering lane actually applied (used); never the parsed intent alone (hotfix 24 Dec 2026: a stock answer
  // showed "Assuming: Amazon · 1–23 Dec" carried from a P&L question although no channel or period was applied)
  const ch = used.channel ?? null;
  const per = used.period ?? null;
  const met = used.metric && !/^inventory_/.test(used.metric) ? used.metric : null;
  const fromEarlier = history.length > 0;
  if (ch && !CHANNEL_SAID.test(q)) parts.push(`${CHANNEL_LABEL[ch] || ch}${fromEarlier && intent?.followUp ? ' (from earlier)' : ''}`);
  if (per && periodLabel(per) && !resolveDateRange(q)) parts.push(periodLabel(per));
  if (met && !METRIC_SAID.test(q)) parts.push(metricLabel(met));
  if (!parts.length) return null;
  const example = ch && ch !== 'amazon' ? 'Amazon' : 'D2C';
  return `_Assuming: ${parts.join(' · ')} — reply "no, ${example}" (or another period) to change._`;
}
export function withAssumption(text, line) {
  if (!line || !text || /_Assuming: /.test(text)) return text;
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
const ALL_WORDS = /^(?:both|all|all of them|dono|sab|sabhi|teeno|every one|everything)$/i;
export const CLARIFY_HEAD = 'Which one did you mean? Reply with a number or a name:';
export function clarifyBlock(question, options) {
  const opts = options.slice(0, 3);
  const all = options.length === 2 ? 'Both' : 'All of them';
  return [CLARIFY_HEAD, ...opts.map((o, i) => `${i + 1}. ${o}`), `${opts.length + 1}. ${all}`].join('\n');
}
// The last assistant message asked CLARIFY_HEAD (or "which one … 1. … 2. …"); the user replied "2", "pro", "both".
// → { question, picked: [names] } | null. The question is the one asked before the clarification, with the shared words of the
// options replaced by the picked name(s).
export function resolveClarifyReply(messages = []) {
  if (messages.length < 3) return null;
  const reply = String(messages.at(-1)?.content ?? messages.at(-1)?.text ?? '').trim();
  const asked = String(messages.at(-2)?.content ?? messages.at(-2)?.text ?? '');
  if (messages.at(-2)?.role !== 'assistant' || !/which one/i.test(asked) || reply.length > 60) return null;
  const opts = [];
  for (const l of asked.split('\n')) { const m = /^\s*(\d)[.)]\s+(.+?)\s*$/.exec(l); if (m) opts[Number(m[1]) - 1] = m[2].replace(/\*\*/g, ''); }
  const real = opts.filter(o => o && !/^(?:both|all of them)$/i.test(o));
  if (real.length < 2) return null;
  const r = reply.toLowerCase().replace(/[.!?]+$/, '').trim();
  let picked = null;
  if (/^\d$/.test(r)) { const o = opts[Number(r) - 1]; picked = !o ? null : /^(?:both|all of them)$/i.test(o) ? real : [o]; }
  else if (ALL_WORDS.test(r)) picked = real;
  else {
    const hits = real.filter(o => o.toLowerCase().split(/\s+/).some(w => w.length >= 2 && w === r) || o.toLowerCase().includes(r) && r.length >= 3);
    // "pro" fits only "…Corrector Pro"; a word in every option is not a pick
    const strict = real.filter(o => new RegExp(`\\b${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(o));
    picked = strict.length === 1 ? strict : hits.length === 1 ? hits : null;
  }
  if (!picked) return null;
  const users = messages.filter(m => m.role === 'user');
  const orig = String(users.at(-2)?.content ?? users.at(-2)?.text ?? '');
  // shared words of the options (e.g. "posture corrector") → the picked name(s)
  const words = orig.split(/\s+/);
  let best = null;
  for (let i = 0; i < words.length; i++) for (let j = words.length; j > i; j--) {
    const ph = words.slice(i, j).join(' ').replace(/[?.,!]+$/, '');
    if (ph.length >= 3 && real.every(o => o.toLowerCase().includes(ph.toLowerCase())) && (!best || ph.length > best.length)) best = ph;
  }
  const name = picked.join(' and ');
  const question = best ? orig.replace(best, name) : `${orig} (${name})`;
  return { question, picked };
}
