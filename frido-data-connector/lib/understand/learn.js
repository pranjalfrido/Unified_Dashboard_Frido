// Understanding layer, learning log (phase 1, 31 Dec 2026). One masked log line (target 'understanding') for every reading
// that was unsure, clarified, corrected, used the AI backup reader, or named a product NavAI could not find. The weekly
// review (scripts/navai-weekly-review.mjs) lists proposed aliases from these lines; nothing is ever added automatically.
// Masking: phone numbers, emails, order / AWB ids and long digit runs are replaced before logging; no numbers from answers.
import { log as writeLog } from '../logger.js';

export const mask = s => String(s || '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
  .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, '<phone>')
  .replace(/\b(?:SF|R)\d{9,11}MFR\b/gi, '<id>')
  .replace(/\b[A-Z]{1,4}-?\d{6,}\b/gi, '<id>')
  .replace(/\b\d{7,}\b/g, '<num>')
  .slice(0, 300);

export function shouldLearn(r) {
  if (!r || r.nonData === 'greeting' || r.nonData === 'thanks') return false;
  return !!(r.clarify || r.correction || r.ai?.used || r.didYouMean?.length || r.nonData === 'unclear' || Object.values(r.confidence || {}).includes('low'));
}

export function learnEntry(r, { user, channel, ai } = {}) {
  const low = Object.entries(r.confidence || {}).filter(([, v]) => v !== 'high').map(([k, v]) => `${k}:${v}`);
  return {
    target: 'understanding', channel, user: user?.email ? mask(user.email) : undefined,
    q: mask(r.text), language: r.language, task: r.task, metrics: r.metrics, products: r.products, channels: r.channels,
    period: r.period ? `${r.period.start}..${r.period.end}` : null, unsure: low, clarify: r.clarify?.field || null,
    correction: !!r.correction, unknown: (r.didYouMean || []).map(d => ({ text: mask(d.text), closest: d.closest })),
    typos: r.typos, ai: ai ? { ok: ai.ok, fields: ai.fields, costInr: ai.costInr, reason: ai.reason } : undefined,
  };
}

export function learn(r, ctx = {}, write = writeLog) {
  if (!shouldLearn(r) && !ctx.ai) return null;
  const e = learnEntry(r, ctx);
  try { write(e); } catch {}
  return e;
}
