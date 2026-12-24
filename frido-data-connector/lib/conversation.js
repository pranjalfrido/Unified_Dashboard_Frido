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

// ── items 4 / 5 / 7: up to 3 suggested next questions ──
// meta = { path, metric, scope, range, kind } from the lane that answered (fast lane, P&L lane, lookup …).
const prevLabel = r => { try { const p = r?.start && r?.end ? previousPeriod(r) : null; return p ? (p.label || `${p.start} to ${p.end}`) : null; } catch { return null; } };
const uniq3 = a => [...new Set(a.filter(Boolean).map(s => s.replace(/\s+/g, ' ').trim()))].filter(s => s.length <= 80).slice(0, 3);
export function suggestFollowUps({ question = '', text = '', intent = null, meta = {} } = {}) {
  if (meta.path === 'lookup' || meta.denied) return [];
  const m = meta.metric || intent?.metrics?.[0] || null;
  const ch = meta.scope && !String(meta.scope).startsWith('courier:') ? meta.scope : intent?.channel || null;
  const range = meta.range || intent?.period || null;
  const ent = intent?.entity?.name || null;
  // honesty (item 7): an empty answer offers the closest questions that do have data
  if (isEmptyAnswer(text)) {
    return uniq3([
      ch && ch !== 'd2c' ? `Same for D2C` : ch === 'd2c' ? 'Same for Amazon' : null,
      range && range.kind !== 'last_month' ? 'Same for last month' : 'Same for this month',
      ent ? `${ent} on all channels` : m ? `${metricLabel(m)} by channel` : null,
    ]);
  }
  if (/^inventory_|critical_low_skus|doi|dead_stock/.test(m || meta.kind || '')) {
    if (m === 'critical_low_skus') return uniq3(['Show the full list', 'Days of inventory (DOI)', 'Dead stock']);
    return uniq3(['SKU wise', 'Critical and low SKUs', 'Days of inventory (DOI)']);
  }
  const ml = m ? metricLabel(m) : null;
  const prev = prevLabel(range);
  if (/^pnl/.test(meta.path || '') || ['cm1', 'cm2', 'cm3', 'gm', 'cogs', 'snd', 'net_revenue'].includes(m) && ent) {
    return uniq3([
      ent ? (ch === 'amazon' ? 'Same for D2C' : 'Same for Amazon') : null,
      prev ? `Compare with ${prev}` : 'Compare with last month',
      ml ? `Why did ${ml} change?` : 'Why did it change?',
    ]);
  }
  if (['shipments', 'rto_pct', 'delivered_pct', 'ndr_pct', 'fasr_pct', 'rasr_pct', 'edd_breach_pct', 'cancel_pct'].includes(m)) {
    return uniq3([`${ml} by courier`, prev ? `Same for ${prev}` : 'Same for last month', `Why did ${ml} change?`]);
  }
  if (m) {
    return uniq3([
      prev ? `Same for ${prev}` : 'Same for last month',
      !ch || ch === 'all' ? `${ml} by channel` : 'Same for all channels',
      m === 'drr' ? 'Gross revenue this month' : `Why did ${ml} change?`,
    ]);
  }
  return [];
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
