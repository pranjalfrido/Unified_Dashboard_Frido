// scripts/navai-scorecard.mjs (analyst framework D4, 25 Dec 2026): the grading helpers, offline with fixture answers.
import { readFileSync } from 'fs';
import { headlineNumber, sameNumber, gradeTurn, consistency, summarize, pickTurns, parseCsv, summaryLine, pickMode, estimateCost, perTurnFrom, actualCost, isLaneRow, DEFAULT_COST_USD, stopReason, OUTAGE_TEXT } from './navai-scorecard.mjs';
import { routeOf } from './navai-bank/route.mjs';
import { collectUsage, trackUsage, calcCost } from '../lib/costTracker.js';
import { CSV } from './navai-bank/build-bank.mjs';
import { genericCauses, noGenericCauses } from './navai-answer-checks.mjs';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// headline numbers in the answer formats NavAI uses
const H = s => headlineNumber(s);
ok(H('**₹30.52 Cr** · Gross revenue · D2C · Oct 2026')?.v === 30.52e7 && H('**₹30.52 Cr**').kind === 'inr', '₹ Cr');
ok(H('**₹73.45 L** · Gross revenue')?.v === 73.45e5, '₹ L');
ok(H('**4.36%** · RTO % · forward')?.kind === 'pct' && H('**4.36%**').v === 4.36, '%');
ok(H('**2.41x** · ROAS')?.kind === 'x', 'x');
ok(H('**1,66,338** orders')?.v === 166338 && H('**1,66,338** orders').kind === 'count', 'Indian grouping count');
ok(H('_as of 15 Dec_\n**−₹1.2 L** CM2')?.v === -1.2e5, 'negative, after an italic line');
ok(H('**Bluedart · 2026-12-01 to 2026-12-14 (forward shipments)**\n| Shipments | 68,778 |')?.v !== 2026, 'dates are not numbers');
ok(H('No number here') === null, 'no number → null');
ok(sameNumber(H('**₹30.52 Cr**'), H('₹30.5 Cr total')) && !sameNumber(H('**₹30.52 Cr**'), H('**₹28.10 Cr**')), 'same within 1%, not beyond');
ok(!sameNumber(H('**4.36%**'), H('**4.36x**')), 'different kinds never equal');

// one turn
const row = { qid: 'Q001', area: 'sales', expected_route: 'fast' };
const good = { status: 'answered', lane: 'lane', ms: 900, answer: '**₹30.52 Cr** · Gross revenue · D2C' };
let g = gradeTurn(row, good, { fileNum: H('₹30.52 Cr') });
ok(!g.failed.length && g.checks.files === true, 'good lane answer passes, matches the files');
g = gradeTurn(row, { ...good, lane: 'agent' });
ok(g.failed.includes('route'), 'a code-lane question answered by the agent fails route');
g = gradeTurn(row, { ...good, ms: 25000 });
ok(g.failed.includes('speed'), 'slow fails speed');
g = gradeTurn(row, { status: 'failed', lane: 'error', ms: 500, answer: null, messages: [{ text: "Sorry, I couldn't answer that." }] });
ok(g.failed.includes('answered'), 'failed answer');
g = gradeTurn(row, good, { fileNum: H('₹28.00 Cr') });
ok(g.failed.includes('files'), 'number differs from the dashboard files');
g = gradeTurn({ ...row, expected_route: 'agent' }, { ...good, lane: 'agent' });
ok(!g.failed.includes('route'), 'agent questions may be answered by the agent');

// consistency + summary + new failures vs the previous run
const t = (qid, phrasing, ans, extra = {}) => ({ qid, area: 'sales', phrasing, q: phrasing, ms: 1000, ...gradeTurn(row, { ...good, answer: ans }), ...extra });
const run = [t('Q001', 'en', '**₹30.52 Cr**'), t('Q001', 'hinglish', '**₹30.52 Cr**'), t('Q002', 'en', '**₹10 Cr**'), t('Q002', 'short', '**₹12 Cr**'), t('Q003', 'en', '**5%**', { ms: 30000, failed: ['speed'] })];
ok(consistency(run.filter(x => x.qid === 'Q001')) && !consistency(run.filter(x => x.qid === 'Q002')), 'consistency per question');
const s = summarize(run, { failedQuestions: ['Q003', 'Q004'] });
ok(s.questions === 3 && s.questionPass === 1 && s.failedQuestions.join() === 'Q002,Q003', 'summary counts');
ok(s.newFailures.join() === 'Q002' && s.fixed.length === 0, 'new failures vs the previous run');
ok(s.slow.length === 1 && s.slow[0].qid === 'Q003', 'slow list');
ok(s.failuresByCheck.consistent === 2 && /questions 1\/3/.test(summaryLine(s, 'T', 'host')), 'failures by check + summary line');

// the bank and turn picking
const bank = parseCsv(CSV);
ok(bank.length === 1000 && bank[0].qid === 'Q001' && bank.find(r => r.phrasing === 'followup').prior, 'bank parses (1000 rows, priors kept)');
const lanes = pickTurns(bank);
const agentQ = bank.find(r => r.expected_route === 'agent').qid;
ok(lanes.filter(r => r.qid === agentQ).map(r => r.phrasing).sort().join() === 'en,short' && lanes.filter(r => r.qid === 'Q001').length === 5, 'lanes mode: 5 phrasings for code lanes, en + short for agent questions');
ok(new Set(pickTurns(bank, { limit: 3 }).map(r => r.qid)).size === 3 && pickTurns(bank, { phrasings: 'en' }).length === 200, 'limit / en-only');
ok(readFileSync(new URL('./navai-scorecard.mjs', import.meta.url), 'utf8').includes("'x-api-key': key") && !/console\.log\([^)]*key\b/.test(readFileSync(new URL('./navai-scorecard.mjs', import.meta.url), 'utf8')), 'the key is sent, never printed');

// modes (26 Dec 2026): nightly = every code-lane turn + 30 sampled agent questions (en); weekly = the full bank
{
  const night = pickMode(bank, { mode: 'nightly', day: '2026-12-26' });
  const laneRows = bank.filter(isLaneRow);
  const agentRows = night.filter(r => !isLaneRow(r));
  ok(laneRows.every(r => night.includes(r)), 'nightly: every code-lane turn');
  ok(agentRows.length === 30 && new Set(agentRows.map(r => r.qid)).size === 30 && agentRows.every(r => r.phrasing === 'en'), `nightly: 30 agent questions, en only (${agentRows.length})`);
  const again = pickMode(bank, { mode: 'nightly', day: '2026-12-26' }).filter(r => !isLaneRow(r)).map(r => r.qid).join();
  const other = pickMode(bank, { mode: 'nightly', day: '2026-12-27' }).filter(r => !isLaneRow(r)).map(r => r.qid).join();
  ok(again === agentRows.map(r => r.qid).join() && other !== again, 'nightly sample: stable within a day, changes the next day');
  ok(pickMode(bank, { mode: 'nightly', sample: 5, day: 'x' }).filter(r => !isLaneRow(r)).length === 5, '--sample');
  ok(pickMode(bank, { mode: 'weekly' }).length === 1000, 'weekly: the full bank');
  let threw = false; try { pickMode(bank, { mode: 'hourly' }); } catch { threw = true; }
  ok(threw, 'unknown mode throws');
}
// cost estimate + actual
{
  const turns = [{ expected_route: 'fast' }, { expected_route: 'agent' }, { expected_route: 'fast', prior: 'x' }, { expected_route: 'agent', prior: 'y' }];
  const e = estimateCost(turns, { perTurn: { lane: 0.001, agent: 0.1 }, inrPerUsd: 100, priorIsLane: p => p === 'x' });
  ok(e.laneAsks === 3 && e.agentAsks === 3 && e.usd === 0.3 && e.inr === 30, `estimate counts priors (${JSON.stringify(e)})`);
  const d = perTurnFrom([]);
  ok(d.lane === DEFAULT_COST_USD.lane && d.agent === DEFAULT_COST_USD.agent && !d.measured, 'no usage → default per-turn figures');
  const m = perTurnFrom(Array.from({ length: 6 }, (_, i) => ({ lane: 'agent', usage: { usd: 0.05 + i * 0.01 } })));
  ok(Math.abs(m.agent - 0.075) < 1e-9 && m.lane === DEFAULT_COST_USD.lane && m.measured, 'measured agent average');
  const a = actualCost([{ input: 100, output: 10, cacheRead: 1000, cacheWrite: 0, usd: 0.5, calls: 2 }, null, { input: 1, output: 1, cacheRead: 0, cacheWrite: 5, usd: 0.25, calls: 1 }], 88);
  ok(a.input === 101 && a.output === 11 && a.calls === 3 && a.usd === 0.75 && a.inr === 66 && a.withUsage === 2, `actual cost sums usage (${JSON.stringify(a)})`);
}
// per-request usage collector (lib/costTracker.js)
{
  const { result, usage } = await collectUsage(async () => {
    await trackUsage({ model: 'claude-sonnet-4-6', inputTokens: 1000, outputTokens: 100 });
    await new Promise(r => setTimeout(r, 5));
    await trackUsage({ model: 'claude-haiku-5-5', inputTokens: 500, outputTokens: 50, cacheRead: 200 });
    return 'done';
  });
  const want = calcCost('claude-sonnet-4-6', 1000, 100) + calcCost('claude-haiku-5-5', 500, 50, 200);
  ok(result === 'done' && usage.input === 1500 && usage.output === 150 && usage.cacheRead === 200 && usage.calls === 2 && Math.abs(usage.usd - want) < 1e-6, `collectUsage adds up calls across awaits (${JSON.stringify(usage)})`);
  const [x, y] = await Promise.all([collectUsage(() => trackUsage({ model: 'claude-sonnet-4-6', inputTokens: 10, outputTokens: 0 })), collectUsage(() => trackUsage({ model: 'claude-sonnet-4-6', inputTokens: 20, outputTokens: 0 }))]);
  ok(x.usage.input === 10 && y.usage.input === 20, 'parallel requests keep their own usage');
  await trackUsage({ model: 'claude-sonnet-4-6', inputTokens: 1, outputTokens: 0 });   // outside: no collector, no error
  ok(true, 'trackUsage outside a collector still works');
}

// 26 Dec canary run: names and dates are not headlines; continuations count as answered
ok(H('*D2C ROAS last month: 2.41x*')?.v === 2.41, 'D2C is not the number 2');
ok(H('**₹32.33 Cr · Gross revenue · D2C · Nov 2026 (1–30)**')?.v === 32.33e7, 'year and (1–30) skipped');
ok(H('*Posture Corrector Pro · Amazon CM2 · Nov 2026: ₹4.2 L*')?.v === 4.2e5, 'CM2 / 2026 skipped');
ok(H('*Myntra ASP 19 Dec – 25 Dec: ₹812*')?.v === 812, 'day-month dates skipped');
ok(H('*Order #MF0224230118 · Delivered 22 Dec*') === null, 'an order id is not a headline number');
ok(H('**Shipments: 1,14,297**')?.v === 114297 && H('FY26 D2C gross ₹350 Cr')?.v === 350e7, 'Indian grouping kept; FY26 skipped');
{ const g = gradeTurn({ expected_route: 'fast' }, { status: 'layout_more', lane: null, ms: 300, messages: [{ text: '11. Product K — ₹1.2 L\n12. Product L — ₹1.1 L' }] });
  ok(g.checks.answered && g.checks.route && !g.failed.length, `a "more" continuation counts as answered (${g.failed})`); }
{ const g = gradeTurn({ expected_route: 'fast' }, { status: 'rate_limited', lane: null, ms: 100, messages: [{ text: "You've reached 2000 questions this hour. Try again in 12 min." }] });
  ok(!g.checks.answered, 'rate_limited is never answered'); }
const SRC = readFileSync(new URL('./navai-scorecard.mjs', import.meta.url), 'utf8');
ok(/a\?\.text && a\.ok !== false/.test(SRC), 'files check uses the lane answer text (fastAnswer has no ok field)');
ok(/again in \(\\d\+\) min/.test(SRC) && /max-wait-min/.test(SRC), 'rate-limited asks wait and retry (bounded)');

// 25 Dec run 2: real spend must stop the run at --max-inr; a provider outage (no credit) stops it after 5 failures in a row
ok(stopReason({ spentUsd: 6.9, maxInr: 600, inrPerUsd: 88 }) && /max-inr 600/.test(stopReason({ spentUsd: 6.9, maxInr: '600', inrPerUsd: 88 })), 'spend at the cap stops the run');
ok(stopReason({ spentUsd: 6.7, maxInr: 600, inrPerUsd: 88 }) === null, 'spend under the cap keeps going');
ok(stopReason({ spentUsd: 99, maxInr: null }) === null, 'no cap → no spend stop');
ok(/outage/.test(stopReason({ outageStreak: 5 }) || '') && stopReason({ outageStreak: 4 }) === null, '5 outage replies in a row stop the run, 4 do not');
ok(OUTAGE_TEXT.test("NavAI couldn't answer that right now. Please try again in a minute.") && !OUTAGE_TEXT.test('₹32.33 Cr'), 'outage text matches the connector reply');
ok(/stopReason\(\{ spentUsd, maxInr: arg\('max-inr'\)/.test(SRC) && /break; \}/.test(SRC), 'the run loop checks the stop rule after every turn');
// logistics snapshot = month-to-date only; per courier only shipments / delivered / RTO / FASR
{ const now = new Date('2026-12-25T10:00:00Z'), R = q => routeOf(q, { now }).route;
  ok(/^fast:rto_pct/.test(R('What is overall RTO % this month?')), 'RTO % MTD → fast');
  ok(R('What is overall RTO % last month?') === 'agent', 'RTO % last month → agent (not in the logistics snapshot)');
  ok(R('What is Bluedart shipments last 7 days?') === 'agent', 'courier shipments 7d → agent');
  ok(/^fast:delivered_pct:courier/.test(R('What is Bluedart delivered % this month?')), 'courier delivered % MTD → fast');
  ok(R('What is Delhivery ship to delivery days this month?') === 'agent', 'courier S2D → agent (not in the courier table)');
  const rows = CSV.split('\n').filter(l => /^Q\d+,logistics,/.test(l) && /,en,/.test(l));
  ok(rows.length > 10 && rows.filter(l => /last month|last 7|yesterday/i.test(l) && /,fast,/.test(l) && !/why|kyu/i.test(l)).length === 0, 'bank: no logistics fast expectation outside month-to-date'); }

// 26 Dec 2026 grader fixes: a count that only describes the answer is never the headline; "can't tell from the data" is honest
{ const h = t => headlineNumber(t);
  ok(h('*Purchase cost by vendor, Nov 2026: 6 products*') === null, 'grader: "6 products" is not a headline number');
  ok(h('*Insoles purchase cost, Nov 2026: ₹206/unit on average across 3 products bought*')?.v === 206, 'grader: the ₹/unit is the headline, not the product count');
  ok(h('*3 products matching knee: 48.1%*')?.kind === 'pct' && h('*3 products matching knee: 48.1%*').v === 48.1, 'grader: a leading product count is skipped');
  ok(h('*Xpressbees: 0 forward shipments* · 1–24 Dec 2026')?.v === 0, 'grader: "0 forward shipments" is a real headline (shipments are the value)');
  ok(h('*12,087 units* sold')?.v === 12087, 'grader: units are still a headline count');
  ok(h('*+2 more products*') === null && h('*8 couriers on the page*') === null, 'grader: "more" / "couriers" counts skipped'); }
{ const honest = "D2C revenue fell 4.6%, driven by volume. Can't tell from the data: whether courier issues or seasonal demand shifts played a part.";
  ok(noGenericCauses(honest), 'checks: a "can\'t tell from the data" sentence is not a generic cause');
  ok(!noGenericCauses('Revenue fell because of the festive season ending and competition from new brands.'), 'checks: a textbook cause is still flagged');
  ok(genericCauses("RTO rose. Courier issues at Delhivery were the main reason. The data does not show seasonal effects.").length === 1, 'checks: only the sentence that offers the cause is flagged'); }
if (fails.length) { console.error(`\n${fails.length} FAILED:\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-scorecard: ${n} checks passed`);
