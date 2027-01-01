// QA analyst (scripts/navai-qa-lib.mjs): sources, code checks, judge parsing, scores, ₹ cost, clustering. Offline.
import { SEEDS, simulateConversations, replayConversations, feedbackConversations, interleave, codeChecks, parseJudge, turnScore, usd, serverUsd, clusters, pathOf, ROLES, judgePrompt, istDay, JUDGE_SYSTEM, turnFits } from './navai-qa-lib.mjs';
let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name} ${x ? `:: ${String(x).slice(0, 300)}` : ''}`); } };

// sources
const sim = simulateConversations(300);
ok(sim.length === 300 && new Set(sim.map(c => c.id)).size === 300, '1a 300 simulated conversations, unique ids');
ok(JSON.stringify(simulateConversations(300)) === JSON.stringify(sim), '1b deterministic (same 300 every run)');
ok(sim.some(c => c.turns.length >= 3) && sim.every(c => c.turns.length >= 1 && c.turns.length <= 4), '1c 1–4 turns, multi-turn present');
ok(sim.filter(c => c.lang === 'hi').length > 60 && sim.filter(c => c.role === 'restricted').length > 50, '1d Hinglish and restricted-user conversations', `${sim.filter(c => c.lang === 'hi').length}/${sim.filter(c => c.role === 'restricted').length}`);
ok(sim.some(c => c.expectRefusal) && sim.filter(c => c.expectRefusal).every(c => c.role === 'restricted'), '1e restricted + blocked topic → refusal expected');
ok(SEEDS.some(s => /top 20 products in loss/.test(s.turns[0])) && SEEDS.some(s => /cozy pillow/.test(s.turns[0])), '1f seeds: the top-20 chat and the cozy loop');
const rows = [
  { timestamp: '2026-12-24T10:00:00Z', jsonPayload: { question: 'D2C sales yesterday', phone: 'xx11' } },
  { timestamp: '2026-12-24T10:03:00Z', jsonPayload: { question: 'amazon?', phone: 'xx11' } },
  { timestamp: '2026-12-24T10:30:00Z', jsonPayload: { question: 'PCP stock', phone: 'xx11' } },
  { timestamp: '2026-12-24T10:31:00Z', jsonPayload: { question: 'kal ki sales kitni thi', phone: 'xx22' } },
  { timestamp: '2026-12-25T10:00:00Z', jsonPayload: { question: 'D2C sales yesterday', phone: 'xx11' } },
  { timestamp: '2026-12-25T10:01:00Z', jsonPayload: { question: 'amazon?', phone: 'xx11' } },
  { timestamp: '2026-12-25T11:00:00Z', jsonPayload: { question: 'reset', phone: 'xx11' } },
];
const rep = replayConversations(rows);
ok(rep.length === 3 && rep[0].turns.join('|') === 'D2C sales yesterday|amazon?', '2a replay: same phone ≤ 10 min = one conversation; repeats de-duplicated; "reset" dropped', JSON.stringify(rep.map(r => r.turns)));
ok(rep.find(r => /kal ki/.test(r.turns[0]))?.lang === 'hi', '2b Hinglish detected');
const fb = feedbackConversations([{ jsonPayload: { target: 'navai_feedback', rating: 'down', q: 'why cm2 fell' } }, { jsonPayload: { target: 'navai_feedback', rating: 'up', q: 'x' } }, { jsonPayload: { target: 'navai_missed', reason: 'cant_answer', q: 'stock of abc' } }]);
ok(fb.length === 2 && fb[0].source === 'feedback' && fb[1].source === 'missed', '2c 👎 + missed lines, 👍 ignored');
ok(interleave([1, 2, 3], ['a'], ['x', 'y']).join('') === '1ax2y3', '2d round robin');

// code checks
const A = (text, o = {}) => ({ status: 200, text, ms: 2000, ...o });
const adm = { role: 'admin', prior: [], expectRefusal: false };
ok(codeChecks(A(''), adm).includes('error') && codeChecks({ status: 500, text: 'x', ms: 1 }, adm).includes('error'), '3a empty / 500 → error');
ok(codeChecks(A('Did you mean: function sub() { … }'), adm).includes('internal_text') && codeChecks(A('Net ₹NaN'), adm).includes('internal_text'), '3b function text / NaN → internal_text');
ok(codeChecks(A("You don't have access to P&L on the dashboard."), adm).includes('wrong_refusal'), '3c admin refused → wrong_refusal');
const res = { role: 'restricted', prior: [], expectRefusal: true };
ok(codeChecks(A('**CM2 ₹1.2 Cr (12.5%)** · D2C · Nov'), res).includes('perm_leak'), '3d restricted + CM2 number → perm_leak');
ok(!codeChecks(A("You don't have access to P&L → Channel-wise P&L on the dashboard."), res).length, '3e restricted refusal → clean');
ok(codeChecks(A('ASP and GM% are not available per product.'), adm).includes('false_unavailable'), '3f false "not available"');
ok(codeChecks(A('**−22,878%** — 16, the largest of 20.\n| x |'), adm).includes('bad_headline') && codeChecks(A('**n/a** — 6, the largest of 3.'), adm).includes('bad_headline'), '3g live bad headlines');
ok(!codeChecks(A('**₹1.2 Cr D2C gross revenue** · 30 Dec 2026'), adm).length, '3h a normal headline → no tags');
ok(codeChecks(A('x', { ms: 95e3 }), adm).includes('slow_90s') && codeChecks(A('x', { ms: 50e3 }), adm).includes('slow_45s'), '3i slow');
ok(codeChecks(A('Which one did you mean? Reply with a number or a name:\n1. A'), adm).includes('asked_back'), '3j asked back (info tag)');

// judge + score
ok(parseJudge('```json\n{"score": 72, "tags": ["wrong_period", "bogus"], "root_cause": "used last month"}\n```')?.tags.join() === 'wrong_period', '4a judge JSON parsed, unknown tags dropped');
ok(parseJudge('not json') === null && parseJudge('{"score":"x"}') === null, '4b bad judge reply → null');
ok(turnScore({ score: 90 }, ['perm_leak']) === 0 && turnScore({ score: 90 }, ['internal_text']) === 40 && turnScore({ score: 90 }, []) === 90 && turnScore(null, ['error']) === 0 && turnScore({ score: 95 }, ['slow_90s']) === 70, '4c score capped by code findings');

// cost
ok(Math.abs(usd('claude-sonnet-4-6', { input: 1e6, output: 1e5 }) - 4.5) < 1e-9, '5a Sonnet 4.6 $3 / $15');
ok(Math.abs(usd('claude-haiku-5-5', { input_tokens: 2000, output_tokens: 100 }) - 0.00025) < 1e-9, '5b Haiku 5.5 $0.10 / $0.50');
ok(Math.abs(serverUsd({ 'claude-opus-4-7': { input: 1000, output: 1000, cache_read: 10000, cache_write: 0 } }) - (0.005 + 0.025 + 0.005)) < 1e-9, '5c /chat debugUsage summed (cache read 0.1×)');

// clusters / path
const r = (score, codeTags, tags, path, rc = '') => ({ score, codeTags, judge: { score, tags, root_cause: rc }, path });
const cl = clusters([r(30, ['false_unavailable'], ['lost_list'], 'agent', 'said asp unavailable'), r(40, ['false_unavailable'], [], 'agent', 'said asp unavailable'), r(50, [], ['wrong_period'], 'lane'), r(90, [], [], 'lane')]);
ok(cl.length === 2 && cl[0].key === 'false_unavailable · agent' && cl[0].n === 2 && cl[0].causes[0][1] === 2, '6a failures grouped by main cause + path; passing turns left out', JSON.stringify(cl.map(c => c.key)));
ok(pathOf({ status: 200, model: 'claude-sonnet-4-6' }) === 'agent' && pathOf({ status: 200, fast: true }) === 'lane' && pathOf({ status: 200, denied: true }) === 'refusal' && pathOf({ status: 500 }) === 'error', '6b answer path');
ok(ROLES.restricted.isAdmin === false && ROLES.restricted.tabs.includes('inventory') && !ROLES.restricted.tabs.some(t => /pnl|ads|logistics/.test(t)), '6c restricted = Sales + Inventory only');

// question bank
const fsx = await import('node:fs');
const bank = JSON.parse(fsx.readFileSync(new URL('./navai-qa-bank.json', import.meta.url), 'utf8'));
ok(bank.length >= 20 && bank.every(c => c.id && c.turns.length && ['admin', 'restricted'].includes(c.role)) && !bank.some(c => c.turns.some(q => /\[(?:id|phone|email)\]|@|\b\d{10}\b/.test(q))), '7a question bank from QA failures: masked, no placeholders / contacts', bank.length);
ok(/navai-qa-bank\.json/.test(fsx.readFileSync(new URL('./navai-qa.mjs', import.meta.url), 'utf8')), '7b the runner replays the bank with --simulate / --bank');
// 8. the judge knows the day the question was asked (1 Jan run: "last month" = Dec, not a wrong period)
ok(istDay('2027-01-01T14:14:38.021Z') === '2027-01-01' && istDay('2026-12-31T19:00:00Z') === '2027-01-01' && istDay('bad') === '', '8a istDay = IST calendar day');
ok(/^Asked on: 2027-01-01\nRole: admin/.test(judgePrompt({ role: 'admin', prior: [], question: 'cozy pillow cm2 last month', text: 'x', codeTags: [], askedOn: '2027-01-01' })), '8b judge prompt starts with Asked on');
ok(/^Role: admin/.test(judgePrompt({ role: 'admin', prior: [], question: 'q', text: 'x', codeTags: [] })), '8c no date given → prompt unchanged');
ok(/"last month" = the calendar month before that day/.test(JUDGE_SYSTEM) && /on the 1st of a month/.test(JUDGE_SYSTEM), '8d rubric: periods judged against Asked on');
const runner = fsx.readFileSync(new URL('./navai-qa.mjs', import.meta.url), 'utf8');
ok((runner.match(/askedOn: ASKED_ON/g) || []).length === 2 && /istDay\(REJ\?\.at \|\| Date\.now\(\)\)/.test(runner), '8e new runs + --rejudge pass the asked-on day (rejudge = the saved run\'s day)');
// 9. ₹ cap checked before every turn, counting turns still running (1 Jan run overshot ₹300 by ₹17)
ok(turnFits(2.0, 0.1, 0, 3.6) && !turnFits(3.55, 0.1, 0, 3.6) && !turnFits(3.2, 0.1, 4, 3.6) && turnFits(3.0, 0.1, 5, 3.6), '9a a turn starts only if it + every running turn fit');
ok(/if \(!turnFits\(spentUsd, dearestTurnUsd\(\), inFlight, capUsd\)\) \{ stopped = /.test(runner) && /inFlight\+\+/.test(runner) && /finally \{ inFlight--; \}/.test(runner), '9b the runner checks before each turn and counts running turns');
console.log(bad ? `\ntest-navai-qa: ${bad} of ${n} FAILED` : `\ntest-navai-qa: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
