// Golden: a metric-only follow-up switches the metric (26 Dec 2026, wrong-number fix). "D2C revenue last month" → "and DRR?"
// once answered gross revenue again. Checks the parse, the merged lane question, the lane answer's headline (fixture snapshot
// ed8304e6, 15 Dec) and the clash guard. No network.
//   node scripts/test-followup-metric.mjs
import { parseIntent, laneQuestion } from '../lib/intent.js';
import { fastAnswer, followUpMetricClash, laneMetricOf } from '../lib/fastLane.js';
import { buildSnapshot } from '../lib/snapshot.js';
import { readFiles } from './build-navai-snapshot.mjs';
import { routeOf } from './navai-bank/route.mjs';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-15T06:00:00Z');
const snap = buildSnapshot(readFiles({ rev: 'ed8304e6' }));

const PRIOR = 'D2C revenue last month';
const GOLDEN = [
  // follow-up, metric, lane metric, headline must match, must NOT match
  ['and DRR?', 'drr', 'drr', /\/ day/, /^\*\*₹[\d.,]+ (?:Cr|L)\*\* · Gross/],
  ['and orders?', 'orders', 'orders', /orders/i, /\/ day/],
  ['and AOV?', 'aov', 'aov', /AOV|average order value/i, /\/ day/],
  ['aur net revenue?', 'net_revenue', 'net_revenue', /net revenue/i, /\/ day/],
];
const priorAns = fastAnswer(snap, laneQuestion(parseIntent('D2C gross revenue last month', { now })) || 'D2C gross revenue from 2026-11-01 to 2026-11-30', { now });
for (const [q, metric, laneMetric, want, notWant] of GOLDEN) {
  const i = parseIntent(q, { now, history: [PRIOR] });
  ok(i.followUp && i.metrics.length === 1 && i.metrics[0] === metric, `${q}: metric ${metric} (got ${i.metrics})`);
  ok(i.channel === 'd2c' && i.period?.start === '2026-11-01' && i.period?.end === '2026-11-30', `${q}: keeps D2C + last month`);
  const lq = laneQuestion(i);
  ok(lq && laneMetricOf(lq) === laneMetric, `${q}: lane question names ${laneMetric} (${lq})`);
  ok(!followUpMetricClash(q, lq), `${q}: no clash`);
  const a = fastAnswer(snap, lq, { now });
  const head = String(a?.text || '').split('\n')[0];
  ok(a?.text && want.test(head) && !notWant.test(head), `${q}: headline is ${metric}: ${head}`);
  ok(a?.text !== priorAns?.text, `${q}: not the previous answer repeated`);
  ok(routeOf(q, { prior: PRIOR, now }).route === `fast:${laneMetric}:d2c`, `${q}: route fast:${laneMetric}:d2c (${routeOf(q, { prior: PRIOR, now }).route})`);
}
// other channels / priors
{ const i = parseIntent('and DRR?', { now, history: ['Amazon orders this month'] }); ok(i.metrics[0] === 'drr' && i.channel === 'amazon', 'Amazon orders → and DRR? = Amazon DRR'); }
{ const i = parseIntent('aur drr?', { now, history: ['D2C revenue last month'] }); ok(i.metrics[0] === 'drr', 'Hinglish "aur drr?"'); }
{ const i = parseIntent('and run rate?', { now, history: ['D2C revenue last month'] }); ok(i.metrics[0] === 'drr', '"and run rate?" = DRR'); }
// the guard: a merged question carrying another metric never answers
ok(followUpMetricClash('and DRR?', 'D2C gross revenue from 2026-11-01 to 2026-11-30')?.asked === 'drr', 'clash: DRR asked, revenue merged');
ok(followUpMetricClash('aur amazon?', 'Amazon gross revenue from 2026-11-01 to 2026-11-30') === null, 'no metric in the follow-up = no clash');
ok(followUpMetricClash('and orders?', 'D2C orders from 2026-11-01 to 2026-11-30') === null, 'same metric = no clash');
// a fresh question with DRR still works and other metric-only follow-ups are unchanged
ok(routeOf('What is our DRR this month?', { now }).route === 'fast:drr:all', 'plain DRR question');
// the logistics snapshot is month-to-date only, with no per-courier NDR (25 Dec), so the switch is checked on delivered % MTD;
// NDR for a courier last month switches metric too, but is read live (agent), never answered as RTO
ok(routeOf('and delivered %?', { prior: 'RTO % for Bluedart this month', now }).route === 'fast:delivered_pct:courier:bluedart', 'courier follow-up delivered %');
ok(routeOf('and NDR?', { prior: 'RTO % for Bluedart last month', now }).route === 'agent', 'courier follow-up NDR last month → agent, not RTO');

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-followup-metric: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-followup-metric: all ${n} passed`);
