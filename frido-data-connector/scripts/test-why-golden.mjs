// Golden "why" set (docs/navai_golden_why.csv, review copy C:\temp\NAVAI_GOLDEN_WHY.csv), offline:
//   1. shape: the six columns, ≥ 40 rows, ≥ 5 per page (P&L, Sales, Ads, Customers, Returns, Logistics, Inventory, Ops)
//   2. every row: the engine (or period_compare for Sales) run on the saved data names the expected drivers, carries the
//      expected numbers, handles a wrong premise, and gives no generic causes (the same grader as for live answers)
//   3. the grader itself: a good answer passes; a textbook answer (generic causes, wrong numbers) fails
// Live answers: node scripts/test-why-golden.mjs --answers answers.json   ({ "<question>": "<answer text>", … }) grades a
// canary run against the rows (rebuild the rows for the canary's own dates first: the periods are in the notes column).
import './fixtures/pnl-offline.mjs';
import { readFileSync } from 'fs';
const { readGolden, gradeAnswer, runSeed, SEEDS, periodsOf } = await import('./why-golden.mjs');

let bad = 0, n = 0;
const ok = (c, name) => { n++; if (!c) bad++; console.log(`${c ? 'OK  ' : 'FAIL'} ${name}`); };
const rows = readGolden();

// --answers: grade a live run and stop
const ai = process.argv.indexOf('--answers');
if (ai > 0) {
  const answers = JSON.parse(readFileSync(process.argv[ai + 1], 'utf8'));
  let pass = 0, seen = 0;
  for (const row of rows) {
    if (!(row.question in answers)) continue;
    seen++;
    const g = gradeAnswer(answers[row.question], row);
    if (g.pass) pass++;
    console.log(`${g.pass ? 'PASS' : 'FAIL'} [${row.page}] ${row.question}\n     drivers ${g.drivers.join(', ') || '—'} · numbers ${g.numbers.join(', ') || '—'}${g.premiseOk ? '' : ' · premise not corrected'}${g.generic ? ' · generic causes' : ''}`);
  }
  console.log(`\n${pass}/${seen} answers pass (${rows.length - seen} rows had no answer)`);
  process.exit(seen && pass === seen ? 0 : 1);
}

// 1. shape
const head = readFileSync(new URL('../../docs/navai_golden_why.csv', import.meta.url), 'utf8').split(/\r?\n/)[0].replace(/^\uFEFF/, '');
ok(head === 'page,question,expected top drivers,expected numbers,notes,team_correction', '1 columns');
ok(rows.length >= 40, `1 ${rows.length} rows (≥ 40)`);
const pages = ['P&L', 'Sales', 'Ads', 'Customers', 'Returns', 'Logistics', 'Inventory', 'Ops'];
for (const p of pages) { const c = rows.filter(r => r.page === p).length; ok(c >= 5, `1 ${p}: ${c} questions (≥ 5)`); }
ok(rows.every(r => periodsOf(r)), '1 every row says its periods');

// 2. every row against the engine on the saved data
for (const row of rows) {
  const seed = SEEDS.find(s => s.question === row.question);
  if (!seed) { ok(false, `2 no seed for "${row.question}"`); continue; }
  const res = await runSeed(seed);
  const g = gradeAnswer(res.text.split("\nHOW TO ANSWER")[0], row); // the engine block without its own rules line (it names the forbidden causes)
  ok(g.pass, `2 [${row.page}] ${row.question} — drivers ${g.drivers.join(', ')}${g.numbers.length ? ` · numbers ${g.numbers.join(', ')}` : ''}`);
}

// 3. the grader
const sndRow = rows.find(r => r.question === 'Why did D2C S&D % increase in Nov');
const good = 'D2C S&D % rose from 19.1% in Oct to 19.5% in Nov (+0.38 pp). Net revenue fell 7.9% while SnD ₹ fell only 6.1%, so the ratio rose; returns went from 18.4% to 21.3% of gross; SnD per unit fell from ₹185 to ₹177 but net per unit fell more.';
const textbook = 'S&D % increased to 19.5% from 5.0% in Oct, driven by festive season courier issues and higher competition.';
ok(gradeAnswer(good, sndRow).pass, '3 a good S&D answer passes');
ok(!gradeAnswer(textbook, sndRow).pass, '3 the live 00125 textbook answer fails');
const cm2Row = rows.find(r => r.question === 'Why did D2C CM2 fall in Nov?');
ok(!gradeAnswer('CM2 fell to ₹1.75 Cr from ₹1.59 Cr because COGS rose, returns rose and ad spend rose.', cm2Row).premiseOk, '3 an answer that accepts a wrong premise fails');

console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
