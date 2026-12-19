import { sendAlertEmail } from './mailer.js';

// Pricing per million tokens (USD)
const PRICING = {
  'claude-sonnet-4-6': { input: 3,  output: 15 },
  'claude-opus-4-7':   { input: 15, output: 75 },
  'claude-haiku-5-5':  { input: 0.1, output: 0.5 }, // fast-lane router (NAVAI_ROUTER=haiku) only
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
// Cached prompt tokens: reading costs 0.1x the input price, writing 1.25x (5-minute cache).
export function calcCost(model, inputTokens, outputTokens, cacheRead = 0, cacheWrite = 0) {
  const p = PRICING[model] || PRICING['claude-sonnet-4-6'];
  return (inputTokens / 1_000_000) * p.input + (outputTokens / 1_000_000) * p.output + (cacheRead / 1_000_000) * p.input * 0.1 + (cacheWrite / 1_000_000) * p.input * 1.25;
}

// Call after every successful /chat response
export async function trackUsage({ model, inputTokens, outputTokens, cacheRead = 0, cacheWrite = 0, user }) {
  resetIfNewMonth();

  const cost = calcCost(model, inputTokens, outputTokens, cacheRead, cacheWrite);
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
