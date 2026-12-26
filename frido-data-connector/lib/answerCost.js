// Cost cap per agent answer (26 Dec 2026). Target: a "why" answer costs at most ₹30. When the spend so far plus one more
// step of the same size would pass the cap, or the answer has used its tool-call allowance, the loop stops calling tools:
// the next model call writes a SHORT answer from what it already has and ends with "Ask for details …", instead of
// spending more. Every answer logs its ₹ cost (chat_usage: usd, inr, cost_capped).
// Settings (env, so the canary can tune them without a code change):
//   NAVAI_ANSWER_CAP_INR   cap per answer in ₹ (default 30)
//   NAVAI_INR_PER_USD      exchange rate used for the cap and the log (default 88, same as the scorecard)
//   NAVAI_ANSWER_MAX_TOOLS tool calls per answer (default 8; the step cap NAVAI_STEPS still applies)
// Pure; unit-tested in scripts/test-answer-cost.mjs.
import { calcCost } from './costTracker.js';

const num = (v, d) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : d; };

export function costLimits(env = process.env) {
  return {
    capInr: num(env.NAVAI_ANSWER_CAP_INR, 30),
    inrPerUsd: num(env.NAVAI_INR_PER_USD, 88),
    maxTools: Math.round(num(env.NAVAI_ANSWER_MAX_TOOLS, 8)),
  };
}

// usageBy: model -> { input, output, cache_read, cache_write, cache_write_1h } (server.js addUse) → USD for this answer
export function answerUsd(usageBy = {}) {
  let usd = 0;
  for (const [m, u] of Object.entries(usageBy)) usd += calcCost(m, u.input || 0, u.output || 0, u.cache_read || 0, u.cache_write || 0, u.cache_write_1h || 0);
  return usd;
}

export const toInr = (usd, inrPerUsd = 88) => Math.round(usd * inrPerUsd * 100) / 100;

// → null (carry on) | 'cost' | 'tools'. lastStepUsd = what the step just finished cost: the next step is assumed to cost
// about the same, and the final writing step must still fit under the cap.
export function costStop({ usdSoFar = 0, lastStepUsd = 0, toolCalls = 0, limits = costLimits() } = {}) {
  if (toolCalls >= limits.maxTools) return 'tools';
  if ((usdSoFar + lastStepUsd) * limits.inrPerUsd >= limits.capInr) return 'cost';
  return null;
}

// the note added to the conversation when the cap trips (same place as the 60 s time-limit note)
export function capNote(reason) {
  return `${reason === 'tools' ? 'Tool limit for this answer reached' : 'Cost limit for this answer reached'}: no more tools. Write a SHORT answer now from the results you already have: the headline number and change first, then at most 3 drivers, one line each. End with one line that starts "Ask for details" and names what a follow-up would add (e.g. the product or channel breakdown).`;
}

// max_tokens for the capped final call: a short answer needs no more
export const CAPPED_MAX_TOKENS = 1500;

export const ASK_DETAILS_RE = /\bask (?:me )?for (?:the )?details\b/i;
// a capped answer always ends with the "Ask for details" line, even when the model left it out
export function ensureAskDetails(text) {
  const t = String(text || '').trimEnd();
  if (!t || ASK_DETAILS_RE.test(t)) return t;
  return `${t}\n\nAsk for details for the full breakdown.`;
}
