// Paraphrase consistency (NavAI analyst framework D3, 25 Dec 2026): every phrasing of a bank question (en, hinglish, short,
// typo, follow-up) must take the same route and understand the same metric / channel / period / entity / breakdown — the
// offline route signature (scripts/navai-bank/route.mjs). The same headline number is checked live by the scorecard
// (scripts/navai-scorecard.mjs); here equal signatures = the same code path on the same inputs = the same number.
// Known gaps are listed in scripts/navai-bank/known-gaps.json: the test fails on a NEW inconsistency (a regression) and
// reports listed ones that now pass (so the list only shrinks). Offline: no BigQuery, no model, no network.
//   node scripts/test-paraphrase.mjs            (check)
//   node scripts/test-paraphrase.mjs --show     (print every inconsistent question)
//   node scripts/test-paraphrase.mjs --baseline (rewrite known-gaps.json from today's result)
process.env.PULSE_NOW = process.env.PULSE_NOW || '2026-12-25T06:00:00Z';
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { BANK, CSV, BANK_PATH } = await import('./navai-bank/build-bank.mjs');
const { routeOf, ROUTE_CLASS } = await import('./navai-bank/route.mjs');
const GAPS_PATH = path.join(HERE, 'navai-bank', 'known-gaps.json');
const now = new Date(process.env.PULSE_NOW);
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// 1. the bank on disk is what the generator writes, and it has the shape the brief asked for
ok(readFileSync(BANK_PATH, 'utf8').replace(/\r\n/g, '\n') === CSV, 'docs/navai_question_bank.csv is stale: run node scripts/navai-bank/build-bank.mjs');
const qids = [...new Set(BANK.map(r => r.qid))];
ok(qids.length >= 200, `≥200 questions (got ${qids.length})`);
for (const q of qids) { const t = BANK.filter(r => r.qid === q).map(r => r.phrasing).sort().join(','); if (t !== 'en,followup,hinglish,short,typo') { ok(false, `${q}: 5 phrasings (got ${t})`); } }
n++;
const areas = new Set(BANK.map(r => r.area));
for (const a of ['sales', 'marketing', 'ops', 'logistics', 'support', 'finance', 'founder']) ok(areas.has(a), `area ${a} covered`);
ok(BANK.every(r => r.expected_route && r.expected_metric && r.expected_source && r.answer_type), 'every row has route / metric / source / answer type');
ok(BANK.filter(r => r.phrasing === 'followup').every(r => r.prior || /^(?:details|more|where is it now\?)$/.test(r.question) || false), 'follow-ups carry a prior question');

// 2. signatures per question
const results = [];
for (const q of qids) {
  const rs = BANK.filter(r => r.qid === q);
  const sigs = rs.map(r => ({ phrasing: r.phrasing, question: r.question, prior: r.prior, ...routeOf(r.question, { prior: r.prior || null, now }) }));
  const en = sigs.find(s => s.phrasing === 'en');
  const odd = sigs.filter(s => s.sig !== en.sig);
  const routeOk = ROUTE_CLASS(en.route) === rs[0].expected_route;
  results.push({ qid: q, area: rs[0].area, en: en.question, expected_route: rs[0].expected_route, route: en.route, routeOk, odd: odd.map(s => ({ phrasing: s.phrasing, question: s.question, sig: s.sig })), enSig: en.sig, gap: rs[0].gap });
}
const inconsistent = results.filter(r => r.odd.length);
const consistentPct = Math.round(100 * (results.length - inconsistent.length) / results.length);
const routeMiss = results.filter(r => !r.routeOk);

// 3. against the known-gaps baseline: no new inconsistency, no new route miss
const want = { inconsistent: inconsistent.map(r => `${r.qid}:${r.odd.map(o => o.phrasing).sort().join('+')}`).sort(), route: routeMiss.map(r => `${r.qid}:${r.route}`).sort() };
if (process.argv.includes('--baseline')) { writeFileSync(GAPS_PATH, JSON.stringify({ note: 'scripts/test-paraphrase.mjs --baseline; only ever shrink this list', ...want }, null, 1) + '\n'); console.log(`baseline written: ${want.inconsistent.length} inconsistent, ${want.route.length} route misses`); }
let known = { inconsistent: [], route: [] };
try { known = JSON.parse(readFileSync(GAPS_PATH, 'utf8')); } catch { fails.push('scripts/navai-bank/known-gaps.json missing: run with --baseline once'); }
const kI = new Set(known.inconsistent), kR = new Set(known.route);
for (const k of want.inconsistent) ok(kI.has(k), `NEW paraphrase inconsistency ${k} (${(inconsistent.find(r => k.startsWith(r.qid + ':')) || {}).en})`);
for (const k of want.route) ok(kR.has(k), `NEW route miss ${k}`);
const fixedI = [...kI].filter(k => !want.inconsistent.includes(k)), fixedR = [...kR].filter(k => !want.route.includes(k));

// 4. a few hand-checked equalities (the brief's own examples) that must always hold
const sig = (q, prior) => routeOf(q, { prior, now }).sig;
ok(sig('and CM2?', 'Posture corrector pro D2C ROAS last month') === sig('Posture corrector pro D2C CM2 last month'), 'and CM2? = the full question');
ok(sig('Amazon?', 'Posture corrector pro D2C CM2 last month') === sig('Posture corrector pro Amazon CM2 last month'), 'Amazon? = the full question (missed log)');
ok(routeOf('#MF0224230118 kahan hai?').route === 'journey' && routeOf('Where is order #MF0224230118?').route === 'journey', 'kahan hai / where is → journey');
ok(routeOf('Details of order #MF0224230118').route === 'lookup', 'details → card');

// 5. the parser fixes the bank found (25 Dec 2026), checked directly
{
  const { normalizeText } = await import('../lib/normalize.js');
  const { fixTypo } = await import('../lib/questionNormalize.js');
  const { laneQuestion, parseIntent } = await import('../lib/intent.js');
  const { lookupFollowUp } = await import('../lib/lookup/detect.js');
  const { wantsTopList } = await import('../lib/topList.js');
  const { wantsLossList } = await import('../lib/lossList.js');
  const { isWhy } = await import('../lib/why/index.js');
  const { NAMES } = await import('./navai-bank/route.mjs');
  const P = (q, prior) => parseIntent(q, { now, history: prior ? [prior] : [], names: NAMES });
  ok(/yesterday/.test(normalizeText('d2c sales yday')) && /net revenue/.test(normalizeText('net rev mtd')) && /last 7 days/.test(normalizeText('pichle 7 din mein')), 'shorthand + Hinglish N din');
  ok(/ vs /.test(normalizeText('Amazon CM2 November aur October ka comparison')), '"aur … ka comparison" = vs');
  ok(fixTypo('Pune') === null && fixTypo('rest') === null && fixTypo('mnth') === 'month', 'typo fixer: places / catalogue words never "fixed"; mnth → month');
  ok(P('How much stock of knee cap do we have in Pune?').period === null, '"Pune" is not June');
  ok(P('What was total orders last mnth?').period?.start === '2026-11-01', 'a typo in the period word still finds the period');
  ok(P('What is Delhivry RTO % this month?').entity?.name === 'Delhivery', 'a typo in the courier still finds the courier');
  ok(P('Car neck rest pillow returns % d2c last month').entity?.name === 'Ultimate Car Neck Rest Pillow', 'catalogue words are not typo-fixed');
  ok(laneQuestion(P('and this month?', 'Bluedart RTO % last month')) === 'Bluedart rto % from 2026-12-01 to 2026-12-24', 'lane follow-up keeps the courier');
  ok(laneQuestion(P('by platform', 'ad spend last month')) === 'total ad spend by platform from 2026-11-01 to 2026-11-30', 'lane follow-up keeps a breakdown');
  ok(laneQuestion(P('and today so far?', 'How much did we sell yesterday?')) === null, 'today never goes to the files lane');
  { const i = P('in BLR?', 'posture corrector pro inventory'); ok(i.entity?.name === 'Orthotics Posture Corrector Pro' && i.location === 'BLR', '"in BLR?" keeps the product, BLR is the location'); }
  { const i = P('compare with last month', 'Bluedart RTO % this month'); ok(i.comparison?.previous?.end === '2026-11-24', 'compare with last month after MTD = the same days'); }
  { const i = P('compare with the week before', 'D2C gross revenue last week'); ok(i.comparison?.previous?.start === '2026-12-07', '"the week before" = the previous week'); }
  ok(lookupFollowUp('where is it now?', 'Details of order #MF0224230118') === 'where is it now #MF0224230118', 'order follow-up keeps the id');
  ok(lookupFollowUp('and CM2?', 'Details of order #MF0224230118') === null && lookupFollowUp('where is it?', 'D2C CM2 last month') === null, 'no order words / no earlier id → not a lookup');
  ok(wantsTopList(P('top 5 amazon roas mtd'), 'top 5 amazon roas mtd')?.field === 'roas', 'top-N with no list noun = products');
  ok(wantsTopList(P('top 5 states by orders'), 'top 5 states by orders') === null, 'top-N states is not a product list');
  ok(wantsLossList(P('Which Flipkart products are loss making on CM1 last month?'), 'Which Flipkart products are loss making on CM1 last month?')?.metric === 'cm1', 'the named margin beats the glossary\'s');
  ok(isWhy('rto up why this month') && isWhy('cm2 kam kyu') && !isWhy('RTO % this month'), 'why at the end / after up-down');
}

if (process.argv.includes('--show') || process.argv.includes('--baseline')) {
  for (const r of inconsistent) { console.log(`\n${r.qid} [${r.area}] ${r.en}\n   en: ${r.enSig}`); for (const o of r.odd) console.log(`   ${o.phrasing}: "${o.question}" → ${o.sig}`); }
  console.log('\nroute misses:'); for (const r of routeMiss) console.log(`   ${r.qid} want ${r.expected_route} got ${r.route}: ${r.en}`);
}
console.log(`paraphrase: ${results.length} questions, ${consistentPct}% consistent (${inconsistent.length} with a differing phrasing), route as expected ${results.length - routeMiss.length}/${results.length}`);
if (fixedI.length || fixedR.length) console.log(`now passing, remove from known-gaps.json: ${[...fixedI, ...fixedR].join(', ')}`);
if (fails.length) { console.error(`\n${fails.length} FAILED:\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-paraphrase: ${n} checks passed`);
