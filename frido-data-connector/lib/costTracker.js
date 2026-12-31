import { AsyncLocalStorage } from 'async_hooks';
import { sendAlertEmail } from './mailer.js';

// Per-request usage (26 Dec 2026, scorecard cost): collectUsage(fn) runs fn and adds up every trackUsage call made inside it
// (any await depth) → { result, usage: { input, output, cacheRead, cacheWrite, usd, calls } }. Billing state is unchanged.
const usageStore = new AsyncLocalStorage();
export async function collectUsage(fn) {
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0, calls: 0 };
  // nested collectUsage (the audit line, NAVAI_AUDIT=1, around chatInProcess's own): usage also counts in the outer one
  Object.defineProperty(usage, 'parent', { value: usageStore.getStore() || null, enumerable: false });
  const result = await usageStore.run(usage, fn);
  usage.usd = Math.round(usage.usd * 1e6) / 1e6;
  return { result, usage };
}

// Pricing per million tokens (USD)
// cacheRead: per-MTok price of a cache read when it is not 0.1x input. Opus 4.7 was listed at 15/75 until 20 Dec 2026
// (Opus 3 prices), which made the $300 budget counter count Opus spend 3x.
const PRICING = {
  'claude-sonnet-4-6': { input: 3,  output: 15 },
  'claude-opus-4-7':   { input: 5,  output: 25 },
  'claude-sonnet-5-5': { input: 2,  output: 10, cacheRead: 0.1 }, // evaluation only (NAVAI_SONNET_MODEL)
  'claude-haiku-5-5':  { input: 0.1, output: 0.5 },               // fast-lane router (NAVAI_ROUTER=haiku) only
};

const MONTHLY_LIMIT_USD  = 300;
const WARNING_THRESHOLD  = 280; // alert at $280

// In-memory store — resets when container restarts.
// Cloud Run containers typically restart monthly or on redeploy,
// which aligns well with calendar-month resets.
let state = {
  month: currentMonth(),
  totalCost: 0,
  queryCount: 0,
  warningSent: false,
  limitSent: false,
};

function currentMonth() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
}

function resetIfNewMonth() {
  const m = currentMonth();
  if (state.month !== m) {
    state = { month: m, totalCost: 0, queryCount: 0, warningSent: false, limitSent: false };
  }
}

// Returns cost in USD for a single API response
// Cached prompt tokens: reading costs 0.1x the input price; writing 1.25x for the 5-minute cache and 2x for the 1-hour
// cache. cacheWrite is ALL written tokens; cacheWrite1h is the part of it written with ttl 1h.
export function calcCost(model, inputTokens, outputTokens, cacheRead = 0, cacheWrite = 0, cacheWrite1h = 0) {
  const p = PRICING[model] || PRICING['claude-sonnet-4-6'];
  const w1h = Math.min(cacheWrite1h, cacheWrite);
  return (inputTokens / 1_000_000) * p.input + (outputTokens / 1_000_000) * p.output
    + (cacheRead / 1_000_000) * (p.cacheRead ?? p.input * 0.1)
    + ((cacheWrite - w1h) / 1_000_000) * p.input * 1.25 + (w1h / 1_000_000) * p.input * 2;
}

// Call after every successful /chat response
export async function trackUsage({ model, inputTokens, outputTokens, cacheRead = 0, cacheWrite = 0, cacheWrite1h = 0, user }) {
  resetIfNewMonth();

  const cost = calcCost(model, inputTokens, outputTokens, cacheRead, cacheWrite, cacheWrite1h);
  const acc = usageStore.getStore();
  for (let a = acc; a; a = a.parent) { a.input += inputTokens || 0; a.output += outputTokens || 0; a.cacheRead += cacheRead || 0; a.cacheWrite += cacheWrite || 0; a.usd += cost; a.calls += 1; }
  state.totalCost += cost;
  state.queryCount += 1;

  // Warning at $280
  if (!state.warningSent && state.totalCost >= WARNING_THRESHOLD) {
    state.warningSent = true;
    sendAlertEmail(
      '⚠️ NavAI — Cost Warning ($280 reached)',
      [`<p>Monthly AI spend has reached <strong>$${state.totalCost.toFixed(2)}</strong> (limit: $${MONTHLY_LIMIT_USD}).</p>
       <p>Queries this month: <strong>${state.queryCount}</strong></p>
       <p>Last user: <strong>${user?.email || 'unknown'}</strong></p>
       <p>NavAI will stop at $${MONTHLY_LIMIT_USD}. Review usage or raise the limit in <code>lib/costTracker.js</code>.</p>`]
    ).catch(() => {});
  }
}

// Call before processing a query — returns { ok, cost }
export function checkBudget() {
  resetIfNewMonth();
  if (state.totalCost >= MONTHLY_LIMIT_USD) {
    return { ok: false, spent: state.totalCost };
  }
  return { ok: true, spent: state.totalCost };
}

// Send hard-limit email once
export async function sendLimitEmail(user) {
  if (state.limitSent) return;
  state.limitSent = true;
  await sendAlertEmail(
    '🚫 NavAI — Monthly Limit Reached ($300)',
    [`<p>Monthly AI spend has hit the <strong>$${MONTHLY_LIMIT_USD} limit</strong>. NavAI queries are now blocked for the rest of this month.</p>
     <p>Total spend: <strong>$${state.totalCost.toFixed(2)}</strong> across <strong>${state.queryCount} queries</strong>.</p>
     <p>Last user who triggered the limit: <strong>${user?.email || 'unknown'}</strong></p>
     <p>To raise the limit, update <code>MONTHLY_LIMIT_USD</code> in <code>lib/costTracker.js</code> and redeploy.</p>`]
  ).catch(() => {});
}

export function getStats() {
  resetIfNewMonth();
  return { totalCost: state.totalCost, queryCount: state.queryCount, month: state.month };
}
