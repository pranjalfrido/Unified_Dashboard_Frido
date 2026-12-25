// scripts/navai-scorecard.mjs (analyst framework D4, 25 Dec 2026): the grading helpers, offline with fixture answers.
import { readFileSync } from 'fs';
import { headlineNumber, sameNumber, gradeTurn, consistency, summarize, pickTurns, parseCsv, summaryLine } from './navai-scorecard.mjs';
import { CSV } from './navai-bank/build-bank.mjs';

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

if (fails.length) { console.error(`\n${fails.length} FAILED:\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-scorecard: ${n} checks passed`);
