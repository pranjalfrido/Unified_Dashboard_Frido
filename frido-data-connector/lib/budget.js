// Time budget per question (Phase 2 step 1, decision D9, 20 Dec 2026): 60 s soft, 90 s hard, at most 4 tool steps.
//   soft  no new tool calls after it: the next model call writes the answer from what it has and says what is missing
//   hard  nothing waits past it: the best answer so far is returned, marked partial; never an empty answer
// Settings: NAVAI_BUDGET_SOFT_S, NAVAI_BUDGET_HARD_S, NAVAI_STEPS (env, so the canary can tune them without a code change).
//
//   budgetFrom(env, now)   → { start, soft, hard, steps, elapsed(), left(), pastSoft(), pastHard(), checksLeft() }
//   withDeadline(p, ms)    → p's value, or TIMED_OUT when ms passes first (p keeps running; its result is ignored)
//   partialAnswer({ lastTable, missing, ms }) the answer returned at the hard limit
// Pure; unit-tested in scripts/test-budget.mjs.

export const TIMED_OUT = Symbol('timed_out');

const num = (v, d) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : d; };

export function budgetFrom(env = process.env, now = Date.now()) {
  const soft = num(env.NAVAI_BUDGET_SOFT_S, 60) * 1000;
  const hard = Math.max(num(env.NAVAI_BUDGET_HARD_S, 90) * 1000, soft + 5000);
  const steps = Math.round(num(env.NAVAI_STEPS, 4));
  const start = now;
  const elapsed = () => Date.now() - start;
  return {
    start, soft, hard, steps,
    elapsed,
    left: () => hard - elapsed(),
    pastSoft: () => elapsed() >= soft,
    pastHard: () => elapsed() >= hard,
    // the number-check rewrite (another model call, 5–15 s) only while it can still finish before the soft limit;
    // the Opus retry only in the first 40 s (plan P2.8)
    rewriteOk: (reserveMs = 15000) => elapsed() + reserveMs < soft,
    opusRetryOk: () => elapsed() < 40000,
  };
}

export async function withDeadline(promise, ms) {
  if (!(ms > 0)) { Promise.resolve(promise).catch(() => {}); return TIMED_OUT; }
  let timer;
  const t = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), ms); if (timer.unref) timer.unref(); });
  try {
    return await Promise.race([Promise.resolve(promise), t]);
  } finally {
    clearTimeout(timer);
    Promise.resolve(promise).catch(() => {}); // a late failure is not an unhandled rejection
  }
}

export function partialAnswer({ draft = '', lastTable = '', missing = [], seconds = 90 } = {}) {
  const head = `**Partial answer** — the ${seconds} s time limit was reached before the full answer was ready.`;
  const miss = missing.length ? `Not finished: ${[...new Set(missing)].join('; ')}.` : '';
  const ask = 'Ask again with a narrower question (one channel, one period) for the complete answer.';
  if (draft) return [head, '', draft, '', miss, ask].filter((x, i, a) => x || (i && a[i - 1])).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (lastTable) return [head, '', 'This is the last result computed from the data:', '', lastTable, '', miss, ask].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return [head, '', miss || 'No data came back in time.', ask].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
