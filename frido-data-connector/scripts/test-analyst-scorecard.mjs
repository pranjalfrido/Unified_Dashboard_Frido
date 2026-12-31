// scripts/navai-analyst-scorecard.mjs (track C, item 23): weekly analyst run (30 analyst questions + 100 understanding
// phrasings, hard ₹500 cap) and nightly code-lane run (no model). Offline: a mock fetch answers; no live URL is ever called.
import { readFileSync, writeFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadAnalystQuestions, loadUnderstandingSample, sampleUnderstanding, weekKey, planRun, capFor, costOfReply, capStop, gradeAnalyst, gradeLane, runScorecard, summarizeRun, summaryText, WEEKLY_CAP_INR, NIGHTLY_CAP_INR, ANALYST_COLUMNS, DEFAULT_TURN_USD } from './navai-analyst-scorecard.mjs';
import { parseCsv, isLaneRow } from './navai-scorecard.mjs';

let bad = 0; const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' -> ' + x : ''}`); if (!c) bad++; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.join(HERE, '..', '..', 'docs');
const BASE = 'http://scorecard.test';

// ── the 30 analyst questions ──
const csv = readFileSync(path.join(DOCS, 'navai_analyst_questions.csv'), 'utf8');
const analyst = loadAnalystQuestions(csv);
check('analyst questions: 30 rows, the required columns', analyst.length === 30 && ANALYST_COLUMNS.every(c => c in analyst[0]) && csv.split(/\r?\n/)[0] === ANALYST_COLUMNS.join(','));
const MUST = ['last 180 days best sales window of nasal strip atleast of 7 days', 'is slipper demand seasonal?', 'which channel grew fastest for insoles last quarter', 'why did Myntra slow in Nov', 'PCP Amazon pe peak week konsa tha'];
check('the five required questions are there, word for word', MUST.every(q => analyst.some(r => r.question === q)), MUST.filter(q => !analyst.some(r => r.question === q)).join(' | '));
const areas = new Set(analyst.map(r => r.area));
check('areas: sales, P&L, ads, returns, logistics, stock', ['sales', 'pnl', 'ads', 'returns', 'logistics', 'stock'].every(a => areas.has(a)));
check('English + Hinglish', analyst.some(r => r.language === 'en') && analyst.filter(r => r.language === 'hinglish').length >= 5);
check('ids unique; every row has expected_task, series_needed, tab_needed', new Set(analyst.map(r => r.id)).size === 30 && analyst.every(r => r.expected_task && r.series_needed && r.tab_needed));
check('tab_needed uses the dashboard tab names of the access rules', analyst.every(r => r.tab_needed.split('+').every(t => ['Sales', 'P&L', 'Product Cost', 'Ads', 'Sales (Return Analysis)', 'Logistics', 'Customer', 'Customer Support', 'Inventory'].includes(t.trim()))));
let threw = false; try { loadAnalystQuestions('id,question\nA1,x'); } catch { threw = true; }
check('a CSV without the columns is refused', threw);

// ── the understanding sample: optional ──
const dir = mkdtempSync(path.join(tmpdir(), 'navai-asc-'));
check('understanding sample absent → null (the weekly run skips it)', loadUnderstandingSample(path.join(dir, 'nope.csv')) === null && loadUnderstandingSample(null) === null);
const uFile = path.join(dir, 'navai_understanding_sample.csv');
writeFileSync(uFile, 'id,question,language\n' + Array.from({ length: 150 }, (_, i) => `U${String(i + 1).padStart(3, '0')},${i % 2 ? 'D2C sales kal kitni thi' : 'what was D2C gross revenue yesterday'} ${i},${i % 2 ? 'hinglish' : 'en'}`).join('\n') + '\n');
const und = loadUnderstandingSample(uFile);
check('understanding sample present → rows', und.length === 150 && und[0].id === 'U001');
const s1 = sampleUnderstanding(und, 100, '2026-W53'), s2 = sampleUnderstanding(und, 100, '2026-W53'), s3 = sampleUnderstanding(und, 100, '2027-W01');
check('100 sampled, distinct, stable within a week, different the next week', s1.length === 100 && new Set(s1.map(r => r.id)).size === 100 && s1.map(r => r.id).join() === s2.map(r => r.id).join() && s1.map(r => r.id).join() !== s3.map(r => r.id).join());
check('weekKey: ISO weeks (31 Dec 2026 → 2026-W53, 4 Jan 2027 → 2027-W01)', weekKey(new Date('2026-12-31T10:00:00Z')) === '2026-W53' && weekKey(new Date('2027-01-04T10:00:00Z')) === '2027-W01');
writeFileSync(path.join(dir, 'bad.csv'), 'qid,text\n1,x\n');
threw = false; try { loadUnderstandingSample(path.join(dir, 'bad.csv')); } catch { threw = true; }
check('an understanding file with the wrong columns is refused', threw);

// ── plans ──
const bank = parseCsv(readFileSync(path.join(DOCS, 'navai_question_bank.csv'), 'utf8'));
const weeklyNoU = planRun({ mode: 'weekly', analyst, understanding: null });
const weekly = planRun({ mode: 'weekly', analyst, understanding: und, seed: '2026-W53' });
check('weekly without the sample file: 30 analyst turns only', weeklyNoU.length === 30 && weeklyNoU.every(t => t.kind === 'analyst'));
check('weekly with the sample: 30 analyst + 100 understanding turns', weekly.length === 130 && weekly.filter(t => t.kind === 'understanding').length === 100);
const nightly = planRun({ mode: 'nightly', bank });
check('nightly: code-lane turns only (every phrasing), no analyst / understanding / agent rows', nightly.length === bank.filter(isLaneRow).length && nightly.length > 0 && nightly.every(t => t.kind === 'lane') && !nightly.some(t => t.expected_route === 'agent'));
threw = false; try { planRun({ mode: 'hourly' }); } catch { threw = true; }
check('unknown mode throws', threw);

// ── cap + cost ──
check('cap: weekly ₹500 hard (--max-inr lowers, never raises); nightly ₹25', capFor('weekly') === 500 && capFor('weekly', 900) === 500 && capFor('weekly', '200') === 200 && capFor('nightly') === NIGHTLY_CAP_INR && capFor('nightly', 1000) === NIGHTLY_CAP_INR && WEEKLY_CAP_INR === 500);
{
  const st = {};
  const a = costOfReply({ status: 'answered', usage: { usd: 0.4 } }, st);
  const b = costOfReply({ status: 'answered', monthlySpend: 10 }, st);
  const c = costOfReply({ status: 'answered', monthlySpend: 12.5 }, st);
  const d = costOfReply({ status: 'answered', usage: { input: 1e6, output: 0 } }, {});
  const e = costOfReply({ status: 'answered' }, {}, { fallbackUsd: 0.15 });
  check('cost: usage.usd first, then the monthlySpend delta, then tokens, then the default estimate', a.how === 'usage' && a.usd === 0.4 && b.how === 'estimate' && c.how === 'monthlySpend' && Math.abs(c.usd - 2.5) < 1e-9 && d.how === 'tokens' && d.usd === 3 && e.how === 'estimate' && e.usd === 0.15, JSON.stringify([a, b, c, d, e]));
  check('capStop: stops at the cap, and before a turn that would pass it', capStop({ spentUsd: 5.69, nextUsd: 0, capInr: 500, inrPerUsd: 88 }) && capStop({ spentUsd: 5, nextUsd: 1, capInr: 500, inrPerUsd: 88 }) && capStop({ spentUsd: 4, nextUsd: 1, capInr: 500, inrPerUsd: 88 }) === null);
}

// ── mock connector ──
function mockFetch(reply) {
  const calls = [];
  const fn = async (url, opts) => {
    if (!String(url).startsWith(BASE + '/')) throw new Error(`test called a non-mock URL: ${url}`);
    const body = JSON.parse(opts.body);
    calls.push({ url, body, headers: opts.headers });
    const j = body.text === 'reset' ? { status: 'reset', messages: [{ text: 'Chat cleared.' }] } : reply(body.text, calls.length);
    return { status: 200, json: async () => j };
  };
  fn.calls = calls;
  return fn;
}
const ANSWER = q => ({ status: 'answered', lane: 'agent', ms: 12000, answer: `**₹4.2 L** best window for ${q}: 12–18 Nov 2026, 7 days, 1,234 units`, messages: [{ text: `*Best 7-day window*: 12–18 Nov 2026 · 1,234 units` }] });

// weekly: every turn costs $1 (₹88) → stops after 5 turns (₹440; a 6th would make ₹528)
{
  const f = mockFetch(q => ({ ...ANSWER(q), usage: { usd: 1, calls: 2, input: 1000, output: 100 } }));
  const run = await runScorecard({ base: BASE, mode: 'weekly', turns: weekly, phone: '+910000000000', fetchImpl: f, capInr: capFor('weekly', 9999), inrPerUsd: 88 });
  check('weekly cap: the run stops before the spend passes ₹500 (5 turns × ₹88)', run.results.length === 5 && run.spentUsd * 88 <= 500 && /past the cap ₹500/.test(run.stopped || ''), `${run.results.length} turns, ₹${run.spentUsd * 88}, ${run.stopped}`);
  check('only the mock URL /whatsapp/preview was called, with phone and text', f.calls.every(c => c.url === `${BASE}/whatsapp/preview` && c.body.phone && c.body.text));
}
// weekly: costs reported only through monthlySpend
{
  let m = 0;
  const f = mockFetch(q => { m += 2; return { ...ANSWER(q), monthlySpend: 100 + m }; });
  const run = await runScorecard({ base: BASE, mode: 'weekly', turns: weekly, phone: '+910000000000', fetchImpl: f, inrPerUsd: 88 });
  check('weekly cap from monthlySpend deltas ($2 a turn): stops by ₹500', run.spentUsd * 88 <= 500 && run.results.length >= 2 && run.results.length <= 3 && run.results.slice(1).every(r => r.costFrom === 'monthlySpend'), `${run.results.length} turns, ₹${run.spentUsd * 88}`);
}
// weekly: connector reports nothing → the default estimate still bounds the run
{
  const f = mockFetch(q => ANSWER(q));
  const run = await runScorecard({ base: BASE, mode: 'weekly', turns: weekly, phone: '+910000000000', fetchImpl: f, inrPerUsd: 88 });
  const most = Math.floor(500 / (DEFAULT_TURN_USD.weekly * 88));
  check('weekly with no cost info: the default estimate caps the run too', run.results.length === Math.min(most, weekly.length) && run.spentUsd * 88 <= 500 && run.results.every(r => r.costFrom === 'estimate'), `${run.results.length} turns`);
  const s = summarizeRun(run.results, { mode: 'weekly', capInr: 500, spentUsd: run.spentUsd, inrPerUsd: 88, turnsPlanned: weekly.length, understandingNote: 'understanding sample: 100 of 150' });
  check('summary: pass counts per kind, spend vs cap, the line names the cap and the sample', s.byKind.analyst.turns === 30 && s.pass === run.results.length && /cap ₹500/.test(summaryText(s, 'T', 'host')) && /of 130 planned/.test(summaryText(s, 'T', 'host')) && /understanding sample: 100 of 150/.test(summaryText(s, 'T', 'host')));
}
// weekly within the cap: cheap answers → all 130 turns run
{
  const f = mockFetch(q => ({ ...ANSWER(q), usage: { usd: 0.02, calls: 1 } }));
  const run = await runScorecard({ base: BASE, mode: 'weekly', turns: weekly, phone: '+910000000000', fetchImpl: f, inrPerUsd: 88 });
  check('weekly under the cap: all 130 turns run, no stop', run.results.length === 130 && !run.stopped && run.spentUsd * 88 < 500);
}
// grading analyst replies
{
  const t = weekly[0];
  check('analyst grade: a grounded answer passes', !gradeAnalyst(t, ANSWER('x')).failed.length);
  check('analyst grade: a failed / refused / slow / number-less reply fails the right check',
    gradeAnalyst(t, { status: 'failed', ms: 100, messages: [{ text: "Sorry, I couldn't answer that." }] }).failed.includes('answered')
    && gradeAnalyst(t, { status: 'answered', ms: 100, answer: "You don't have access to the P&L tab. Ask your admin." }).failed.includes('allowed')
    && gradeAnalyst(t, { ...ANSWER('x'), ms: 90000 }).failed.includes('speed')
    && gradeAnalyst(t, { status: 'answered', ms: 100, answer: 'Demand looks steady across the year and there is nothing unusual to report about it at all, honestly, in any period that I looked at for this product line.' }).failed.includes('grounded'));
}
// nightly: lanes only; a reply that used the model fails no_model; the ₹25 cap stops a leaking run
{
  const lanes = nightly.slice(0, 40);
  const leakQ = lanes.find(t => !t.prior).question;   // one question (asked once, no prior) leaks to the model
  const f = mockFetch(q => ({ status: 'answered', lane: 'lane', ms: 800, answer: '**₹30.52 Cr** · Gross revenue · D2C', ...(q === leakQ ? { usage: { usd: 0.01, calls: 1 } } : {}) }));
  const run = await runScorecard({ base: BASE, mode: 'nightly', turns: lanes, phone: '+910000000000', fetchImpl: f, inrPerUsd: 88 });
  check('nightly: every lane turn ran; only the reply that used the model fails no_model', run.results.length === 40 && run.results.filter(r => r.failed.includes('no_model')).length === lanes.filter(t => t.question === leakQ).length && run.results.filter(r => r.failed.includes('no_model')).every(r => r.q === leakQ) && run.results.filter(r => !r.failed.length).length === 40 - lanes.filter(t => t.question === leakQ).length, JSON.stringify(run.results.filter(r => r.failed.length).map(r => r.failed)));
  check('nightly: questions sent are code-lane bank phrasings', f.calls.filter(c => c.body.text !== 'reset').every(c => bank.some(b => isLaneRow(b) && (b.question === c.body.text || b.prior === c.body.text))));
  const leak = mockFetch(() => ({ status: 'answered', lane: 'agent', ms: 9000, answer: '**₹1 Cr**', usage: { usd: 0.12, calls: 3 } }));
  const r2 = await runScorecard({ base: BASE, mode: 'nightly', turns: nightly, phone: '+910000000000', fetchImpl: leak, inrPerUsd: 88 });
  const free = mockFetch(() => ({ status: 'answered', lane: 'lane', ms: 700, answer: '**₹30.52 Cr**' }));
  const r3 = await runScorecard({ base: BASE, mode: 'nightly', turns: nightly, phone: '+910000000000', fetchImpl: free, inrPerUsd: 88 });
  check('nightly: the full lane set runs when lanes report no cost (a code-lane reply is free)', r3.results.length === nightly.length && !r3.stopped && r3.spentUsd === 0);
  const silentLeak = mockFetch(() => ({ status: 'answered', lane: 'agent', ms: 9000, answer: '**₹1 Cr**' }));
  const r4 = await runScorecard({ base: BASE, mode: 'nightly', turns: nightly, phone: '+910000000000', fetchImpl: silentLeak, inrPerUsd: 88 });
  check('nightly: an agent reply with no cost info is costed as a model answer, so the cap still stops it', r4.results.length < nightly.length && r4.spentUsd * 88 <= NIGHTLY_CAP_INR && /cap ₹25/.test(r4.stopped || ''), `${r4.results.length} turns`);
  check('nightly: a run leaking to the model stops at the ₹25 safety cap', r2.spentUsd * 88 <= NIGHTLY_CAP_INR && r2.results.length < nightly.length && /cap ₹25/.test(r2.stopped || '') && r2.results.every(r => r.failed.includes('no_model')), `${r2.results.length} turns, ₹${(r2.spentUsd * 88).toFixed(1)}`);
  check('lane grade: route check from the bank grader still applies', gradeLane({ expected_route: 'fast' }, { status: 'answered', lane: 'agent', ms: 900, answer: '**₹1 Cr**' }).failed.includes('route'));
}
// a refused preview (bad key) stops before any question
{
  const f = async () => ({ status: 401, json: async () => ({ error: 'unauthorised' }) });
  const run = await runScorecard({ base: BASE, mode: 'weekly', turns: weekly, phone: '+910000000000', fetchImpl: f });
  check('HTTP 401 from the preview → stop, no questions asked', run.results.length === 0 && /401/.test(run.stopped));
}
// the script never prints the key and has no live URL in it
{
  const src = readFileSync(path.join(HERE, 'navai-analyst-scorecard.mjs'), 'utf8');
  check('the key is sent as a header and never printed; no hard-coded live URL', /'x-api-key': key/.test(src) && !/console\.(?:log|error)\([^)]*\bkey\b/.test(src) && !/https?:\/\/[a-z0-9.-]+\.(?:run\.app|vercel\.app|com)\b/i.test(src));
  check('the existing question-bank scorecard is untouched by this script (it only imports helpers)', /from '\.\/navai-scorecard\.mjs'/.test(src) && !/writeFileSync\([^)]*navai-scorecard\.mjs/.test(src));
}
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
