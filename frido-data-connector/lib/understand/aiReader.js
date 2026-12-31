// Understanding layer, AI backup reader (phase 1, 31 Dec 2026). Called only when the rule reading is unsure (task unknown, or no
// metric / product / period where the question clearly asks for data) and NAVAI_UNDERSTAND_AI=1. A small model returns the same
// structure, constrained to allowed values (metric registry ids, the product master's names, channel ids, task types); the
// result is validated (anything outside the lists is dropped) and only fills fields the rule reading left empty. Both readings
// are logged (lib/understand/learn.js). It sees the question text and the allowed lists only: never data, never numbers.
// Cost cap ≤ ₹0.50 per use (max 300 output tokens, question cut to 400 chars, product list cut to 300 names).
import { METRICS } from '../metricRegistry.js';
import { CHANNEL_IDS } from '../channels.js';

export const AI_TASKS = ['lookup', 'compare', 'trend', 'window', 'ranking', 'breakdown', 'why', 'plan', 'definition', 'how_calculated', 'lookup_by_id', 'help'];
export const AI_MAX_INR = 0.5;
const USD_INR = 86;
// $ per million tokens (input, output); unknown models are priced as the dearest small model so the cap stays safe
const PRICE = { 'claude-haiku-5-5': [0.1, 0.5], 'claude-haiku-4-5': [1, 5] };
export const aiCostInr = (model, usage) => { const [i, o] = PRICE[model] || [1, 5]; return ((usage?.input_tokens || 0) * i + (usage?.output_tokens || 0) * o) / 1e6 * USD_INR; };

export const aiEnabled = (env = process.env) => env.NAVAI_UNDERSTAND_AI === '1';
export function needsAi(reading) {
  if (!reading || reading.nonData || reading.clarify) return false;
  const ids = Object.values(reading.ids || {}).flat();
  if (ids.length) return false;
  return reading.confidence?.task === 'low' || (!reading.metrics.length && !reading.products.length && !reading.channels.length);
}

export function aiPrompt(text, allowed) {
  return [
    'Read this business question from a Frido (Indian D2C brand) employee and return ONLY a JSON object, no prose.',
    'Keys: metrics (array of ids from METRICS), products (array of names from PRODUCTS, exact spelling), channels (array of ids from CHANNELS), period_words (the words that name the period, or ""), task (one of TASKS), language ("en" | "hinglish" | "hindi").',
    'Use only values from the lists. Leave a key empty when the question does not say it. Never invent numbers.',
    `METRICS: ${allowed.metrics.join(', ')}`,
    `CHANNELS: ${allowed.channels.join(', ')}`,
    `TASKS: ${AI_TASKS.join(', ')}`,
    `PRODUCTS: ${allowed.products.slice(0, 300).join(' | ')}`,
    `QUESTION: ${String(text).slice(0, 400)}`,
  ].join('\n');
}

// → { ok, fields: { metrics, products, channels, task, language, period_words }, raw, costInr, usage } | { ok: false, reason }
export async function aiRead(text, { client, model = 'claude-haiku-5-5', products = [] } = {}) {
  if (!client) return { ok: false, reason: 'no client' };
  const allowed = { metrics: Object.keys(METRICS), channels: [...CHANNEL_IDS], products };
  let res;
  try {
    res = await client.messages.create({ model, max_tokens: 300, messages: [{ role: 'user', content: aiPrompt(text, allowed) }] });
  } catch (e) { return { ok: false, reason: `model error: ${String(e?.message || e).slice(0, 80)}` }; }
  const costInr = aiCostInr(model, res?.usage);
  const raw = (res?.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  let j;
  try { j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); } catch { return { ok: false, reason: 'not JSON', costInr, usage: res?.usage }; }
  const inList = (arr, list) => (Array.isArray(arr) ? arr.filter(x => list.includes(x)) : []);
  const fields = {
    metrics: inList(j.metrics, allowed.metrics), products: inList(j.products, products), channels: inList(j.channels, allowed.channels),
    task: AI_TASKS.includes(j.task) ? j.task : null, language: ['en', 'hinglish', 'hindi'].includes(j.language) ? j.language : null,
    period_words: typeof j.period_words === 'string' ? j.period_words.slice(0, 60) : '',
  };
  return { ok: true, fields, raw: raw.slice(0, 600), costInr, usage: res?.usage };
}

// fill only the fields the rule reading left empty; mark them medium (said in the "Reading this as" line)
export function mergeAi(reading, ai) {
  if (!ai?.ok) return reading;
  const r = { ...reading, confidence: { ...reading.confidence }, ai: { used: true, costInr: ai.costInr } };
  for (const f of ['metrics', 'products', 'channels']) if (!r[f]?.length && ai.fields[f].length) { r[f] = ai.fields[f]; r.confidence[f] = 'medium'; }
  if ((r.task === 'lookup' || !r.task) && r.confidence.task === 'low' && ai.fields.task) { r.task = ai.fields.task; r.confidence.task = 'medium'; }
  return r;
}
